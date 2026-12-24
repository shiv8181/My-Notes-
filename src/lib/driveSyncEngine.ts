import type {
  DocumentRevision,
  Folder,
  GoogleAccountInfo,
  NoteDocument,
  PageMargins,
  SyncConflict,
  SyncStateSnapshot,
  SyncTombstone,
} from '../types';
import { buildDocxBlob } from './docxService';
import {
  clearCachedDriveToken,
  getDriveAccessToken,
  renewDriveAccessToken,
} from './driveAuth';
import {
  createOrFindDriveFolder,
  DriveAuthError,
  ensureRootMyNotesFolder,
  getDriveStorageQuota,
  readDriveManifest,
  trashDriveFile,
  uploadOrUpdateDriveDocx,
  writeDriveManifest,
  type DriveManifest,
  type DriveManifestDoc,
  type DriveManifestFolder,
} from './driveClient';
import {
  getAccountSyncSnapshot,
  getConflictsForAccount,
  loadMeta,
  localCreateDocument,
  localSaveDocument,
  saveDocumentRevision,
  saveMeta,
  syncApplyChanges,
  syncDeleteConflict,
  syncSaveConflict,
} from './localDb';
import {
  computeExcerpt,
  computeWordCount,
  ensureDocxExtension,
  sanitizeHtml,
} from './sanitize';

const LAST_SYNC_META_PREFIX = 'drive-last-sync-';
const ROOT_URL_META_PREFIX = 'drive-root-url-';

let syncInFlight = false;

function getFolderUpdatedMs(f: Folder): number {
  if (typeof f.syncUpdatedAtMs === 'number' && f.syncUpdatedAtMs > 0) return f.syncUpdatedAtMs;
  if (f.updatedAt instanceof Date) return f.updatedAt.getTime();
  return 0;
}

function getDocUpdatedMs(d: NoteDocument): number {
  if (typeof d.syncUpdatedAtMs === 'number' && d.syncUpdatedAtMs > 0) return d.syncUpdatedAtMs;
  if (d.updatedAt instanceof Date) return d.updatedAt.getTime();
  return 0;
}

function sortFoldersTopDown(folders: Folder[]): Folder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const depth = (id: string, seen = new Set<string>()): number => {
    if (!id || seen.has(id)) return 0;
    const f = byId.get(id);
    if (!f || !f.parentId) return 0;
    seen.add(id);
    return 1 + depth(f.parentId, seen);
  };
  return [...folders].sort((a, b) => depth(a.id) - depth(b.id) || a.sortOrder - b.sortOrder);
}

export async function loadAccountSyncMeta(accountId: string): Promise<{
  lastSyncedAt: number | null;
  rootFolderUrl: string | null;
}> {
  const [lastSyncedAt, rootFolderUrl] = await Promise.all([
    loadMeta<number>(`${LAST_SYNC_META_PREFIX}${accountId}`),
    loadMeta<string>(`${ROOT_URL_META_PREFIX}${accountId}`),
  ]);
  return {
    lastSyncedAt: lastSyncedAt ?? null,
    rootFolderUrl: rootFolderUrl ?? null,
  };
}

