import type {
  DocFileType,
  DocumentRevision,
  Folder,
  NoteDocument,
  PageMargins,
  SyncConflict,
  SyncQueueItem,
  SyncQueueOpType,
  SyncTombstone,
} from '../types';
import { DEFAULT_PAGE_MARGINS, LIMITS } from '../types';
import {
  computeExcerpt,
  computeWordCount,
  ensureDocxExtension,
  generateSafeId,
  normalizeTags,
  sanitizeHtml,
} from './sanitize';

const DB_NAME = 'my-notes-local-db';
const DB_VERSION = 3;
const STORE_FOLDERS = 'folders';
const STORE_DOCS = 'documents';
const STORE_META = 'meta';
const STORE_SYNC_QUEUE = 'syncQueue';
const STORE_TOMBSTONES = 'tombstones';
const STORE_CONFLICTS = 'conflicts';
const STORE_REVISIONS = 'revisions';
export const LOCAL_OWNER_ID = 'local-device';
const PAGE_MARGINS_KEY = 'my-notes-page-margins';

const MAX_REVISIONS_PER_DOC = 15;
const REVISION_MIN_INTERVAL_MS = 60 * 1000;

let activeAccountId = LOCAL_OWNER_ID;

type Listener<T> = (items: T[]) => void;

const folderListeners = new Set<Listener<Folder>>();
const docListeners = new Set<Listener<NoteDocument>>();
const queueChangeListeners = new Set<(count: number) => void>();
const conflictListeners = new Set<Listener<SyncConflict>>();
const localMutationListeners = new Set<() => void>();

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TOMBSTONES)) {
        db.createObjectStore(STORE_TOMBSTONES, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_CONFLICTS)) {
        db.createObjectStore(STORE_CONFLICTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_REVISIONS)) {
        db.createObjectStore(STORE_REVISIONS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local database'));
  });
  return dbPromise;
}

export function getActiveAccountId(): string {
  return activeAccountId;
}

export function isCloudAccountActive(accountId = activeAccountId): boolean {
  return Boolean(accountId && accountId !== LOCAL_OWNER_ID);
}

export async function setActiveAccountId(nextAccountId: string): Promise<void> {
  const normalized = (nextAccountId || '').trim() || LOCAL_OWNER_ID;
  if (normalized === activeAccountId) return;
  activeAccountId = normalized;
  await Promise.all([emitFolders(), emitDocs(), emitQueueCount(), emitConflicts()]);
}

export async function saveMeta<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save setting'));
  });
}

export async function loadMeta<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve((req.result ?? null) as T | null);
    req.onerror = () => reject(req.error || new Error('Failed to read setting'));
  });
}

export function loadPageMargins(): PageMargins {
  try {
    const raw = window.localStorage.getItem(PAGE_MARGINS_KEY);
    if (!raw) return DEFAULT_PAGE_MARGINS;
    const parsed = JSON.parse(raw) as Partial<PageMargins>;
    const topBottomPx = Math.max(8, Math.min(96, Math.round(Number(parsed.topBottomPx) || 40)));
    const leftRightPx = Math.max(8, Math.min(96, Math.round(Number(parsed.leftRightPx) || 40)));
    const preset =
      parsed.preset === 'narrow' ||
      parsed.preset === 'normal' ||
      parsed.preset === 'wide' ||
      parsed.preset === 'custom'
        ? parsed.preset
        : 'custom';
    return { preset, topBottomPx, leftRightPx };
  } catch {
    return DEFAULT_PAGE_MARGINS;
  }
}

export function savePageMargins(margins: PageMargins): void {
  try {
    window.localStorage.setItem(PAGE_MARGINS_KEY, JSON.stringify(margins));
  } catch {
    // Ignore storage quota errors
  }
}

export function collectLocalDescendantFolderIds(
  folderId: string,
  allFolders: Folder[],
): string[] {
  const result: string[] = [];
  const queue = [folderId];
  const seen = new Set<string>([folderId]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const f of allFolders) {
      if (f.parentId === current && !seen.has(f.id)) {
        seen.add(f.id);
        result.push(f.id);
        queue.push(f.id);
      }
    }
  }
  return result;
}

async function getAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error || new Error('Failed to read local data'));
  });
}

async function putRecord<T>(storeName: string, record: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to write local data'));
  });
}

async function putMany<T>(storeName: string, records: T[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const r of records) store.put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save records'));
  });
}

async function deleteRecord(storeName: string, id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete record'));
  });
}

async function deleteManyByStore(ops: { store: string; id: string }[]): Promise<void> {
  if (ops.length === 0) return;
  const stores = Array.from(new Set(ops.map((o) => o.store)));
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    for (const op of ops) {
      tx.objectStore(op.store).delete(op.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete records'));
  });
}

function hydrateDates<T extends { createdAt?: unknown; updatedAt?: unknown }>(item: T): T {
  const toDate = (v: unknown) => {
    if (v instanceof Date) return v;
    if (typeof v === 'string' || typeof v === 'number') {
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? new Date() : d;
    }
    return new Date();
  };
  return {
    ...item,
    createdAt: toDate(item.createdAt),
    updatedAt: toDate(item.updatedAt),
  };
}

