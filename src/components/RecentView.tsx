import { Clock, FileText } from 'lucide-react';
import type { NoteDocument } from '../types';
import { formatRelativeDate, toMillis } from '../lib/sanitize';
import { useLongPress } from '../lib/useLongPress';
import type { ContextTarget } from './ItemActionSheet';

interface RecentViewProps {
  documents: NoteDocument[];
  onOpenDocument: (doc: NoteDocument) => void;
  onOpenItemOptions: (target: ContextTarget) => void;
  getFolderPath: (folderId: string) => string;
}

function RecentItemRow({
  docItem,
  folderPath,
  onOpen,
  onLongPress,
}: {
  docItem: NoteDocument;
  folderPath: string;
  onOpen: () => void;
  onLongPress: () => void;
}) {
  const pressHandlers = useLongPress({ onLongPress });
  return (
    <button
      type="button"
      onClick={onOpen}
      {...pressHandlers}
      className="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 hover:bg-slate-50 transition-colors text-left select-none"
    >
      <div className="flex items-start gap-3 min-w-0">
        <FileText className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#131C2B] truncate">
            {docItem.title}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {folderPath}
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="tabular-nums">{docItem.wordCount} words</span>
          </p>
        </div>
      </div>
      <div className="text-right shrink-0">
        <p className="text-xs text-slate-500 tabular-nums">
          {formatRelativeDate(docItem.updatedAt)}
        </p>
        <p className="text-[11px] font-mono text-[#1D5FA7] mt-0.5">.docx</p>
      </div>
    </button>
  );
}

export function RecentView({
  documents,
  onOpenDocument,
  onOpenItemOptions,
  getFolderPath,
}: RecentViewProps) {
  const sorted = [...documents].sort(
    (a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt),
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-12 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#131C2B]">Recent</h1>
        <p className="text-sm text-slate-500 mt-1">
          Pick up where you left off across your .docx documents.
        </p>
      </div>

      {sorted.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center">
          <Clock className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-[#131C2B]">No recent documents</h2>
          <p className="text-sm text-slate-500 mt-1">
            .docx files you create or import will show up here sorted by last edit.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          {sorted.map((docItem) => (
            <RecentItemRow
              key={docItem.id}
              docItem={docItem}
              folderPath={getFolderPath(docItem.folderId)}
              onOpen={() => onOpenDocument(docItem)}
              onLongPress={() => onOpenItemOptions({ itemType: 'document', item: docItem })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