export async function runDriveSync(
  account: GoogleAccountInfo,
  pageMargins: PageMargins,
  onStateChange: (patch: Partial<SyncStateSnapshot>) => void,
  retriedAfter401 = false,
): Promise<void> {
  if (syncInFlight) return;

  if (!navigator.onLine) {
    const conflicts = await getConflictsForAccount(account.uid);
    onStateChange({
      status: conflicts.length > 0 ? 'conflict' : 'offline',
      conflictCount: conflicts.length,
    });
    return;
  }

  const accessToken = getDriveAccessToken() || (await renewDriveAccessToken());
  if (!accessToken) {
    const conflicts = await getConflictsForAccount(account.uid);
    onStateChange({
      status: conflicts.length > 0 ? 'conflict' : 'disconnected',
      needsReconnect: true,
      conflictCount: conflicts.length,
    });
    return;
  }

  syncInFlight = true;
  onStateChange({ status: 'syncing', lastError: null, needsReconnect: false });

  try {
    const root = await ensureRootMyNotesFolder(accessToken);
    await saveMeta(`${ROOT_URL_META_PREFIX}${account.uid}`, root.url);

    const { fileId: manifestFileId, manifest: remoteManifest } = await readDriveManifest(
      accessToken,
      root.id,
    );

    const local = await getAccountSyncSnapshot(account.uid);
    const localQueueIds = new Set(local.queue.map((q) => q.id));
    const localPendingDocIds = new Set(
      local.queue.filter((q) => q.entityType === 'document').map((q) => q.entityId),
    );
    const activeConflictDocIds = new Set(local.conflicts.map((c) => c.docId));

    // 1. Merge tombstones (newest deletion timestamp wins per entity)
    const tombstoneMap = new Map<string, SyncTombstone>();
    for (const t of local.tombstones) {
      tombstoneMap.set(`${t.entityType}:${t.entityId}`, t);
    }
    for (const rt of remoteManifest?.tombstones || []) {
      const k = `${rt.entityType}:${rt.entityId}`;
      const existing = tombstoneMap.get(k);
      if (!existing || rt.deletedAtMs > existing.deletedAtMs) {
        tombstoneMap.set(k, {
          key: `${account.uid}:${rt.entityType}:${rt.entityId}`,
          accountId: account.uid,
          entityType: rt.entityType,
          entityId: rt.entityId,
          deletedAtMs: rt.deletedAtMs,
        });
      }
    }

    const upsertFolders: Folder[] = [];
    const deleteFolderIds: string[] = [];
    const upsertDocs: NoteDocument[] = [];
    const deleteDocIds: string[] = [];

    // 2. Reconcile folders (deduplicate + apply tombstones + preserve hierarchy)
    const localFolderMap = new Map(local.folders.map((f) => [f.id, f]));
    const remoteFolderMap = new Map((remoteManifest?.folders || []).map((f) => [f.id, f]));
    const mergedFolders = new Map<string, Folder>();
    const allFolderIds = new Set([...localFolderMap.keys(), ...remoteFolderMap.keys()]);

    for (const fid of allFolderIds) {
      const lf = localFolderMap.get(fid);
      const rf = remoteFolderMap.get(fid);
      const tomb = tombstoneMap.get(`folder:${fid}`);
      const latestEdit = Math.max(lf ? getFolderUpdatedMs(lf) : 0, rf?.syncUpdatedAtMs || 0);

      if (tomb && tomb.deletedAtMs >= latestEdit) {
        if (lf) deleteFolderIds.push(fid);
        if (rf?.driveFileId) {
          await trashDriveFile(accessToken, rf.driveFileId);
        }
        continue;
      }

      if (lf && !rf) {
        mergedFolders.set(fid, lf);
      } else if (!lf && rf) {
        const hydrated: Folder = {
          id: rf.id,
          ownerId: account.uid,
          name: rf.name,
          parentId: rf.parentId || '',
          sortOrder: rf.sortOrder || 0,
          isPinned: Boolean(rf.isPinned),
          driveFileId: rf.driveFileId,
          syncUpdatedAtMs: rf.syncUpdatedAtMs,
          lastSyncedAtMs: Date.now(),
          createdAt: new Date(rf.syncUpdatedAtMs || Date.now()),
          updatedAt: new Date(rf.syncUpdatedAtMs || Date.now()),
        };
        mergedFolders.set(fid, hydrated);
        upsertFolders.push(hydrated);
      } else if (lf && rf) {
        const lMs = getFolderUpdatedMs(lf);
        const rMs = rf.syncUpdatedAtMs || 0;
        const winner: Folder =
          rMs > lMs
            ? {
                ...lf,
                name: rf.name,
                parentId: rf.parentId || '',
                sortOrder: rf.sortOrder || 0,
                isPinned: Boolean(rf.isPinned),
                driveFileId: rf.driveFileId || lf.driveFileId,
                syncUpdatedAtMs: rMs,
                updatedAt: new Date(rMs),
              }
            : {
                ...lf,
                driveFileId: lf.driveFileId || rf.driveFileId,
              };
        mergedFolders.set(fid, winner);
        if (rMs > lMs) upsertFolders.push(winner);
      }
    }

    // Ensure every merged folder exists in Google Drive in top-down parent order
    const orderedFolders = sortFoldersTopDown(Array.from(mergedFolders.values()));
    const folderDriveIdMap = new Map<string, string>();
    const manifestFolders: DriveManifestFolder[] = [];
    const syncNowMs = Date.now();

    for (const folder of orderedFolders) {
      const parentDriveId = folder.parentId
        ? folderDriveIdMap.get(folder.parentId) || root.id
        : root.id;
      const driveFolder = await createOrFindDriveFolder(accessToken, {
        name: folder.name,
        parentDriveId,
        localFolderId: folder.id,
        existingDriveId: folder.driveFileId,
      });
      folderDriveIdMap.set(folder.id, driveFolder.id);
      const updatedFolder: Folder = {
        ...folder,
        driveFileId: driveFolder.id,
        lastSyncedAtMs: syncNowMs,
      };
      if (folder.driveFileId !== driveFolder.id || !folder.lastSyncedAtMs) {
        upsertFolders.push(updatedFolder);
      }
      manifestFolders.push({
        id: updatedFolder.id,
        name: updatedFolder.name,
        parentId: updatedFolder.parentId,
        sortOrder: updatedFolder.sortOrder,
        isPinned: updatedFolder.isPinned,
        driveFileId: driveFolder.id,
        syncUpdatedAtMs: getFolderUpdatedMs(updatedFolder) || syncNowMs,
      });
    }

    // 3. Reconcile documents + detect true conflicts without discarding either version
    const localDocMap = new Map(local.documents.map((d) => [d.id, d]));
    const remoteDocMap = new Map((remoteManifest?.documents || []).map((d) => [d.id, d]));
    const allDocIds = new Set([...localDocMap.keys(), ...remoteDocMap.keys()]);
    const manifestDocs: DriveManifestDoc[] = [];
    let conflictCount = local.conflicts.length;

    for (const docId of allDocIds) {
      const ld = localDocMap.get(docId);
      const rd = remoteDocMap.get(docId);
      const tomb = tombstoneMap.get(`document:${docId}`);
      const latestEdit = Math.max(ld ? getDocUpdatedMs(ld) : 0, rd?.syncUpdatedAtMs || 0);

      if (tomb && tomb.deletedAtMs >= latestEdit) {
        if (ld) deleteDocIds.push(docId);
        if (rd?.driveFileId) {
          await trashDriveFile(accessToken, rd.driveFileId);
        }
        continue;
      }

      // Skip overwriting documents that already have an unresolved conflict
      if (activeConflictDocIds.has(docId) && rd) {
        manifestDocs.push(rd);
        continue;
      }

      if (ld && !rd) {
        // Upload new local document to Drive
        const parentDriveId = ld.folderId
          ? folderDriveIdMap.get(ld.folderId) || root.id
          : root.id;
        const safeFileName = ensureDocxExtension(ld.originalFileName || ld.title);
        const blob = await buildDocxBlob({
          title: ld.title,
          contentHtml: ld.contentHtml,
          fontFamily: ld.fontFamily || 'Source Serif 4',
          baseFontSize: ld.baseFontSize || 16,
          margins: pageMargins,
        });
        const lMs = getDocUpdatedMs(ld) || syncNowMs;
        const uploaded = await uploadOrUpdateDriveDocx(accessToken, {
          localDocId: ld.id,
          fileName: safeFileName,
          parentDriveId,
          blob,
          existingDriveId: ld.driveFileId,
          syncUpdatedAtMs: lMs,
        });
        const syncedLocal: NoteDocument = {
          ...ld,
          driveFileId: uploaded.id,
          driveModifiedTime: uploaded.modifiedTime,
          syncUpdatedAtMs: lMs,
          syncBaseUpdatedAtMs: lMs,
          lastSyncedAtMs: syncNowMs,
        };
        upsertDocs.push(syncedLocal);
        manifestDocs.push({
          id: ld.id,
          folderId: ld.folderId,
          title: ld.title,
          originalFileName: safeFileName,
          contentHtml: sanitizeHtml(ld.contentHtml),
          tags: ld.tags,
          fontFamily: ld.fontFamily,
          baseFontSize: ld.baseFontSize,
          isPinned: ld.isPinned,
          driveFileId: uploaded.id,
          driveModifiedTime: uploaded.modifiedTime,
          syncUpdatedAtMs: lMs,
        });
      } else if (!ld && rd) {
        // Download new remote document into local cache
        const safeHtml = sanitizeHtml(rd.contentHtml || '<p></p>');
        const rMs = rd.syncUpdatedAtMs || syncNowMs;
        const createdLocal: NoteDocument = {
          id: rd.id,
          ownerId: account.uid,
          folderId: rd.folderId || '',
          title: rd.title,
          fileType: 'docx',
          originalFileName: ensureDocxExtension(rd.originalFileName || rd.title),
          contentHtml: safeHtml,
          excerpt: computeExcerpt(safeHtml),
          tags: rd.tags || [],
          fontFamily: rd.fontFamily || 'Source Serif 4',
          baseFontSize: rd.baseFontSize || 16,
          wordCount: computeWordCount(safeHtml),
          isPinned: Boolean(rd.isPinned),
          driveFileId: rd.driveFileId,
          driveModifiedTime: rd.driveModifiedTime,
          syncUpdatedAtMs: rMs,
          syncBaseUpdatedAtMs: rMs,
          lastSyncedAtMs: syncNowMs,
          createdAt: new Date(rMs),
          updatedAt: new Date(rMs),
        };
        upsertDocs.push(createdLocal);
        manifestDocs.push(rd);
      } else if (ld && rd) {
        const lMs = getDocUpdatedMs(ld);
        const rMs = rd.syncUpdatedAtMs || 0;
        const baseMs = ld.syncBaseUpdatedAtMs || 0;
        const localChanged =
          localPendingDocIds.has(ld.id) || (baseMs > 0 && lMs > baseMs);
        const remoteChanged = baseMs > 0 ? rMs > baseMs : rMs > 0 && lMs !== rMs;
        const contentDiffers =
          sanitizeHtml(ld.contentHtml) !== sanitizeHtml(rd.contentHtml) ||
          ld.title !== rd.title ||
          ld.folderId !== rd.folderId;

        if (localChanged && remoteChanged && contentDiffers) {
          // True two-device conflict: preserve BOTH versions & save to history!
          const conflict: SyncConflict = {
            id: `${account.uid}:${docId}`,
            accountId: account.uid,
            docId,
            title: ld.title || rd.title,
            localVersion: {
              title: ld.title,
              originalFileName: ensureDocxExtension(ld.originalFileName || ld.title),
              contentHtml: sanitizeHtml(ld.contentHtml),
              tags: ld.tags,
              fontFamily: ld.fontFamily,
              baseFontSize: ld.baseFontSize,
              folderId: ld.folderId,
              updatedAtMs: lMs,
              driveFileId: ld.driveFileId,
              driveModifiedTime: ld.driveModifiedTime,
            },
            remoteVersion: {
              title: rd.title,
              originalFileName: ensureDocxExtension(rd.originalFileName || rd.title),
              contentHtml: sanitizeHtml(rd.contentHtml),
              tags: rd.tags,
              fontFamily: rd.fontFamily,
              baseFontSize: rd.baseFontSize,
              folderId: rd.folderId,
              updatedAtMs: rMs,
              driveFileId: rd.driveFileId,
              driveModifiedTime: rd.driveModifiedTime,
            },
            detectedAtMs: syncNowMs,
          };
          await syncSaveConflict(conflict);
          await saveDocumentRevision(
            account.uid,
            docId,
            conflict.localVersion,
            'conflict-local',
            { force: true },
          );
          await saveDocumentRevision(
            account.uid,
            docId,
            conflict.remoteVersion,
            'conflict-drive',
            { force: true },
          );
          activeConflictDocIds.add(docId);
          conflictCount = activeConflictDocIds.size;
          manifestDocs.push(rd);
        } else if (remoteChanged && !localChanged && contentDiffers) {
          // Remote is newer cleanly -> save previous local snapshot in history & update local
          await saveDocumentRevision(
            account.uid,
            docId,
            {
              title: ld.title,
              originalFileName: ld.originalFileName,
              contentHtml: ld.contentHtml,
              tags: ld.tags,
              fontFamily: ld.fontFamily,
              baseFontSize: ld.baseFontSize,
            },
            'drive',
            { force: true },
          );
          const safeHtml = sanitizeHtml(rd.contentHtml || '<p></p>');
          const updatedLocal: NoteDocument = {
            ...ld,
            folderId: rd.folderId || '',
            title: rd.title,
            originalFileName: ensureDocxExtension(rd.originalFileName || rd.title),
            contentHtml: safeHtml,
            excerpt: computeExcerpt(safeHtml),
            tags: rd.tags || [],
            fontFamily: rd.fontFamily || 'Source Serif 4',
            baseFontSize: rd.baseFontSize || 16,
            wordCount: computeWordCount(safeHtml),
            isPinned: Boolean(rd.isPinned),
            driveFileId: rd.driveFileId || ld.driveFileId,
            driveModifiedTime: rd.driveModifiedTime,
            syncUpdatedAtMs: rMs,
            syncBaseUpdatedAtMs: rMs,
            lastSyncedAtMs: syncNowMs,
            updatedAt: new Date(rMs),
          };
          upsertDocs.push(updatedLocal);
          manifestDocs.push(rd);
        } else if (localChanged || !rd.driveFileId) {
          // Local is newer cleanly -> upload to Drive
          const parentDriveId = ld.folderId
            ? folderDriveIdMap.get(ld.folderId) || root.id
            : root.id;
          const safeFileName = ensureDocxExtension(ld.originalFileName || ld.title);
          const blob = await buildDocxBlob({
            title: ld.title,
            contentHtml: ld.contentHtml,
            fontFamily: ld.fontFamily || 'Source Serif 4',
            baseFontSize: ld.baseFontSize || 16,
            margins: pageMargins,
          });
          const effectiveMs = Math.max(lMs, rMs + 1);
          const uploaded = await uploadOrUpdateDriveDocx(accessToken, {
            localDocId: ld.id,
            fileName: safeFileName,
            parentDriveId,
            blob,
            existingDriveId: ld.driveFileId || rd.driveFileId,
            syncUpdatedAtMs: effectiveMs,
          });
          const syncedLocal: NoteDocument = {
            ...ld,
            driveFileId: uploaded.id,
            driveModifiedTime: uploaded.modifiedTime,
            syncUpdatedAtMs: effectiveMs,
            syncBaseUpdatedAtMs: effectiveMs,
            lastSyncedAtMs: syncNowMs,
          };
          upsertDocs.push(syncedLocal);
          manifestDocs.push({
            id: ld.id,
            folderId: ld.folderId,
            title: ld.title,
            originalFileName: safeFileName,
            contentHtml: sanitizeHtml(ld.contentHtml),
            tags: ld.tags,
            fontFamily: ld.fontFamily,
            baseFontSize: ld.baseFontSize,
            isPinned: ld.isPinned,
            driveFileId: uploaded.id,
            driveModifiedTime: uploaded.modifiedTime,
            syncUpdatedAtMs: effectiveMs,
          });
        } else {
          // Already in sync
          manifestDocs.push({
            ...rd,
            driveFileId: rd.driveFileId || ld.driveFileId,
          });
          if (!ld.syncBaseUpdatedAtMs && rMs > 0) {
            upsertDocs.push({
              ...ld,
              driveFileId: ld.driveFileId || rd.driveFileId,
              syncBaseUpdatedAtMs: rMs,
              lastSyncedAtMs: syncNowMs,
            });
          }
        }
      }
    }

    // 4. Persist merged manifest back to Drive
    const mergedManifest: DriveManifest = {
      version: 1,
      app: 'My Notes',
      updatedAtMs: syncNowMs,
      folders: manifestFolders,
      documents: manifestDocs,
      tombstones: Array.from(tombstoneMap.values()).map((t) => ({
        entityType: t.entityType,
        entityId: t.entityId,
        deletedAtMs: t.deletedAtMs,
      })),
    };
    await writeDriveManifest(accessToken, root.id, manifestFileId, mergedManifest);

    // 5. Commit local cache updates & clear processed sync queue entries (except conflicted docs)
    const clearQueueIds = Array.from(localQueueIds).filter((qid) => {
      const matched = local.queue.find((q) => q.id === qid);
      if (matched?.entityType === 'document' && activeConflictDocIds.has(matched.entityId)) {
        return false;
      }
      return true;
    });

    await syncApplyChanges(account.uid, {
      upsertFolders,
      deleteFolderIds,
      upsertDocs,
      deleteDocIds,
      upsertTombstones: Array.from(tombstoneMap.values()),
      clearQueueIds,
    });

    await saveMeta(`${LAST_SYNC_META_PREFIX}${account.uid}`, syncNowMs);
    const quota = await getDriveStorageQuota(accessToken);

    const remainingConflicts = await getConflictsForAccount(account.uid);
    onStateChange({
      status: remainingConflicts.length > 0 ? 'conflict' : 'synced',
      pendingCount: localQueueIds.size - clearQueueIds.length,
      conflictCount: remainingConflicts.length,
      lastSyncedAt: syncNowMs,
      lastError: null,
      quota,
      rootFolderUrl: root.url,
      needsReconnect: false,
    });
  } catch (err) {
    if (err instanceof DriveAuthError) {
      clearCachedDriveToken();
      if (!retriedAfter401) {
        const renewed = await renewDriveAccessToken();
        if (renewed) {
          syncInFlight = false;
          await runDriveSync(account, pageMargins, onStateChange, true);
          return;
        }
      }
      onStateChange({
        status: 'error',
        needsReconnect: true,
        lastError: err.message,
      });
    } else {
      onStateChange({
        status: navigator.onLine ? 'error' : 'offline',
        lastError: err instanceof Error ? err.message : 'Sync failed. Will retry automatically.',
      });
    }
  } finally {
    syncInFlight = false;
  }
}

