import { Clock, FileText, MoreVertical } from 'lucide-react';
import type { NoteDocument } from '../types';
import { formatRelativeDate, toMillis } from '../lib/sanitize';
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
  onOpenOptions,
}: {
  docItem: NoteDocument;
  folderPath: string;
  onOpen: () => void;
  onOpenOptions: () => void;
}) {
  return (
    <div className="flex items-center gap-1 pr-2.5 sm:pr-3.5 hover:bg-slate-50 transition-colors">
      <button
        type="button"
        onClick={onOpen}
        className="flex-1 min-w-0 flex items-center justify-between gap-3 pl-4 sm:pl-5 py-3.5 text-left"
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
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenOptions();
        }}
        aria-label={`More options for ${docItem.title}`}
        title="More options"
        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#131C2B] hover:bg-slate-100 active:bg-slate-200 shrink-0 transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>
    </div>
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
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 space-y-6">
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
              onOpenOptions={() => onOpenItemOptions({ itemType: 'document', item: docItem })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