function matchesAccount(ownerId: string | undefined, accountId = activeAccountId): boolean {
  const normalized = ownerId || LOCAL_OWNER_ID;
  return normalized === accountId;
}

async function emitFolders() {
  const all = await getAll<Folder>(STORE_FOLDERS);
  const list = all.filter((f) => matchesAccount(f.ownerId)).map(hydrateDates);
  list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  folderListeners.forEach((fn) => fn(list));
}

async function emitDocs() {
  const all = await getAll<NoteDocument>(STORE_DOCS);
  const list = all.filter((d) => matchesAccount(d.ownerId)).map(hydrateDates);
  docListeners.forEach((fn) => fn(list));
}

async function emitQueueCount() {
  const all = await getAll<SyncQueueItem>(STORE_SYNC_QUEUE);
  const count = all.filter((q) => q.accountId === activeAccountId).length;
  queueChangeListeners.forEach((fn) => fn(count));
}

async function emitConflicts() {
  const all = await getAll<SyncConflict>(STORE_CONFLICTS);
  const list = all
    .filter((c) => c.accountId === activeAccountId)
    .sort((a, b) => b.detectedAtMs - a.detectedAtMs);
  conflictListeners.forEach((fn) => fn(list));
}

function notifyLocalMutation() {
  if (!isCloudAccountActive()) return;
  localMutationListeners.forEach((fn) => fn());
}

export function subscribeLocalFolders(onData: Listener<Folder>): () => void {
  folderListeners.add(onData);
  void emitFolders();
  return () => {
    folderListeners.delete(onData);
  };
}

export function subscribeLocalDocuments(onData: Listener<NoteDocument>): () => void {
  docListeners.add(onData);
  void emitDocs();
  return () => {
    docListeners.delete(onData);
  };
}

export function subscribeSyncQueueCount(onCount: (count: number) => void): () => void {
  queueChangeListeners.add(onCount);
  void emitQueueCount();
  return () => {
    queueChangeListeners.delete(onCount);
  };
}

export function subscribeSyncConflicts(onData: Listener<SyncConflict>): () => void {
  conflictListeners.add(onData);
  void emitConflicts();
  return () => {
    conflictListeners.delete(onData);
  };
}

export function subscribeLocalMutations(onMutate: () => void): () => void {
  localMutationListeners.add(onMutate);
  return () => {
    localMutationListeners.delete(onMutate);
  };
}

async function enqueueSyncOp(
  accountId: string,
  entityType: 'folder' | 'document',
  entityId: string,
  op: SyncQueueOpType,
  updatedAtMs: number,
): Promise<void> {
  if (!isCloudAccountActive(accountId)) return;
  const item: SyncQueueItem = {
    id: `${accountId}:${entityType}:${entityId}`,
    accountId,
    entityType,
    entityId,
    op,
    updatedAtMs,
  };
  await putRecord(STORE_SYNC_QUEUE, item);
  await emitQueueCount();
  notifyLocalMutation();
}

async function recordTombstone(
  accountId: string,
  entityType: 'folder' | 'document',
  entityId: string,
  deletedAtMs: number,
): Promise<void> {
  if (!isCloudAccountActive(accountId)) return;
  const t: SyncTombstone = {
    key: `${accountId}:${entityType}:${entityId}`,
    accountId,
    entityType,
    entityId,
    deletedAtMs,
  };
  await putRecord(STORE_TOMBSTONES, t);
}

export async function saveDocumentRevision(
  accountId: string,
  docId: string,
  snapshot: {
    title: string;
    originalFileName: string;
    contentHtml: string;
    tags: string[];
    fontFamily: string;
    baseFontSize: number;
  },
  source: DocumentRevision['source'],
  options?: { force?: boolean },
): Promise<void> {
  const all = await getAll<DocumentRevision>(STORE_REVISIONS);
  const existing = all
    .filter((r) => r.accountId === accountId && r.docId === docId)
    .sort((a, b) => b.savedAtMs - a.savedAtMs);

  const now = Date.now();
  if (
    !options?.force &&
    existing.length > 0 &&
    existing[0].source === source &&
    now - existing[0].savedAtMs < REVISION_MIN_INTERVAL_MS
  ) {
    return;
  }

  const rev: DocumentRevision = {
    id: generateSafeId('rev'),
    accountId,
    docId,
    title: snapshot.title,
    originalFileName: snapshot.originalFileName,
    contentHtml: sanitizeHtml(snapshot.contentHtml),
    tags: normalizeTags(snapshot.tags),
    fontFamily: snapshot.fontFamily,
    baseFontSize: clampFontSize(snapshot.baseFontSize),
    savedAtMs: now,
    source,
  };
  await putRecord(STORE_REVISIONS, rev);

  // Prune old revisions beyond limit
  if (existing.length + 1 > MAX_REVISIONS_PER_DOC) {
    const stale = existing.slice(MAX_REVISIONS_PER_DOC - 1);
    await deleteManyByStore(stale.map((r) => ({ store: STORE_REVISIONS, id: r.id })));
  }
}

