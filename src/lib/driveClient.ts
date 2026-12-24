import type { DriveStorageQuota, SyncTombstone } from '../types';
import { ensureDocxExtension } from './sanitize';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MANIFEST_NAME = '_my-notes-manifest.json';
const APP_ROOT_NAME = 'My Notes';

export class DriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DriveManifestFolder {
  id: string;
  name: string;
  parentId: string;
  sortOrder: number;
  isPinned: boolean;
  driveFileId?: string;
  syncUpdatedAtMs: number;
}

export interface DriveManifestDoc {
  id: string;
  folderId: string;
  title: string;
  originalFileName: string;
  contentHtml: string;
  tags: string[];
  fontFamily: string;
  baseFontSize: number;
  isPinned: boolean;
  driveFileId?: string;
  driveModifiedTime?: string;
  syncUpdatedAtMs: number;
}

export interface DriveManifest {
  version: 1;
  app: 'My Notes';
  updatedAtMs: number;
  folders: DriveManifestFolder[];
  documents: DriveManifestDoc[];
  tombstones: Pick<SyncTombstone, 'entityType' | 'entityId' | 'deletedAtMs'>[];
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  modifiedTime?: string;
  appProperties?: Record<string, string>;
  trashed?: boolean;
}

function escapeDriveQueryValue(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit,
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body?.error?.message) detail = body.error.message;
    } catch {
      // Ignore parse error
    }
    throw new Error(detail);
  }
  return res;
}

async function multipartUpload(
  accessToken: string,
  options: {
    fileId?: string;
    metadata: Record<string, unknown>;
    contentType: string;
    body: Blob | string;
  },
): Promise<DriveFileSummary> {
  const boundary = `mynotes_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metaPart = JSON.stringify(options.metadata);

  const blobParts: BlobPart[] = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaPart}\r\n`,
    `--${boundary}\r\nContent-Type: ${options.contentType}\r\n\r\n`,
    options.body,
    `\r\n--${boundary}--`,
  ];
  const payload = new Blob(blobParts, {
    type: `multipart/related; boundary=${boundary}`,
  });

  const isUpdate = Boolean(options.fileId);
  const url = isUpdate
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(options.fileId!)}?uploadType=multipart&fields=id,name,mimeType,parents,modifiedTime,appProperties,trashed`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,parents,modifiedTime,appProperties,trashed`;

  const res = await driveFetch(url, accessToken, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: payload,
  });

  return (await res.json()) as DriveFileSummary;
}

export async function listDriveFilesByQuery(
  accessToken: string,
  query: string,
): Promise<DriveFileSummary[]> {
  const results: DriveFileSummary[] = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: query,
      pageSize: '100',
      fields: 'nextPageToken,files(id,name,mimeType,parents,modifiedTime,appProperties,trashed)',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
    const data = (await res.json()) as {
      nextPageToken?: string;
      files?: DriveFileSummary[];
    };
    if (Array.isArray(data.files)) results.push(...data.files);
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return results;
}

export async function ensureRootMyNotesFolder(
  accessToken: string,
): Promise<{ id: string; url: string }> {
  // Look up existing dedicated app folder created by this app (tagged via appProperties)
  const qTagged = `mimeType = '${FOLDER_MIME}' and trashed = false and appProperties has { key='myNotesKind' and value='root' }`;
  const tagged = await listDriveFilesByQuery(accessToken, qTagged);
  if (tagged.length > 0) {
    return {
      id: tagged[0].id,
      url: `https://drive.google.com/drive/folders/${tagged[0].id}`,
    };
  }

  // Fallback check by exact folder name at Drive root to avoid duplicate "My Notes" folders
  const qByName = `name = '${escapeDriveQueryValue(APP_ROOT_NAME)}' and mimeType = '${FOLDER_MIME}' and 'root' in parents and trashed = false`;
  const byName = await listDriveFilesByQuery(accessToken, qByName);
  if (byName.length > 0) {
    return {
      id: byName[0].id,
      url: `https://drive.google.com/drive/folders/${byName[0].id}`,
    };
  }

  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?fields=id,name`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: APP_ROOT_NAME,
        mimeType: FOLDER_MIME,
        appProperties: {
          myNotesApp: 'true',
          myNotesKind: 'root',
        },
      }),
    },
  );
  const created = (await res.json()) as { id: string };
  return {
    id: created.id,
    url: `https://drive.google.com/drive/folders/${created.id}`,
  };
}

