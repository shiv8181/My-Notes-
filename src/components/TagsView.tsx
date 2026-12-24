import { useMemo, useState } from 'react';
import { FileText, StickyNote, Tag } from 'lucide-react';
import type { NoteDocument } from '../types';
import { formatRelativeDate } from '../lib/sanitize';
import { useLongPress } from '../lib/useLongPress';
import type { ContextTarget } from './ItemActionSheet';

interface TagsViewProps {
  documents: NoteDocument[];
  onOpenDocument: (doc: NoteDocument) => void;
  onOpenItemOptions: (target: ContextTarget) => void;
  getFolderPath: (folderId: string) => string;
}

function TaggedDocRow({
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
        {docItem.fileType === 'docx' ? (
          <FileText className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
        ) : (
          <StickyNote className="w-4.5 h-4.5 text-slate-400 mt-0.5 shrink-0" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#131C2B] truncate">
            {docItem.title}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {folderPath}
            {docItem.tags.length > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                {docItem.tags.join(', ')}
              </>
            )}
          </p>
        </div>
      </div>
      <span className="text-xs text-slate-400 shrink-0 tabular-nums">
        {formatRelativeDate(docItem.updatedAt)}
      </span>
    </button>
  );
}

export function TagsView({
  documents,
  onOpenDocument,
  onOpenItemOptions,
  getFolderPath,
}: TagsViewProps) {
  const [selectedTag, setSelectedTag] = useState<string>('ALL');

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of documents) {
      for (const t of d.tags || []) {
        map.set(t, (map.get(t) || 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [documents]);

  const filteredDocs = useMemo(() => {
    if (selectedTag === 'ALL') return documents;
    return documents.filter((d) => (d.tags || []).includes(selectedTag));
  }, [documents, selectedTag]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-12 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#131C2B]">Tags</h1>
        <p className="text-sm text-slate-500 mt-1">
          Filter notes and Word documents across all subjects and subfolders.
        </p>
      </div>

      {tagCounts.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center">
          <Tag className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-[#131C2B]">No tags yet</h2>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
            Open any note or .docx file and click the tag icon in the top bar to organize topics like Poetry, Rules, Shakespeare, or Exam Prep.
          </p>
        </div>
      ) : (
        <>
          {/* Interactive filter controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTag('ALL')}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
                selectedTag === 'ALL'
                  ? 'bg-[#1A2538] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              All ({documents.length})
            </button>
            {tagCounts.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag)}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors tabular-nums ${
                  selectedTag === tag
                    ? 'bg-[#1A2538] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {tag} · {count}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {filteredDocs.map((docItem) => (
              <TaggedDocRow
                key={docItem.id}
                docItem={docItem}
                folderPath={getFolderPath(docItem.folderId)}
                onOpen={() => onOpenDocument(docItem)}
                onLongPress={() => onOpenItemOptions({ itemType: 'document', item: docItem })}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