export async function getRevisionsForDocument(
  docId: string,
  accountId = activeAccountId,
): Promise<DocumentRevision[]> {
  const all = await getAll<DocumentRevision>(STORE_REVISIONS);
  return all
    .filter((r) => r.accountId === accountId && r.docId === docId)
    .sort((a, b) => b.savedAtMs - a.savedAtMs);
}

function clampFontSize(size: number): number {
  const num = Number.isFinite(size) ? Math.round(size) : 16;
  return Math.max(LIMITS.FONT_SIZE_MIN, Math.min(LIMITS.FONT_SIZE_MAX, num));
}

export async function localCreateFolder(input: {
  name: string;
  parentId?: string;
  sortOrder?: number;
}): Promise<string> {
  const id = generateSafeId('fld');
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const ownerId = activeAccountId;
  const folder: Folder = {
    id,
    ownerId,
    name: input.name.trim().slice(0, LIMITS.FOLDER_NAME_MAX),
    parentId: (input.parentId || '').trim(),
    sortOrder: Math.max(0, Math.min(LIMITS.SORT_ORDER_MAX, Math.round(input.sortOrder ?? 0))),
    isPinned: false,
    syncUpdatedAtMs: nowMs,
    createdAt: now,
    updatedAt: now,
  };
  await putRecord(STORE_FOLDERS, folder);
  await enqueueSyncOp(ownerId, 'folder', id, 'upsertFolder', nowMs);
  await emitFolders();
  return id;
}