export async function createOrFindDriveFolder(
  accessToken: string,
  options: {
    name: string;
    parentDriveId: string;
    localFolderId: string;
    existingDriveId?: string;
  },
): Promise<DriveFileSummary> {
  if (options.existingDriveId) {
    try {
      const checkRes = await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(options.existingDriveId)}?fields=id,name,mimeType,parents,trashed`,
        accessToken,
      );
      const existing = (await checkRes.json()) as DriveFileSummary;
      if (!existing.trashed) {
        const currentParent = existing.parents?.[0];
        const params = new URLSearchParams({
          fields: 'id,name,mimeType,parents,modifiedTime,trashed',
        });
        if (currentParent && currentParent !== options.parentDriveId) {
          params.set('addParents', options.parentDriveId);
          params.set('removeParents', currentParent);
        }
        if (existing.name !== options.name || (currentParent && currentParent !== options.parentDriveId)) {
          const patchRes = await driveFetch(
            `${DRIVE_API_BASE}/files/${encodeURIComponent(options.existingDriveId)}?${params.toString()}`,
            accessToken,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: options.name }),
            },
          );
          return (await patchRes.json()) as DriveFileSummary;
        }
        return existing;
      }
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
      // File may have been permanently deleted — recreate below
    }
  }

  // Deduplicate by appProperties localId or exact parent + name
  const qById = `mimeType = '${FOLDER_MIME}' and trashed = false and appProperties has { key='myNotesLocalId' and value='${escapeDriveQueryValue(options.localFolderId)}' }`;
  const byId = await listDriveFilesByQuery(accessToken, qById);
  if (byId.length > 0) {
    const matched = byId[0];
    const currentParent = matched.parents?.[0];
    const params = new URLSearchParams({ fields: 'id,name,mimeType,parents,modifiedTime,trashed' });
    if (currentParent && currentParent !== options.parentDriveId) {
      params.set('addParents', options.parentDriveId);
      params.set('removeParents', currentParent);
    }
    const patchRes = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(matched.id)}?${params.toString()}`,
      accessToken,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: options.name }),
      },
    );
    return (await patchRes.json()) as DriveFileSummary;
  }

  const qByName = `name = '${escapeDriveQueryValue(options.name)}' and mimeType = '${FOLDER_MIME}' and '${escapeDriveQueryValue(options.parentDriveId)}' in parents and trashed = false`;
  const byName = await listDriveFilesByQuery(accessToken, qByName);
  if (byName.length > 0) {
    return byName[0];
  }

  const createRes = await driveFetch(
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,parents,modifiedTime,trashed`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: options.name,
        mimeType: FOLDER_MIME,
        parents: [options.parentDriveId],
        appProperties: {
          myNotesApp: 'true',
          myNotesKind: 'folder',
          myNotesLocalId: options.localFolderId,
        },
      }),
    },
  );
  return (await createRes.json()) as DriveFileSummary;
}

export async function uploadOrUpdateDriveDocx(
  accessToken: string,
  options: {
    localDocId: string;
    fileName: string;
    parentDriveId: string;
    blob: Blob;
    existingDriveId?: string;
    syncUpdatedAtMs: number;
  },
): Promise<DriveFileSummary> {
  const safeName = ensureDocxExtension(options.fileName);

  // If updating an existing Drive file, verify it still exists and move parent if changed
  let targetDriveId = options.existingDriveId;
  if (targetDriveId) {
    try {
      const checkRes = await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(targetDriveId)}?fields=id,parents,trashed`,
        accessToken,
      );
      const existing = (await checkRes.json()) as DriveFileSummary;
      if (existing.trashed) {
        targetDriveId = undefined;
      } else {
        const curParent = existing.parents?.[0];
        if (curParent && curParent !== options.parentDriveId) {
          const params = new URLSearchParams({
            addParents: options.parentDriveId,
            removeParents: curParent,
          });
          await driveFetch(
            `${DRIVE_API_BASE}/files/${encodeURIComponent(targetDriveId)}?${params.toString()}`,
            accessToken,
            { method: 'PATCH' },
          );
        }
      }
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
      targetDriveId = undefined;
    }
  }

  // Deduplicate by appProperties localId before creating new
  if (!targetDriveId) {
    const qById = `trashed = false and appProperties has { key='myNotesDocId' and value='${escapeDriveQueryValue(options.localDocId)}' }`;
    const matches = await listDriveFilesByQuery(accessToken, qById);
    if (matches.length > 0) {
      targetDriveId = matches[0].id;
    }
  }

  if (targetDriveId) {
    return multipartUpload(accessToken, {
      fileId: targetDriveId,
      metadata: {
        name: safeName,
        appProperties: {
          myNotesApp: 'true',
          myNotesKind: 'docx',
          myNotesDocId: options.localDocId,
          myNotesUpdatedAt: String(options.syncUpdatedAtMs),
        },
      },
      contentType: DOCX_MIME,
      body: options.blob,
    });
  }

  return multipartUpload(accessToken, {
    metadata: {
      name: safeName,
      mimeType: DOCX_MIME,
      parents: [options.parentDriveId],
      appProperties: {
        myNotesApp: 'true',
        myNotesKind: 'docx',
        myNotesDocId: options.localDocId,
        myNotesUpdatedAt: String(options.syncUpdatedAtMs),
      },
    },
    contentType: DOCX_MIME,
    body: options.blob,
  });
}

