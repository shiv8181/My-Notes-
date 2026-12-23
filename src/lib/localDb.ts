import type { DocFileType, Folder, NoteDocument, PageMargins } from '../types';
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
const DB_VERSION = 2;
const STORE_FOLDERS = 'folders';
const STORE_DOCS = 'documents';
const STORE_META = 'meta';
const LOCAL_OWNER_ID = 'local-device';
const PAGE_MARGINS_KEY = 'my-notes-page-margins';

type Listener<T> = (items: T[]) => void;

const folderListeners = new Set<Listener<Folder>>();
const docListeners = new Set<Listener<NoteDocument>>();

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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local database'));
  });
  return dbPromise;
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

async function deleteMany(ops: { store: string; id: string }[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_FOLDERS, STORE_DOCS], 'readwrite');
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

async function emitFolders() {
  const list = (await getAll<Folder>(STORE_FOLDERS)).map(hydrateDates);
  list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  folderListeners.forEach((fn) => fn(list));
}

async function emitDocs() {
  const list = (await getAll<NoteDocument>(STORE_DOCS)).map(hydrateDates);
  docListeners.forEach((fn) => fn(list));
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
  const now = new Date();
  const folder: Folder = {
    id,
    ownerId: LOCAL_OWNER_ID,
    name: input.name.trim().slice(0, LIMITS.FOLDER_NAME_MAX),
    parentId: (input.parentId || '').trim(),
    sortOrder: Math.max(0, Math.min(LIMITS.SORT_ORDER_MAX, Math.round(input.sortOrder ?? 0))),
    isPinned: false,
    createdAt: now,
    updatedAt: now,
  };
  await putRecord(STORE_FOLDERS, folder);
  await emitFolders();
  return id;
}

export async function localRenameFolder(folder: Folder, newName: string): Promise<void> {
  const updated: Folder = {
    ...folder,
    name: newName.trim().slice(0, LIMITS.FOLDER_NAME_MAX),
    updatedAt: new Date(),
  };
  await putRecord(STORE_FOLDERS, updated);
  await emitFolders();
}

export async function localTogglePinFolder(folder: Folder): Promise<void> {
  const updated: Folder = {
    ...folder,
    isPinned: !folder.isPinned,
    updatedAt: new Date(),
  };
  await putRecord(STORE_FOLDERS, updated);
  await emitFolders();
}

export async function localMoveFolder(folder: Folder, newParentId: string): Promise<void> {
  if (newParentId === folder.id) {
    throw new Error('A folder cannot be moved inside itself.');
  }
  const updated: Folder = {
    ...folder,
    parentId: newParentId.trim(),
    updatedAt: new Date(),
  };
  await putRecord(STORE_FOLDERS, updated);
  await emitFolders();
}

export async function localDeleteFolderCascade(
  folderId: string,
  allFolders: Folder[],
  allDocs: NoteDocument[],
): Promise<void> {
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
    if (toDelete.has(d.folderId)) ops.push({ store: STORE_DOCS, id: d.id });
  }
  for (const fid of toDelete) {
    ops.push({ store: STORE_FOLDERS, id: fid });
  }
  await deleteMany(ops);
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
  const title = (input.title || 'Untitled Note').trim().slice(0, LIMITS.DOC_TITLE_MAX) || 'Untitled Note';
  const contentHtml = sanitizeHtml(input.contentHtml || '<p></p>');
  const now = new Date();
  const docItem: NoteDocument = {
    id,
    ownerId: LOCAL_OWNER_ID,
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
    createdAt: now,
    updatedAt: now,
  };
  await putRecord(STORE_DOCS, docItem);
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
  const current = existingList.find((d) => d.id === docId);
  if (!current) return;
  const title = (patch.title || 'Untitled Note').trim().slice(0, LIMITS.DOC_TITLE_MAX) || 'Untitled Note';
  const contentHtml = sanitizeHtml(patch.contentHtml || '');
  const updated: NoteDocument = {
    ...current,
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
    updatedAt: new Date(),
  };
  await putRecord(STORE_DOCS, updated);
  await emitDocs();
}

export async function localTogglePinDocument(docItem: NoteDocument): Promise<void> {
  const updated: NoteDocument = {
    ...docItem,
    isPinned: !docItem.isPinned,
    updatedAt: new Date(),
  };
  await putRecord(STORE_DOCS, updated);
  await emitDocs();
}

export async function localMoveDocument(docId: string, targetFolderId: string): Promise<void> {
  const existingList = await getAll<NoteDocument>(STORE_DOCS);
  const current = existingList.find((d) => d.id === docId);
  if (!current) return;
  const updated: NoteDocument = {
    ...current,
    folderId: targetFolderId.trim(),
    updatedAt: new Date(),
  };
  await putRecord(STORE_DOCS, updated);
  await emitDocs();
}

export async function localDeleteDocument(docId: string): Promise<void> {
  await deleteRecord(STORE_DOCS, docId);
  await emitDocs();
}

export async function localSeedStarter(): Promise<{
  subjectsId: string;
  litId: string;
  gramId: string;
  literaryTermsId: string;
  voiceId: string;
}> {
  const now = new Date();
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
      ownerId: LOCAL_OWNER_ID,
      createdAt: now,
      updatedAt: now,
    })),
  );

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

  const now = new Date();
  const folderRecords: Folder[] = [];
  for (const raw of data.folders) {
    const f = raw as Partial<Folder>;
    if (!f || typeof f.id !== 'string' || typeof f.name !== 'string') continue;
    folderRecords.push({
      id: f.id.slice(0, LIMITS.ID_MAX),
      ownerId: LOCAL_OWNER_ID,
      name: f.name.trim().slice(0, LIMITS.FOLDER_NAME_MAX) || 'Untitled Folder',
      parentId: typeof f.parentId === 'string' ? f.parentId.trim() : '',
      sortOrder:
        typeof f.sortOrder === 'number' && Number.isFinite(f.sortOrder)
          ? Math.max(0, Math.min(LIMITS.SORT_ORDER_MAX, Math.round(f.sortOrder)))
          : 0,
      isPinned: Boolean(f.isPinned),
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
      ownerId: LOCAL_OWNER_ID,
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
      createdAt: now,
      updatedAt: now,
    });
  }

  if (folderRecords.length > 0) {
    await putMany(STORE_FOLDERS, folderRecords);
  }
  if (docRecords.length > 0) {
    await putMany(STORE_DOCS, docRecords);
  }

  await emitFolders();
  await emitDocs();
  return { foldersCount: folderRecords.length, documentsCount: docRecords.length };
}