export async function localRenameFolder(folder: Folder, newName: string): Promise<void> {
  const nowMs = Date.now();
  const updated: Folder = {
    ...folder,
    ownerId: folder.ownerId || activeAccountId,
    name: newName.trim().slice(0, LIMITS.FOLDER_NAME_MAX),
    syncUpdatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  await putRecord(STORE_FOLDERS, updated);
  await enqueueSyncOp(updated.ownerId, 'folder', updated.id, 'upsertFolder', nowMs);
  await emitFolders();
}

export async function localTogglePinFolder(folder: Folder): Promise<void> {
  const nowMs = Date.now();
  const updated: Folder = {
    ...folder,
    ownerId: folder.ownerId || activeAccountId,
    isPinned: !folder.isPinned,
    syncUpdatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  await putRecord(STORE_FOLDERS, updated);
  await enqueueSyncOp(updated.ownerId, 'folder', updated.id, 'upsertFolder', nowMs);
  await emitFolders();
}

export async function localMoveFolder(folder: Folder, newParentId: string): Promise<void> {
  if (newParentId === folder.id) {
    throw new Error('A folder cannot be moved inside itself.');
  }
  const nowMs = Date.now();
  const updated: Folder = {
    ...folder,
    ownerId: folder.ownerId || activeAccountId,
    parentId: newParentId.trim(),
    syncUpdatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  await putRecord(STORE_FOLDERS, updated);
  await enqueueSyncOp(updated.ownerId, 'folder', updated.id, 'upsertFolder', nowMs);
  await emitFolders();
}

export async function localDeleteFolderCascade(
  folderId: string,
  allFolders: Folder[],
  allDocs: NoteDocument[],
): Promise<void> {
  const ownerId = activeAccountId;
  const nowMs = Date.now();
  const toDelete = new Set<string>([folderId]);
  const queue = [folderId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const f of allFolders) {
      if (f.parentId === cur && !toDelete.has(f.id)) {
        toDelete.add(f.id);
        queue.push(f.id);
      }
    }
  }
  const ops: { store: string; id: string }[] = [];
  for (const d of allDocs) {
    if (toDelete.has(d.folderId)) {
      ops.push({ store: STORE_DOCS, id: d.id });
      await recordTombstone(ownerId, 'document', d.id, nowMs);
      await enqueueSyncOp(ownerId, 'document', d.id, 'deleteDoc', nowMs);
    }
  }
  for (const fid of toDelete) {
    ops.push({ store: STORE_FOLDERS, id: fid });
    await recordTombstone(ownerId, 'folder', fid, nowMs);
    await enqueueSyncOp(ownerId, 'folder', fid, 'deleteFolder', nowMs);
  }
  await deleteManyByStore(ops);
  await emitFolders();
  await emitDocs();
}

export async function localCreateDocument(input: {
  folderId?: string;
  title: string;
  fileType: DocFileType;
  originalFileName?: string;
  contentHtml?: string;
  tags?: string[];
  fontFamily?: string;
  baseFontSize?: number;
}): Promise<string> {
  const id = generateSafeId('doc');
  const ownerId = activeAccountId;
  const title = (input.title || 'Untitled Note').trim().slice(0, LIMITS.DOC_TITLE_MAX) || 'Untitled Note';
  const contentHtml = sanitizeHtml(input.contentHtml || '<p></p>');
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const docItem: NoteDocument = {
    id,
    ownerId,
    folderId: (input.folderId || '').trim(),
    title,
    fileType: input.fileType,
    originalFileName:
      input.fileType === 'docx'
        ? ensureDocxExtension(input.originalFileName || title)
        : (input.originalFileName || '').trim().slice(0, LIMITS.FILE_NAME_MAX),
    contentHtml,
    excerpt: computeExcerpt(contentHtml),
    tags: normalizeTags(input.tags || []),
    fontFamily: (input.fontFamily || 'Source Serif 4').slice(0, LIMITS.FONT_FAMILY_MAX),
    baseFontSize: clampFontSize(input.baseFontSize ?? 16),
    wordCount: computeWordCount(contentHtml),
    isPinned: false,
    syncUpdatedAtMs: nowMs,
    createdAt: now,
    updatedAt: now,
  };
  await putRecord(STORE_DOCS, docItem);
  await enqueueSyncOp(ownerId, 'document', id, 'upsertDoc', nowMs);
  await emitDocs();
  return id;
}

export async function localSaveDocument(
  docId: string,
  patch: {
    title: string;
    fileType: DocFileType;
    originalFileName: string;
    contentHtml: string;
    tags: string[];
    fontFamily: string;
    baseFontSize: number;
  },
): Promise<void> {
  const existingList = await getAll<NoteDocument>(STORE_DOCS);
  const current = existingList.find((d) => d.id === docId && matchesAccount(d.ownerId));
  if (!current) return;

  const ownerId = current.ownerId || activeAccountId;
  const title = (patch.title || 'Untitled Note').trim().slice(0, LIMITS.DOC_TITLE_MAX) || 'Untitled Note';
  const contentHtml = sanitizeHtml(patch.contentHtml || '');
  const nowMs = Date.now();

  // Save throttled recoverable revision before overwriting when content actually changed
  if (current.contentHtml !== contentHtml || current.title !== title) {
    await saveDocumentRevision(
      ownerId,
      docId,
      {
        title: current.title,
        originalFileName: current.originalFileName,
        contentHtml: current.contentHtml,
        tags: current.tags,
        fontFamily: current.fontFamily,
        baseFontSize: current.baseFontSize,
      },
      'local',
    );
  }

  const updated: NoteDocument = {
    ...current,
    ownerId,
    title,
    fileType: patch.fileType,
    originalFileName:
      patch.fileType === 'docx'
        ? ensureDocxExtension(patch.originalFileName || title)
        : (patch.originalFileName || '').trim().slice(0, LIMITS.FILE_NAME_MAX),
    contentHtml,
    excerpt: computeExcerpt(contentHtml),
    tags: normalizeTags(patch.tags),
    fontFamily: (patch.fontFamily || 'Source Serif 4').slice(0, LIMITS.FONT_FAMILY_MAX),
    baseFontSize: clampFontSize(patch.baseFontSize),
    wordCount: computeWordCount(contentHtml),
    syncUpdatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  await putRecord(STORE_DOCS, updated);
  await enqueueSyncOp(ownerId, 'document', docId, 'upsertDoc', nowMs);
  await emitDocs();
}

export async function localTogglePinDocument(docItem: NoteDocument): Promise<void> {
  const nowMs = Date.now();
  const ownerId = docItem.ownerId || activeAccountId;
  const updated: NoteDocument = {
    ...docItem,
    ownerId,
    isPinned: !docItem.isPinned,
    syncUpdatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  await putRecord(STORE_DOCS, updated);
  await enqueueSyncOp(ownerId, 'document', docItem.id, 'upsertDoc', nowMs);
  await emitDocs();
}

export async function localMoveDocument(docId: string, targetFolderId: string): Promise<void> {
  const existingList = await getAll<NoteDocument>(STORE_DOCS);
  const current = existingList.find((d) => d.id === docId && matchesAccount(d.ownerId));
  if (!current) return;
  const nowMs = Date.now();
  const ownerId = current.ownerId || activeAccountId;
  const updated: NoteDocument = {
    ...current,
    ownerId,
    folderId: targetFolderId.trim(),
    syncUpdatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  await putRecord(STORE_DOCS, updated);
  await enqueueSyncOp(ownerId, 'document', docId, 'upsertDoc', nowMs);
  await emitDocs();
}

export async function localDeleteDocument(docId: string): Promise<void> {
  const ownerId = activeAccountId;
  const nowMs = Date.now();
  await deleteRecord(STORE_DOCS, docId);
  await recordTombstone(ownerId, 'document', docId, nowMs);
  await enqueueSyncOp(ownerId, 'document', docId, 'deleteDoc', nowMs);
  await emitDocs();
}

export async function localRenameDocument(
  docItem: NoteDocument,
  newTitle: string,
): Promise<void> {
  const trimmed = newTitle.trim().slice(0, LIMITS.DOC_TITLE_MAX);
  if (!trimmed) throw new Error('Please enter a file name.');
  const nowMs = Date.now();
  const ownerId = docItem.ownerId || activeAccountId;
  const updated: NoteDocument = {
    ...docItem,
    ownerId,
    title: trimmed,
    originalFileName:
      docItem.fileType === 'docx'
        ? ensureDocxExtension(trimmed)
        : (docItem.originalFileName || trimmed).slice(0, LIMITS.FILE_NAME_MAX),
    syncUpdatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  await putRecord(STORE_DOCS, updated);
  await enqueueSyncOp(ownerId, 'document', docItem.id, 'upsertDoc', nowMs);
  await emitDocs();
}

function stripDocxExt(name: string): string {
  return name.trim().replace(/\.docx$/i, '').trim();
}

export function hasNameConflict(name: string, existingNames: string[]): boolean {
  const target = name.trim().toLowerCase();
  if (!target) return false;
  return existingNames.some((n) => n.trim().toLowerCase() === target);
}

/**
 * Generates a unique numbered copy name like "Notes (1)", "Notes (2)", etc.
 * If the source already ends with " (n)" or " (Copy)", strips that suffix first
 * so copying "Notes (1)" produces "Notes (2)" instead of "Notes (1) (1)".
 */
export function getUniqueCopyName(
  sourceName: string,
  existingNames: string[],
  maxLen: number,
): string {
  const cleaned = sourceName.trim();
  const baseStem =
    cleaned.replace(/\s+\((?:\d+|copy)\)$/i, '').trim() || cleaned || 'Untitled';
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));

  if (!taken.has(cleaned.toLowerCase())) {
    return cleaned.slice(0, maxLen);
  }

  for (let n = 1; n < 10000; n++) {
    const suffix = ` (${n})`;
    const maxStemLen = Math.max(1, maxLen - suffix.length);
    const candidate = `${baseStem.slice(0, maxStemLen).trimEnd()}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `${baseStem.slice(0, Math.max(1, maxLen - 12))} (${Date.now()})`.slice(0, maxLen);
}

export async function localCopyDocument(
  docItem: NoteDocument,
  targetFolderId: string,
  allDocs: NoteDocument[] = [],
  customTitle?: string,
): Promise<{ id: string; title: string; originalFileName: string }> {
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const ownerId = activeAccountId;
  const cleanTarget = targetFolderId.trim();

  const existingNamesInTarget: string[] = [];
  for (const d of allDocs) {
    if ((d.folderId || '') !== cleanTarget) continue;
    existingNamesInTarget.push(d.title);
    if (d.originalFileName) {
      existingNamesInTarget.push(stripDocxExt(d.originalFileName));
    }
  }

  const desired = customTitle ? stripDocxExt(customTitle) : docItem.title;
  const title = getUniqueCopyName(desired, existingNamesInTarget, LIMITS.DOC_TITLE_MAX);
  const originalFileName =
    docItem.fileType === 'docx' ? ensureDocxExtension(title) : title;

  const newId = generateSafeId('doc');
  const copy: NoteDocument = {
    ...docItem,
    id: newId,
    ownerId,
    folderId: cleanTarget,
    title,
    originalFileName,
    isPinned: false,
    syncUpdatedAtMs: nowMs,
    createdAt: now,
    updatedAt: now,
  };
  await putRecord(STORE_DOCS, copy);
  await enqueueSyncOp(ownerId, 'document', newId, 'upsertDoc', nowMs);
  await emitDocs();
  return { id: newId, title, originalFileName };
}

export async function localCopyFolderCascade(
  sourceFolder: Folder,
  targetParentId: string,
  allFolders: Folder[],
  allDocs: NoteDocument[],
  customName?: string,
): Promise<{ id: string; name: string }> {
  const cleanTarget = targetParentId.trim();
  if (cleanTarget === sourceFolder.id) {
    throw new Error('A folder cannot be copied inside itself.');
  }
  const descendants = collectLocalDescendantFolderIds(sourceFolder.id, allFolders);
  if (cleanTarget && descendants.includes(cleanTarget)) {
    throw new Error('A folder cannot be copied inside one of its subfolders.');
  }

  const existingNamesInTarget = allFolders
    .filter((f) => (f.parentId || '') === cleanTarget)
    .map((f) => f.name);
  const desiredRootName = customName ? customName.trim() : sourceFolder.name;
  const rootName = getUniqueCopyName(
    desiredRootName,
    existingNamesInTarget,
    LIMITS.FOLDER_NAME_MAX,
  );

  const nowMs = Date.now();
  const now = new Date(nowMs);
  const ownerId = activeAccountId;
  const idMap = new Map<string, string>();
  const newFolders: Folder[] = [];
  const newDocs: NoteDocument[] = [];

  const toCopyIds = [sourceFolder.id, ...descendants];
  const folderById = new Map(allFolders.map((f) => [f.id, f]));

  for (const oldId of toCopyIds) {
    const f = folderById.get(oldId);
    if (!f) continue;
    const newId = generateSafeId('fld');
    idMap.set(oldId, newId);
    const isRootOfCopy = oldId === sourceFolder.id;
    const parentId = isRootOfCopy ? cleanTarget : idMap.get(f.parentId) || cleanTarget;
    const name = isRootOfCopy ? rootName : f.name;
    newFolders.push({
      id: newId,
      ownerId,
      name,
      parentId,
      sortOrder: f.sortOrder,
      isPinned: false,
      syncUpdatedAtMs: nowMs,
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const d of allDocs) {
    const mappedFolderId = idMap.get(d.folderId);
    if (!mappedFolderId) continue;
    const newDocId = generateSafeId('doc');
    newDocs.push({
      ...d,
      id: newDocId,
      ownerId,
      folderId: mappedFolderId,
      isPinned: false,
      syncUpdatedAtMs: nowMs,
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const nf of newFolders) {
    await putRecord(STORE_FOLDERS, nf);
    await enqueueSyncOp(ownerId, 'folder', nf.id, 'upsertFolder', nowMs);
  }
  for (const nd of newDocs) {
    await putRecord(STORE_DOCS, nd);
    await enqueueSyncOp(ownerId, 'document', nd.id, 'upsertDoc', nowMs);
  }

  await emitFolders();
  await emitDocs();
  return { id: idMap.get(sourceFolder.id) || '', name: rootName };
}

export async function localSeedStarter(): Promise<{
  subjectsId: string;
  litId: string;
  gramId: string;
  literaryTermsId: string;
  voiceId: string;
}> {
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const ownerId = activeAccountId;
  const subjectsId = generateSafeId('fld');
  const litId = generateSafeId('fld');
  const literaryTermsId = generateSafeId('fld');
  const historyLitId = generateSafeId('fld');
  const poetsWorksId = generateSafeId('fld');
  const gramId = generateSafeId('fld');
  const partsSpeechId = generateSafeId('fld');
  const svaId = generateSafeId('fld');
  const voiceId = generateSafeId('fld');
  const narrationId = generateSafeId('fld');

  const rawFolders: Omit<Folder, 'ownerId' | 'createdAt' | 'updatedAt'>[] = [
    { id: subjectsId, name: 'Subjects', parentId: '', sortOrder: 0, isPinned: true },
    { id: litId, name: 'English Literature', parentId: subjectsId, sortOrder: 0, isPinned: true },
    { id: literaryTermsId, name: 'Literary Terms', parentId: litId, sortOrder: 0, isPinned: false },
    { id: historyLitId, name: 'History of Literature', parentId: litId, sortOrder: 1, isPinned: false },
    { id: poetsWorksId, name: 'Poets & Works', parentId: litId, sortOrder: 2, isPinned: false },
    { id: gramId, name: 'English Grammar', parentId: subjectsId, sortOrder: 1, isPinned: true },
    { id: partsSpeechId, name: 'Parts of Speech', parentId: gramId, sortOrder: 0, isPinned: false },
    { id: svaId, name: 'Subject-Verb Agreement', parentId: gramId, sortOrder: 1, isPinned: false },
    { id: voiceId, name: 'Voice', parentId: gramId, sortOrder: 2, isPinned: false },
    { id: narrationId, name: 'Narration', parentId: gramId, sortOrder: 3, isPinned: false },
  ];

  await putMany(
    STORE_FOLDERS,
    rawFolders.map((f) => ({
      ...f,
      ownerId,
      syncUpdatedAtMs: nowMs,
      createdAt: now,
      updatedAt: now,
    })),
  );
  for (const f of rawFolders) {
    await enqueueSyncOp(ownerId, 'folder', f.id, 'upsertFolder', nowMs);
  }

  await localCreateDocument({
    folderId: literaryTermsId,
    title: 'Simile & Metaphor',
    fileType: 'docx',
    originalFileName: 'Simile-and-Metaphor.docx',
    contentHtml: `<h1>Simile &amp; Metaphor</h1>
<p><strong>Simile</strong> makes a direct comparison between two different things using connecting words such as <em>like</em> or <em>as</em>.</p>
<blockquote>“My love is like a red, red rose.” — Robert Burns</blockquote>
<p><strong>Metaphor</strong> implies a comparison by stating that one thing <em>is</em> another, without using <em>like</em> or <em>as</em>.</p>
<blockquote>“All the world’s a stage, and all the men and women merely players.” — William Shakespeare</blockquote>`,
    tags: ['Literature', 'Terms', 'Poetry'],
    fontFamily: 'Source Serif 4',
    baseFontSize: 17,
  });

  await localCreateDocument({
    folderId: voiceId,
    title: 'Active & Passive Voice Rules',
    fileType: 'docx',
    originalFileName: 'Active-Passive-Voice-Rules.docx',
    contentHtml: `<h1>Active &amp; Passive Voice Rules</h1>
<p>When converting a sentence from <strong>Active Voice</strong> to <strong>Passive Voice</strong>, the object becomes the subject and the main verb takes the past participle (V3) form.</p>
<table>
  <thead>
    <tr>
      <th>Tense</th>
      <th>Active Structure</th>
      <th>Passive Structure</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Present Simple</td>
      <td>write / writes</td>
      <td>am / is / are + written</td>
    </tr>
    <tr>
      <td>Past Simple</td>
      <td>wrote</td>
      <td>was / were + written</td>
    </tr>
  </tbody>
</table>`,
    tags: ['Grammar', 'Voice', 'Rules'],
    fontFamily: 'Plus Jakarta Sans',
    baseFontSize: 16,
  });

  await emitFolders();
  return { subjectsId, litId, gramId, literaryTermsId, voiceId };
}

export async function countLocalDeviceItems(): Promise<{ folders: number; documents: number }> {
  const [folders, docs] = await Promise.all([
    getAll<Folder>(STORE_FOLDERS),
    getAll<NoteDocument>(STORE_DOCS),
  ]);
  return {
    folders: folders.filter((f) => matchesAccount(f.ownerId, LOCAL_OWNER_ID)).length,
    documents: docs.filter((d) => matchesAccount(d.ownerId, LOCAL_OWNER_ID)).length,
  };
}

export async function copyLocalLibraryToAccount(
  targetAccountId: string,
): Promise<{ foldersCopied: number; docsCopied: number }> {
  if (!isCloudAccountActive(targetAccountId)) {
    throw new Error('Sign in with Google first to copy offline notes.');
  }
  const [allFolders, allDocs] = await Promise.all([
    getAll<Folder>(STORE_FOLDERS),
    getAll<NoteDocument>(STORE_DOCS),
  ]);
  const srcFolders = allFolders.filter((f) => matchesAccount(f.ownerId, LOCAL_OWNER_ID));
  const srcDocs = allDocs.filter((d) => matchesAccount(d.ownerId, LOCAL_OWNER_ID));
  const nowMs = Date.now();
  const now = new Date(nowMs);

  const idMap = new Map<string, string>();
  for (const f of srcFolders) {
    idMap.set(f.id, generateSafeId('fld'));
  }

  const newFolders: Folder[] = srcFolders.map((f) => ({
    ...f,
    id: idMap.get(f.id)!,
    ownerId: targetAccountId,
    parentId: f.parentId ? idMap.get(f.parentId) || '' : '',
    driveFileId: undefined,
    syncUpdatedAtMs: nowMs,
    lastSyncedAtMs: undefined,
    createdAt: now,
    updatedAt: now,
  }));

  const newDocs: NoteDocument[] = srcDocs.map((d) => ({
    ...d,
    id: generateSafeId('doc'),
    ownerId: targetAccountId,
    folderId: d.folderId ? idMap.get(d.folderId) || '' : '',
    driveFileId: undefined,
    driveModifiedTime: undefined,
    syncUpdatedAtMs: nowMs,
    lastSyncedAtMs: undefined,
    syncBaseUpdatedAtMs: undefined,
    createdAt: now,
    updatedAt: now,
  }));

  await putMany(STORE_FOLDERS, newFolders);
  await putMany(STORE_DOCS, newDocs);
  for (const f of newFolders) {
    await enqueueSyncOp(targetAccountId, 'folder', f.id, 'upsertFolder', nowMs);
  }
  for (const d of newDocs) {
    await enqueueSyncOp(targetAccountId, 'document', d.id, 'upsertDoc', nowMs);
  }

  if (activeAccountId === targetAccountId) {
    await emitFolders();
    await emitDocs();
  }
  return { foldersCopied: newFolders.length, docsCopied: newDocs.length };
}

// === Sync Engine Database Helpers ===

export async function getAccountSyncSnapshot(accountId: string): Promise<{
  folders: Folder[];
  documents: NoteDocument[];
  queue: SyncQueueItem[];
  tombstones: SyncTombstone[];
  conflicts: SyncConflict[];
}> {
  const [allFolders, allDocs, allQueue, allTombs, allConflicts] = await Promise.all([
    getAll<Folder>(STORE_FOLDERS),
    getAll<NoteDocument>(STORE_DOCS),
    getAll<SyncQueueItem>(STORE_SYNC_QUEUE),
    getAll<SyncTombstone>(STORE_TOMBSTONES),
    getAll<SyncConflict>(STORE_CONFLICTS),
  ]);
  return {
    folders: allFolders.filter((f) => matchesAccount(f.ownerId, accountId)).map(hydrateDates),
    documents: allDocs.filter((d) => matchesAccount(d.ownerId, accountId)).map(hydrateDates),
    queue: allQueue.filter((q) => q.accountId === accountId),
    tombstones: allTombs.filter((t) => t.accountId === accountId),
    conflicts: allConflicts.filter((c) => c.accountId === accountId),
  };
}

export async function syncApplyChanges(
  accountId: string,
  changes: {
    upsertFolders?: Folder[];
    deleteFolderIds?: string[];
    upsertDocs?: NoteDocument[];
    deleteDocIds?: string[];
    upsertTombstones?: SyncTombstone[];
    clearQueueIds?: string[];
  },
): Promise<void> {
  if (changes.upsertFolders?.length) {
    await putMany(STORE_FOLDERS, changes.upsertFolders);
  }
  if (changes.upsertDocs?.length) {
    await putMany(STORE_DOCS, changes.upsertDocs);
  }
  if (changes.upsertTombstones?.length) {
    await putMany(STORE_TOMBSTONES, changes.upsertTombstones);
  }

  const deletes: { store: string; id: string }[] = [];
  for (const id of changes.deleteFolderIds || []) {
    deletes.push({ store: STORE_FOLDERS, id });
  }
  for (const id of changes.deleteDocIds || []) {
    deletes.push({ store: STORE_DOCS, id });
  }
  for (const id of changes.clearQueueIds || []) {
    deletes.push({ store: STORE_SYNC_QUEUE, id });
  }
  if (deletes.length) {
    await deleteManyByStore(deletes);
  }

  if (accountId === activeAccountId) {
    await Promise.all([emitFolders(), emitDocs(), emitQueueCount()]);
  }
}

export async function syncSaveConflict(conflict: SyncConflict): Promise<void> {
  await putRecord(STORE_CONFLICTS, conflict);
  if (conflict.accountId === activeAccountId) {
    await emitConflicts();
  }
}

export async function syncDeleteConflict(conflictId: string): Promise<void> {
  await deleteRecord(STORE_CONFLICTS, conflictId);
  await emitConflicts();
}

export async function getConflictsForAccount(accountId: string): Promise<SyncConflict[]> {
  const all = await getAll<SyncConflict>(STORE_CONFLICTS);
  return all
    .filter((c) => c.accountId === accountId)
    .sort((a, b) => b.detectedAtMs - a.detectedAtMs);
}

export function exportLibraryBackupJson(folders: Folder[], documents: NoteDocument[]) {
  const payload = {
    app: 'My Notes',
    version: 1,
    exportedAt: new Date().toISOString(),
    folders: folders.map((f) => ({
      id: f.id,
      name: f.name,
      parentId: f.parentId,
      sortOrder: f.sortOrder,
      isPinned: f.isPinned,
    })),
    documents: documents.map((d) => ({
      id: d.id,
      folderId: d.folderId,
      title: d.title,
      fileType: d.fileType,
      originalFileName: d.originalFileName,
      contentHtml: d.contentHtml,
      tags: d.tags,
      fontFamily: d.fontFamily,
      baseFontSize: d.baseFontSize,
      isPinned: d.isPinned,
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `My-Notes-Backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function restoreLibraryFromBackupJson(
  file: File,
): Promise<{ foldersCount: number; documentsCount: number }> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Selected file is not a valid JSON backup.');
  }

  const data = parsed as { folders?: unknown[]; documents?: unknown[] };
  if (!Array.isArray(data?.folders) || !Array.isArray(data?.documents)) {
    throw new Error('This backup file is missing folders or documents data.');
  }

  const nowMs = Date.now();
  const now = new Date(nowMs);
  const ownerId = activeAccountId;
  const folderRecords: Folder[] = [];
  for (const raw of data.folders) {
    const f = raw as Partial<Folder>;
    if (!f || typeof f.id !== 'string' || typeof f.name !== 'string') continue;
    folderRecords.push({
      id: f.id.slice(0, LIMITS.ID_MAX),
      ownerId,
      name: f.name.trim().slice(0, LIMITS.FOLDER_NAME_MAX) || 'Untitled Folder',
      parentId: typeof f.parentId === 'string' ? f.parentId.trim() : '',
      sortOrder:
        typeof f.sortOrder === 'number' && Number.isFinite(f.sortOrder)
          ? Math.max(0, Math.min(LIMITS.SORT_ORDER_MAX, Math.round(f.sortOrder)))
          : 0,
      isPinned: Boolean(f.isPinned),
      syncUpdatedAtMs: nowMs,
      createdAt: now,
      updatedAt: now,
    });
  }

  const docRecords: NoteDocument[] = [];
  for (const raw of data.documents) {
    const d = raw as Partial<NoteDocument>;
    if (!d || typeof d.id !== 'string' || typeof d.title !== 'string') continue;
    const title = d.title.trim().slice(0, LIMITS.DOC_TITLE_MAX) || 'Untitled Document';
    const contentHtml = sanitizeHtml(typeof d.contentHtml === 'string' ? d.contentHtml : '<p></p>');
    docRecords.push({
      id: d.id.slice(0, LIMITS.ID_MAX),
      ownerId,
      folderId: typeof d.folderId === 'string' ? d.folderId.trim() : '',
      title,
      fileType: 'docx',
      originalFileName: ensureDocxExtension(d.originalFileName || title),
      contentHtml,
      excerpt: computeExcerpt(contentHtml),
      tags: normalizeTags(Array.isArray(d.tags) ? d.tags.map(String) : []),
      fontFamily:
        typeof d.fontFamily === 'string'
          ? d.fontFamily.slice(0, LIMITS.FONT_FAMILY_MAX)
          : 'Source Serif 4',
      baseFontSize: clampFontSize(typeof d.baseFontSize === 'number' ? d.baseFontSize : 16),
      wordCount: computeWordCount(contentHtml),
      isPinned: Boolean(d.isPinned),
      syncUpdatedAtMs: nowMs,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (folderRecords.length > 0) {
    await putMany(STORE_FOLDERS, folderRecords);
    for (const f of folderRecords) {
      await enqueueSyncOp(ownerId, 'folder', f.id, 'upsertFolder', nowMs);
    }
  }
  if (docRecords.length > 0) {
    await putMany(STORE_DOCS, docRecords);
    for (const d of docRecords) {
      await enqueueSyncOp(ownerId, 'document', d.id, 'upsertDoc', nowMs);
    }
  }

  await emitFolders();
  await emitDocs();
  return { foldersCount: folderRecords.length, documentsCount: docRecords.length };
}