export async function resolveSyncConflict(
  conflict: SyncConflict,
  choice: 'local' | 'remote' | 'both',
): Promise<void> {
  const { localVersion, remoteVersion, docId, accountId } = conflict;

  if (choice === 'local') {
    await localSaveDocument(docId, {
      title: localVersion.title,
      fileType: 'docx',
      originalFileName: localVersion.originalFileName,
      contentHtml: localVersion.contentHtml,
      tags: localVersion.tags,
      fontFamily: localVersion.fontFamily,
      baseFontSize: localVersion.baseFontSize,
    });
    const snap = await getAccountSyncSnapshot(accountId);
    const cur = snap.documents.find((d) => d.id === docId);
    if (cur) {
      await syncApplyChanges(accountId, {
        upsertDocs: [
          {
            ...cur,
            syncBaseUpdatedAtMs: remoteVersion.updatedAtMs,
            syncUpdatedAtMs: Date.now(),
          },
        ],
      });
    }
  } else if (choice === 'remote') {
    // Save local version in recoverable history before replacing
    await saveDocumentRevision(accountId, docId, localVersion, 'conflict-local', {
      force: true,
    });
    const safeHtml = sanitizeHtml(remoteVersion.contentHtml || '<p></p>');
    const snap = await getAccountSyncSnapshot(accountId);
    const cur = snap.documents.find((d) => d.id === docId);
    if (cur) {
      await syncApplyChanges(accountId, {
        upsertDocs: [
          {
            ...cur,
            folderId: remoteVersion.folderId || '',
            title: remoteVersion.title,
            originalFileName: ensureDocxExtension(
              remoteVersion.originalFileName || remoteVersion.title,
            ),
            contentHtml: safeHtml,
            excerpt: computeExcerpt(safeHtml),
            tags: remoteVersion.tags,
            fontFamily: remoteVersion.fontFamily,
            baseFontSize: remoteVersion.baseFontSize,
            wordCount: computeWordCount(safeHtml),
            driveFileId: remoteVersion.driveFileId || cur.driveFileId,
            driveModifiedTime: remoteVersion.driveModifiedTime,
            syncUpdatedAtMs: remoteVersion.updatedAtMs,
            syncBaseUpdatedAtMs: remoteVersion.updatedAtMs,
            updatedAt: new Date(remoteVersion.updatedAtMs),
          },
        ],
      });
    }
  } else {
    // Keep both: remote takes the original doc; local is saved as a fresh separate .docx copy
    await resolveSyncConflict(conflict, 'remote');
    await localCreateDocument({
      folderId: localVersion.folderId || '',
      title: `${localVersion.title} (Local Copy)`,
      fileType: 'docx',
      originalFileName: `${localVersion.title}-Local-Copy.docx`,
      contentHtml: localVersion.contentHtml,
      tags: localVersion.tags,
      fontFamily: localVersion.fontFamily,
      baseFontSize: localVersion.baseFontSize,
    });
    return;
  }

  await syncDeleteConflict(conflict.id);
}

export async function restoreRevisionToDocument(
  revision: DocumentRevision,
): Promise<void> {
  await localSaveDocument(revision.docId, {
    title: revision.title,
    fileType: 'docx',
    originalFileName: revision.originalFileName || `${revision.title}.docx`,
    contentHtml: revision.contentHtml,
    tags: revision.tags,
    fontFamily: revision.fontFamily,
    baseFontSize: revision.baseFontSize,
  });
}
