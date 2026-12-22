import { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Folder as FolderIcon,
  Trash2,
  X,
} from 'lucide-react';
import {
  type DocFileType,
  type Folder,
  LIMITS,
  NOTE_TEMPLATES,
  type NoteTemplate,
} from '../types';
import { collectDescendantFolderIds } from '../lib/storage';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

function ModalShell({
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-md',
}: ModalShellProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidthClass} bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-[#131C2B]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/* ------------------ Create / Rename Folder Modal ------------------ */
interface FolderNameModalProps {
  mode: 'create' | 'rename';
  initialName?: string;
  parentFolderName?: string;
  onSubmit: (name: string) => Promise<void> | void;
  onClose: () => void;
}

export function FolderNameModal({
  mode,
  initialName = '',
  parentFolderName,
  onSubmit,
  onClose,
}: FolderNameModalProps) {
  const [name, setName] = useState(initialName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a folder name.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save folder.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title={mode === 'create' ? 'Create New Folder' : 'Rename Folder'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'create' && (
          <p className="text-xs text-slate-500">
            Location:{' '}
            <span className="font-medium text-slate-800">
              {parentFolderName ? parentFolderName : 'Top level (Root)'}
            </span>
          </p>
        )}

        <div>
          <label
            htmlFor="folder-name-input"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Folder name
          </label>
          <input
            id="folder-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.FOLDER_NAME_MAX}
            autoFocus
            placeholder="e.g., Shakespearean Tragedies, Tenses"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#1A2538]"
          />
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] disabled:opacity-60 transition-colors"
          >
            {submitting ? 'Saving...' : mode === 'create' ? 'Create Folder' : 'Save Name'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ------------------ Create New Document / .docx Modal ------------------ */
interface CreateDocumentModalProps {
  folders: Folder[];
  initialFolderId: string;
  initialFileType?: DocFileType;
  onSubmit: (data: {
    title: string;
    folderId: string;
    fileType: DocFileType;
    template: NoteTemplate;
  }) => Promise<void> | void;
  onClose: () => void;
}

export function CreateDocumentModal({
  folders,
  initialFolderId,
  onSubmit,
  onClose,
}: CreateDocumentModalProps) {
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState(initialFolderId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const folderOptions = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const getPath = (f: Folder): string => {
      const parts: string[] = [f.name];
      let cur = f.parentId ? byId.get(f.parentId) : undefined;
      let guard = 0;
      while (cur && guard < 12) {
        parts.unshift(cur.name);
        cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        guard++;
      }
      return parts.join(' / ');
    };
    return folders
      .map((f) => ({ id: f.id, label: getPath(f) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [folders]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Please enter a document title.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit({
        title: trimmed,
        folderId,
        fileType: 'docx',
        template: NOTE_TEMPLATES[0],
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create document.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="New Word Document (.docx)" onClose={onClose} maxWidthClass="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#EBF2FA] border border-[#1D5FA7]/20 text-[#131C2B]">
          <FileText className="w-4.5 h-4.5 shrink-0 text-[#1D5FA7]" />
          <p className="text-xs text-slate-700">
            Creates an editable <span className="font-mono font-medium text-[#1D5FA7]">.docx</span> file saved directly in your selected folder.
          </p>
        </div>

        {/* Title */}
        <div>
          <label
            htmlFor="doc-title-input"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            File name
          </label>
          <input
            id="doc-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={LIMITS.DOC_TITLE_MAX}
            autoFocus
            placeholder="e.g., Active and Passive Voice Notes"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#1A2538]"
          />
        </div>

        {/* Folder destination */}
        <div>
          <label
            htmlFor="doc-folder-select"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Save inside folder
          </label>
          <select
            id="doc-folder-select"
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1A2538]"
          >
            <option value="">Root (No folder)</option>
            {folderOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] disabled:opacity-60 transition-colors"
          >
            {submitting ? 'Creating...' : 'Create .docx'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ------------------ Move Folder / Document Modal ------------------ */
interface MoveItemModalProps {
  itemType: 'folder' | 'document';
  itemName: string;
  itemId: string;
  currentParentId: string;
  folders: Folder[];
  onMove: (targetFolderId: string) => Promise<void> | void;
  onClose: () => void;
}

export function MoveItemModal({
  itemType,
  itemName,
  itemId,
  currentParentId,
  folders,
  onMove,
  onClose,
}: MoveItemModalProps) {
  const [selectedId, setSelectedId] = useState(currentParentId);
  const [submitting, setSubmitting] = useState(false);

  const blockedIds = useMemo(() => {
    if (itemType === 'document') return new Set<string>();
    return new Set([itemId, ...collectDescendantFolderIds(itemId, folders)]);
  }, [itemType, itemId, folders]);

  const ordered = useMemo(() => {
    const out: { folder: Folder; depth: number }[] = [];
    const byParent = new Map<string, Folder[]>();
    for (const f of folders) {
      const key = f.parentId || '';
      const arr = byParent.get(key) || [];
      arr.push(f);
      byParent.set(key, arr);
    }
    const walk = (parentId: string, depth: number) => {
      const list = (byParent.get(parentId) || []).sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
      );
      for (const f of list) {
        if (!blockedIds.has(f.id)) {
          out.push({ folder: f, depth });
          walk(f.id, depth + 1);
        }
      }
    };
    walk('', 0);
    return out;
  }, [folders, blockedIds]);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onMove(selectedId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title={`Move “${itemName}”`} onClose={onClose}>
      <p className="text-xs text-slate-500 mb-3">
        Choose the destination folder:
      </p>

      <div className="max-h-64 overflow-y-auto thin-scroll border border-slate-200 rounded-xl divide-y divide-slate-100">
        <button
          type="button"
          onClick={() => setSelectedId('')}
          className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-left transition-colors ${
            selectedId === '' ? 'bg-[#EEF2F7] font-semibold text-[#131C2B]' : 'hover:bg-slate-50 text-slate-700'
          }`}
        >
          <FolderIcon className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Root (Top level)</span>
        </button>

        {ordered.map(({ folder, depth }) => (
          <button
            key={folder.id}
            type="button"
            onClick={() => setSelectedId(folder.id)}
            style={{ paddingLeft: `${depth * 18 + 12}px` }}
            className={`w-full flex items-center gap-2 pr-3 py-2.5 text-sm text-left transition-colors ${
              selectedId === folder.id
                ? 'bg-[#EEF2F7] font-semibold text-[#131C2B]'
                : 'hover:bg-slate-50 text-slate-700'
            }`}
          >
            <FolderIcon className="w-4 h-4 text-[#D49A2A] shrink-0" />
            <span className="truncate">{folder.name}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-end gap-2 mt-5">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={submitting || selectedId === currentParentId}
          onClick={handleConfirm}
          className="px-4 py-2 rounded-lg bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] disabled:opacity-50 transition-colors"
        >
          {submitting ? 'Moving...' : 'Move Here'}
        </button>
      </div>
    </ModalShell>
  );
}

/* ------------------ Confirm Delete Modal ------------------ */
interface ConfirmDeleteModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export function ConfirmDeleteModal({
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose,
}: ConfirmDeleteModalProps) {
  const [deleting, setDeleting] = useState(false);

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ModalShell title={title} onClose={onClose} maxWidthClass="max-w-sm">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-red-50 flex items-center justify-center shrink-0">
          <Trash2 className="w-4.5 h-4.5 text-red-600" />
        </div>
        <p className="text-sm text-slate-600 leading-relaxed pt-1">{description}</p>
      </div>
      <div className="flex items-center justify-end gap-2 mt-6">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={deleting}
          onClick={handleConfirm}
          className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-60 transition-colors"
        >
          {deleting ? 'Deleting...' : confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