export async function downloadDriveFileBlob(
  accessToken: string,
  fileId: string,
): Promise<Blob> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken,
  );
  return res.blob();
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string,
): Promise<void> {
  try {
    await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
      accessToken,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      },
    );
  } catch (err) {
    if (err instanceof DriveAuthError) throw err;
    // Ignore already-deleted files
  }
}

export async function readDriveManifest(
  accessToken: string,
  rootFolderId: string,
): Promise<{ fileId: string | null; manifest: DriveManifest | null }> {
  const q = `name = '${MANIFEST_NAME}' and '${escapeDriveQueryValue(rootFolderId)}' in parents and trashed = false`;
  const files = await listDriveFilesByQuery(accessToken, q);
  if (files.length === 0) {
    return { fileId: null, manifest: null };
  }
  const fileId = files[0].id;
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken,
  );
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as DriveManifest;
    if (!parsed || !Array.isArray(parsed.folders) || !Array.isArray(parsed.documents)) {
      return { fileId, manifest: null };
    }
    return {
      fileId,
      manifest: {
        version: 1,
        app: 'My Notes',
        updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
        folders: parsed.folders,
        documents: parsed.documents,
        tombstones: Array.isArray(parsed.tombstones) ? parsed.tombstones : [],
      },
    };
  } catch {
    return { fileId, manifest: null };
  }
}

export async function writeDriveManifest(
  accessToken: string,
  rootFolderId: string,
  existingManifestFileId: string | null,
  manifest: DriveManifest,
): Promise<string> {
  const json = JSON.stringify(manifest);
  const summary = await multipartUpload(accessToken, {
    fileId: existingManifestFileId || undefined,
    metadata: existingManifestFileId
      ? { name: MANIFEST_NAME }
      : {
          name: MANIFEST_NAME,
          mimeType: 'application/json',
          parents: [rootFolderId],
          appProperties: {
            myNotesApp: 'true',
            myNotesKind: 'manifest',
          },
        },
    contentType: 'application/json',
    body: json,
  });
  return summary.id;
}

export async function getDriveStorageQuota(
  accessToken: string,
): Promise<DriveStorageQuota | null> {
  try {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/about?fields=storageQuota`,
      accessToken,
    );
    const data = (await res.json()) as {
      storageQuota?: {
        limit?: string;
        usage?: string;
        usageInDrive?: string;
      };
    };
    if (!data.storageQuota) return null;
    return {
      limitBytes: Number(data.storageQuota.limit || 0),
      usageBytes: Number(data.storageQuota.usage || 0),
      usageInDriveBytes: Number(data.storageQuota.usageInDrive || 0),
    };
  } catch (err) {
    if (err instanceof DriveAuthError) throw err;
    return null;
  }
}
