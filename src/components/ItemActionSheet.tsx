import { useEffect } from 'react';
import {
  Copy,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  FolderOpen,
  Pencil,
  Pin,
  Trash2,
  X,
} from 'lucide-react';
import type { Folder, NoteDocument } from '../types';

export type ContextTarget =
  | { itemType: 'folder'; item: Folder }
  | { itemType: 'document'; item: NoteDocument };

interface ItemActionSheetProps {
  target: ContextTarget;
  onOpen: () => void;
  onRename: () => void;
  onCopy: () => void;
  onMove: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function ItemActionSheet({
  target,
  onOpen,
  onRename,
  onCopy,
  onMove,
  onTogglePin,
  onDelete,
  onClose,
}: ItemActionSheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isFolder = target.itemType === 'folder';
  const name = isFolder ? target.item.name : target.item.title;
  const isPinned = Boolean(target.item.isPinned);

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 no-print"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Options for ${name}`}
        className="w-full sm:max-w-xs bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden pb-safe"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            {isFolder ? (
              <FolderIcon className="w-5 h-5 text-[#D49A2A] shrink-0" />
            ) : (
              <FileText className="w-5 h-5 text-[#1D5FA7] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#131C2B] truncate">{name}</p>
              <p className="text-[11px] text-slate-400">
                {isFolder ? 'Folder' : 'Word Document (.docx)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close options"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Actions */}
        <div className="p-2 space-y-0.5">
          <ActionRow icon={FolderOpen} label="Open" onClick={() => run(onOpen)} />
          <ActionRow icon={Pencil} label="Rename" onClick={() => run(onRename)} />
          <ActionRow icon={Copy} label="Copy" onClick={() => run(onCopy)} />
          <ActionRow icon={FolderInput} label="Move" onClick={() => run(onMove)} />
          <ActionRow
            icon={Pin}
            label={isPinned ? 'Unpin' : 'Pin'}
            onClick={() => run(onTogglePin)}
          />
          <div className="my-1.5 border-t border-slate-100" />
          <ActionRow icon={Trash2} label="Delete" danger onClick={() => run(onDelete)} />
        </div>
      </div>
    </div>
  );
}

function ActionRow({
  icon: Icon,
  label,
  danger = false,
  onClick,
}: {
  icon: typeof Pencil;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left ${
        danger
          ? 'text-red-600 hover:bg-red-50'
          : 'text-[#131C2B] hover:bg-slate-100'
      }`}
    >
      <Icon className={`w-4 h-4 shrink-0 ${danger ? 'text-red-600' : 'text-slate-500'}`} />
      <span>{label}</span>
    </button>
  );
}
