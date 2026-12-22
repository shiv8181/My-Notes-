import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  type DocFileType,
  type Folder,
  LIMITS,
  type NoteDocument,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  computeExcerpt,
  computeWordCount,
  ensureDocxExtension,
  generateSafeId,
  normalizeTags,
  sanitizeHtml,
} from './sanitize';

function foldersCollection(uid: string) {
  return collection(db, 'users', uid, 'folders');
}

function documentsCollection(uid: string) {
  return collection(db, 'users', uid, 'documents');
}

function clampFontSize(size: number): number {
  const num = Number.isFinite(size) ? Math.round(size) : 16;
  return Math.max(LIMITS.FONT_SIZE_MIN, Math.min(LIMITS.FONT_SIZE_MAX, num));
}

function clampSortOrder(order: number): number {
  const num = Number.isFinite(order) ? Math.round(order) : 0;
  return Math.max(0, Math.min(LIMITS.SORT_ORDER_MAX, num));
}

export async function ensureUserProfile(uid: string, displayName: string): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const cleanName = (displayName || 'Reader').trim().slice(0, LIMITS.DISPLAY_NAME_MAX) || 'Reader';
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: cleanName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeFolders(
  uid: string,
  onData: (folders: Folder[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/folders`;
  const q = query(
    foldersCollection(uid),
    where('ownerId', '==', uid),
    limit(200),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Folder[] = snapshot.docs.map((d) => d.data() as Folder);
      items.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}

export function subscribeDocuments(
  uid: string,
  onData: (docs: NoteDocument[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/documents`;
  const q = query(
    documentsCollection(uid),
    where('ownerId', '==', uid),
    limit(300),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: NoteDocument[] = snapshot.docs.map((d) => d.data() as NoteDocument);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}

export async function createFolder(
  uid: string,
  input: { name: string; parentId?: string; sortOrder?: number },
): Promise<string> {
  const id = generateSafeId('fld');
  const cleanName = input.name.trim().slice(0, LIMITS.FOLDER_NAME_MAX);
  if (!cleanName) throw new Error('Folder name cannot be empty.');
  const parentId = (input.parentId || '').trim().slice(0, LIMITS.ID_MAX);
  const path = `users/${uid}/folders/${id}`;

  try {
    await setDoc(doc(db, 'users', uid, 'folders', id), {
      id,
      ownerId: uid,
      name: cleanName,
      parentId,
      sortOrder: clampSortOrder(input.sortOrder ?? 0),
      isPinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameFolder(
  uid: string,
  folder: Folder,
  newName: string,
): Promise<void> {
  const cleanName = newName.trim().slice(0, LIMITS.FOLDER_NAME_MAX);
  if (!cleanName) throw new Error('Folder name cannot be empty.');
  const path = `users/${uid}/folders/${folder.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'folders', folder.id), {
      name: cleanName,
      sortOrder: clampSortOrder(folder.sortOrder),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function togglePinFolder(
  uid: string,
  folder: Folder,
): Promise<void> {
  const path = `users/${uid}/folders/${folder.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'folders', folder.id), {
      isPinned: !folder.isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function moveFolder(
  uid: string,
  folder: Folder,
  newParentId: string,
): Promise<void> {
  const targetParent = newParentId.trim().slice(0, LIMITS.ID_MAX);
  if (targetParent === folder.id) {
    throw new Error('A folder cannot be moved inside itself.');
  }
  const path = `users/${uid}/folders/${folder.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'folders', folder.id), {
      parentId: targetParent,
      sortOrder: clampSortOrder(folder.sortOrder),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function collectDescendantFolderIds(
  rootId: string,
  allFolders: Folder[],
): string[] {
  const result: string[] = [];
  const queue = [rootId];
  const visited = new Set<string>([rootId]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const f of allFolders) {
      if (f.parentId === current && !visited.has(f.id)) {
        visited.add(f.id);
        result.push(f.id);
        queue.push(f.id);
      }
    }
  }
  return result;
}

export async function deleteFolderCascade(
  uid: string,
  folderId: string,
  allFolders: Folder[],
  allDocs: NoteDocument[],
): Promise<void> {
  const descendantIds = collectDescendantFolderIds(folderId, allFolders);
  const folderIdsToDelete = [folderId, ...descendantIds];
  const folderSet = new Set(folderIdsToDelete);
  const docsToDelete = allDocs.filter((d) => folderSet.has(d.folderId));

  const path = `users/${uid}/folders/${folderId}`;
  try {
    // Delete in chunks of 400 to stay below Firestore's 500-op batch limit
    const ops: { type: 'doc' | 'folder'; id: string }[] = [
      ...docsToDelete.map((d) => ({ type: 'doc' as const, id: d.id })),
      ...[...folderIdsToDelete].reverse().map((id) => ({ type: 'folder' as const, id })),
    ];

    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref =
          op.type === 'doc'
            ? doc(db, 'users', uid, 'documents', op.id)
            : doc(db, 'users', uid, 'folders', op.id);
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createNoteDocument(
  uid: string,
  input: {
    folderId?: string;
    title: string;
    fileType: DocFileType;
    originalFileName?: string;
    contentHtml?: string;
    tags?: string[];
    fontFamily?: string;
    baseFontSize?: number;
  },
): Promise<string> {
  const id = generateSafeId('doc');
  const title = (input.title || 'Untitled Note').trim().slice(0, LIMITS.DOC_TITLE_MAX) || 'Untitled Note';
  const folderId = (input.folderId || '').trim().slice(0, LIMITS.ID_MAX);
  const contentHtml = sanitizeHtml(input.contentHtml || '<p></p>');
  const originalFileName =
    input.fileType === 'docx'
      ? ensureDocxExtension(input.originalFileName || title)
      : (input.originalFileName || '').trim().slice(0, LIMITS.FILE_NAME_MAX);
  const tags = normalizeTags(input.tags || []);
  const fontFamily = (input.fontFamily || 'Source Serif 4').slice(0, LIMITS.FONT_FAMILY_MAX);
  const baseFontSize = clampFontSize(input.baseFontSize ?? 16);
  const path = `users/${uid}/documents/${id}`;

  try {
    await setDoc(doc(db, 'users', uid, 'documents', id), {
      id,
      ownerId: uid,
      folderId,
      title,
      fileType: input.fileType,
      originalFileName,
      contentHtml,
      excerpt: computeExcerpt(contentHtml),
      tags,
      fontFamily,
      baseFontSize,
      wordCount: computeWordCount(contentHtml),
      isPinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveNoteDocument(
  uid: string,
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
  const title = (patch.title || 'Untitled Note').trim().slice(0, LIMITS.DOC_TITLE_MAX) || 'Untitled Note';
  const contentHtml = sanitizeHtml(patch.contentHtml || '');
  const originalFileName =
    patch.fileType === 'docx'
      ? ensureDocxExtension(patch.originalFileName || title)
      : (patch.originalFileName || '').trim().slice(0, LIMITS.FILE_NAME_MAX);
  const tags = normalizeTags(patch.tags);
  const fontFamily = (patch.fontFamily || 'Source Serif 4').slice(0, LIMITS.FONT_FAMILY_MAX);
  const baseFontSize = clampFontSize(patch.baseFontSize);
  const path = `users/${uid}/documents/${docId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'documents', docId), {
      title,
      fileType: patch.fileType,
      originalFileName,
      contentHtml,
      excerpt: computeExcerpt(contentHtml),
      tags,
      fontFamily,
      baseFontSize,
      wordCount: computeWordCount(contentHtml),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function togglePinDocument(
  uid: string,
  documentItem: NoteDocument,
): Promise<void> {
  const path = `users/${uid}/documents/${documentItem.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', documentItem.id), {
      isPinned: !documentItem.isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function moveNoteDocument(
  uid: string,
  docId: string,
  targetFolderId: string,
): Promise<void> {
  const path = `users/${uid}/documents/${docId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', docId), {
      folderId: targetFolderId.trim().slice(0, LIMITS.ID_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNoteDocument(
  uid: string,
  docId: string,
): Promise<void> {
  const path = `users/${uid}/documents/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'documents', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Explicit user-triggered seed matching the exact Literature & Grammar hierarchy (10 folders)
export async function seedStarterFolders(uid: string): Promise<{
  subjectsId: string;
  litId: string;
  gramId: string;
  literaryTermsId: string;
  voiceId: string;
}> {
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

  const entries: { id: string; name: string; parentId: string; sortOrder: number; isPinned: boolean }[] = [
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

  const batch = writeBatch(db);
  for (const entry of entries) {
    batch.set(doc(db, 'users', uid, 'folders', entry.id), {
      id: entry.id,
      ownerId: uid,
      name: entry.name,
      parentId: entry.parentId,
      sortOrder: entry.sortOrder,
      isPinned: entry.isPinned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { subjectsId, litId, gramId, literaryTermsId, voiceId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/folders`);
  }
}

export async function seedSampleDocuments(
  uid: string,
  literaryTermsId: string,
  voiceId: string,
): Promise<void> {
  const sampleHtml1 = `<h1>Simile &amp; Metaphor</h1>
<p><strong>Simile</strong> makes a direct comparison between two different things using connecting words such as <em>like</em> or <em>as</em>.</p>
<blockquote>“My love is like a red, red rose.” — Robert Burns</blockquote>
<p><strong>Metaphor</strong> implies a comparison by stating that one thing <em>is</em> another, without using <em>like</em> or <em>as</em>.</p>
<blockquote>“All the world’s a stage, and all the men and women merely players.” — William Shakespeare</blockquote>
<h2>Quick Comparison</h2>
<table>
  <thead>
    <tr>
      <th>Device</th>
      <th>Signal Words</th>
      <th>Example</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Simile</td>
      <td>like, as</td>
      <td>He fought like a lion.</td>
    </tr>
    <tr>
      <td>Metaphor</td>
      <td>none (direct identity)</td>
      <td>He was a lion in battle.</td>
    </tr>
  </tbody>
</table>`;

  const sampleHtml2 = `<h1>Active &amp; Passive Voice Rules</h1>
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
    <tr>
      <td>Present Continuous</td>
      <td>is / are writing</td>
      <td>is / are + being + written</td>
    </tr>
    <tr>
      <td>Present Perfect</td>
      <td>has / have written</td>
      <td>has / have + been + written</td>
    </tr>
  </tbody>
</table>
<ul>
  <li>Intransitive verbs (sleep, go, arrive) cannot be converted into passive voice.</li>
  <li>Always keep pronoun shifts consistent: <em>I → me</em>, <em>she → her</em>, <em>they → them</em>.</li>
</ul>`;

  await createNoteDocument(uid, {
    folderId: literaryTermsId,
    title: 'Simile & Metaphor',
    fileType: 'docx',
    originalFileName: 'Simile-and-Metaphor.docx',
    contentHtml: sampleHtml1,
    tags: ['Literature', 'Terms', 'Poetry'],
    fontFamily: 'Source Serif 4',
    baseFontSize: 17,
  });

  await createNoteDocument(uid, {
    folderId: voiceId,
    title: 'Active & Passive Voice Rules',
    fileType: 'docx',
    originalFileName: 'Active-Passive-Voice-Rules.docx',
    contentHtml: sampleHtml2,
    tags: ['Grammar', 'Voice', 'Rules'],
    fontFamily: 'Plus Jakarta Sans',
    baseFontSize: 16,
  });
}
