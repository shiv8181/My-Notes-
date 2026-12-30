import type { Timestamp } from 'firebase/firestore';

export type DocFileType = 'note' | 'docx';
export type NavTab = 'home' | 'folders' | 'tags' | 'recent';

export interface DocHeadingItem {
  id: string;
  pos: number;
  level: number; // 1..6 (h1..h6)
  text: string;
}

export type HeadingLabels = Record<number, string>;

export const DEFAULT_HEADING_LABELS: HeadingLabels = {
  1: 'Heading 1',
  2: 'Heading 2',
  3: 'Heading 3',
  4: 'Heading 4',
  5: 'Heading 5',
  6: 'Heading 6',
};

const HEADING_LABELS_STORAGE_KEY = 'my-notes-heading-labels';

export function loadHeadingLabels(): HeadingLabels {
  try {
    const raw = localStorage.getItem(HEADING_LABELS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HEADING_LABELS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: HeadingLabels = { ...DEFAULT_HEADING_LABELS };
    for (const lvl of [1, 2, 3, 4, 5, 6]) {
      const val = parsed?.[String(lvl)];
      if (typeof val === 'string' && val.trim()) {
        out[lvl] = val.trim().slice(0, 28);
      }
    }
    return out;
  } catch {
    return { ...DEFAULT_HEADING_LABELS };
  }
}

export function saveHeadingLabels(labels: HeadingLabels): HeadingLabels {
  const sanitized: HeadingLabels = { ...DEFAULT_HEADING_LABELS };
  for (const lvl of [1, 2, 3, 4, 5, 6]) {
    const val = labels[lvl];
    sanitized[lvl] = typeof val === 'string' && val.trim()
      ? val.trim().slice(0, 28)
      : DEFAULT_HEADING_LABELS[lvl];
  }
  try {
    localStorage.setItem(HEADING_LABELS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
  return sanitized;
}

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 100,
  FOLDER_NAME_MAX: 100,
  SORT_ORDER_MAX: 10000,
  DOC_TITLE_MAX: 200,
  FILE_NAME_MAX: 255,
  CONTENT_HTML_MAX: 500000,
  EXCERPT_MAX: 280,
  TAGS_MAX_COUNT: 10,
  TAG_MAX_LEN: 32,
  FONT_FAMILY_MAX: 64,
  FONT_SIZE_MIN: 10,
  FONT_SIZE_MAX: 48,
  WORD_COUNT_MAX: 200000,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  parentId: string; // "" for root-level folders
  sortOrder: number;
  isPinned: boolean;
  driveFileId?: string;
  syncUpdatedAtMs?: number;
  lastSyncedAtMs?: number;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface NoteDocument {
  id: string;
  ownerId: string;
  folderId: string; // "" for root-level documents
  title: string;
  fileType: DocFileType;
  originalFileName: string;
  contentHtml: string;
  excerpt: string;
  tags: string[];
  fontFamily: string;
  baseFontSize: number;
  wordCount: number;
  isPinned: boolean;
  driveFileId?: string;
  driveModifiedTime?: string;
  syncUpdatedAtMs?: number;
  lastSyncedAtMs?: number;
  syncBaseUpdatedAtMs?: number;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface FontOption {
  label: string;
  value: string;
  previewClass: string;
  docxName: string;
}

export const EDITOR_FONTS: FontOption[] = [
  {
    label: 'Source Serif',
    value: 'Source Serif 4',
    previewClass: 'font-serif',
    docxName: 'Georgia',
  },
  {
    label: 'Plus Jakarta',
    value: 'Plus Jakarta Sans',
    previewClass: 'font-sans',
    docxName: 'Calibri',
  },
  {
    label: 'Lora Classic',
    value: 'Lora',
    previewClass: 'font-serif',
    docxName: 'Book Antiqua',
  },
  {
    label: 'Georgia',
    value: 'Georgia',
    previewClass: 'font-serif',
    docxName: 'Georgia',
  },
  {
    label: 'Times New Roman',
    value: 'Times New Roman',
    previewClass: 'font-serif',
    docxName: 'Times New Roman',
  },
  {
    label: 'IBM Plex Mono',
    value: 'IBM Plex Mono',
    previewClass: 'font-mono',
    docxName: 'Consolas',
  },
];

export const FONT_SIZE_PRESETS = [
  11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28, 32, 36, 42, 48,
];

export type MarginPresetId = 'narrow' | 'normal' | 'wide' | 'custom';

export interface PageMargins {
  preset: MarginPresetId;
  topBottomPx: number;
  leftRightPx: number;
}

export const MARGIN_PRESETS: Record<
  Exclude<MarginPresetId, 'custom'>,
  { label: string; description: string; topBottomPx: number; leftRightPx: number }
> = {
  narrow: {
    label: 'Narrow',
    description: '0.5 in · More text per page',
    topBottomPx: 24,
    leftRightPx: 20,
  },
  normal: {
    label: 'Normal',
    description: '0.8 in · Balanced reading',
    topBottomPx: 40,
    leftRightPx: 40,
  },
  wide: {
    label: 'Wide',
    description: '1.2 in · Classic book margin',
    topBottomPx: 56,
    leftRightPx: 68,
  },
};

export const DEFAULT_PAGE_MARGINS: PageMargins = {
  preset: 'normal',
  topBottomPx: 40,
  leftRightPx: 40,
};

export type PageOrientation = 'portrait' | 'landscape';
export type PageColumns = 1 | 2;

export type StorageLocationMode = 'internal' | 'android-documents' | 'android-external' | 'directory-picker';

export interface StorageLocationConfig {
  mode: StorageLocationMode;
  folderName: string;
  displayLabel: string;
  setupDone: boolean;
}

export type SyncStatus =
  | 'disconnected'
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'error'
  | 'conflict';

export interface GoogleAccountInfo {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
}

export interface DriveStorageQuota {
  limitBytes: number;
  usageBytes: number;
  usageInDriveBytes: number;
}

export type SyncQueueOpType =
  | 'upsertFolder'
  | 'deleteFolder'
  | 'upsertDoc'
  | 'deleteDoc';

export interface SyncQueueItem {
  id: string;
  accountId: string;
  entityType: 'folder' | 'document';
  entityId: string;
  op: SyncQueueOpType;
  updatedAtMs: number;
}

export interface SyncTombstone {
  key: string; // `${accountId}:${entityType}:${entityId}`
  accountId: string;
  entityType: 'folder' | 'document';
  entityId: string;
  deletedAtMs: number;
}

export interface DocumentRevision {
  id: string;
  accountId: string;
  docId: string;
  title: string;
  originalFileName: string;
  contentHtml: string;
  tags: string[];
  fontFamily: string;
  baseFontSize: number;
  savedAtMs: number;
  source: 'local' | 'drive' | 'conflict-local' | 'conflict-drive';
}

export interface ConflictDocSnapshot {
  title: string;
  originalFileName: string;
  contentHtml: string;
  tags: string[];
  fontFamily: string;
  baseFontSize: number;
  folderId: string;
  updatedAtMs: number;
  driveFileId?: string;
  driveModifiedTime?: string;
}

export interface SyncConflict {
  id: string; // `${accountId}:${docId}`
  accountId: string;
  docId: string;
  title: string;
  localVersion: ConflictDocSnapshot;
  remoteVersion: ConflictDocSnapshot;
  detectedAtMs: number;
}

export interface SyncStateSnapshot {
  status: SyncStatus;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
  quota: DriveStorageQuota | null;
  rootFolderUrl: string | null;
  needsReconnect: boolean;
}

export interface NoteTemplate {
  id: string;
  label: string;
  description: string;
  fileType: DocFileType;
  tags: string[];
  html: string;
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'blank',
    label: 'Blank Document',
    description: 'Start writing freely from an empty page.',
    fileType: 'note',
    tags: [],
    html: '<p></p>',
  },
  {
    id: 'grammar-rule',
    label: 'Grammar Rule Sheet',
    description: 'Structured rule summary with comparison table.',
    fileType: 'docx',
    tags: ['Grammar', 'Rules'],
    html: `<h1>Grammar Topic Title</h1>
<p><strong>Core Rule:</strong> Write a clear one-sentence definition explaining when and how this rule applies.</p>
<h2>Structure &amp; Formula</h2>
<blockquote>Subject + Verb + Object &nbsp;|&nbsp; Passive: Object + Helping Verb + V3 + by + Subject</blockquote>
<h2>Examples Comparison</h2>
<table>
  <thead>
    <tr>
      <th>Active / Direct</th>
      <th>Passive / Indirect</th>
      <th>Key Change</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>She writes a poem.</td>
      <td>A poem is written by her.</td>
      <td>Verb shifts to is + V3</td>
    </tr>
    <tr>
      <td>They completed the essay.</td>
      <td>The essay was completed by them.</td>
      <td>Past tense takes was + V3</td>
    </tr>
  </tbody>
</table>
<h2>Common Exceptions</h2>
<ul>
  <li>Note irregular verb forms or special pronouns here.</li>
  <li>Add tricky exam questions to remember.</li>
</ul>`,
  },
  {
    id: 'literary-term',
    label: 'Literary Term Analysis',
    description: 'Definition, origin, literary examples, and exam notes.',
    fileType: 'docx',
    tags: ['Literature', 'Terms'],
    html: `<h1>Literary Term Name</h1>
<p><strong>Definition:</strong> Concise explanation of the literary device and its effect on readers.</p>
<p><strong>Origin / Etymology:</strong> Greek, Latin, or historical period when it gained prominence.</p>
<h2>Classic Examples</h2>
<blockquote>“Quote a memorable verse or prose line here and explain how the device works.”</blockquote>
<ul>
  <li><strong>Example 1:</strong> Author — Work Title (Year)</li>
  <li><strong>Example 2:</strong> Author — Work Title (Year)</li>
</ul>
<h2>Difference from Related Terms</h2>
<p>Clarify how this term differs from commonly confused devices.</p>`,
  },
  {
    id: 'poet-works',
    label: 'Poet & Major Works',
    description: 'Biography, literary era, themes, and key publications.',
    fileType: 'note',
    tags: ['Literature', 'Authors'],
    html: `<h1>Author / Poet Name</h1>
<p><strong>Literary Period:</strong> Romantic / Victorian / Modernist / Elizabethan</p>
<p><strong>Lifespan:</strong> Year – Year</p>
<h2>Major Works</h2>
<table>
  <thead>
    <tr>
      <th>Title</th>
      <th>Year</th>
      <th>Genre / Form</th>
      <th>Central Theme</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Work Title</td>
      <td>Year</td>
      <td>Poem / Novel / Play</td>
      <td>Key idea</td>
    </tr>
  </tbody>
</table>
<h2>Signature Style &amp; Themes</h2>
<ul>
  <li>Characteristic imagery, meter, or narrative voice.</li>
  <li>Famous quotes or critical remarks.</li>
</ul>`,
  },
];
