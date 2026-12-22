import { useState } from 'react';
import { Clock, FileText, StickyNote } from 'lucide-react';
import type { NoteDocument } from '../types';
import { formatRelativeDate, toMillis } from '../lib/sanitize';

interface RecentViewProps {
  documents: NoteDocument[];
  onOpenDocument: (doc: NoteDocument) => void;
  getFolderPath: (folderId: string) => string;
}

export function RecentView({
  documents,
  onOpenDocument,
  getFolderPath,
}: RecentViewProps) {
  const [filterType, setFilterType] = useState<'all' | 'note' | 'docx'>('all');

  const sorted = [...documents]
    .filter((d) => (filterType === 'all' ? true : d.fileType === filterType))
    .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#131C2B]">Recent</h1>
          <p className="text-sm text-slate-500 mt-1">
            Pick up where you left off across all notes and Word files.
          </p>
        </div>

        {/* Segmented filter */}
        <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg self-start">
          {(['all', 'note', 'docx'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterType(mode)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                filterType === mode
                  ? 'bg-white text-[#131C2B] shadow-xs'
                  : 'text-slate-600 hover:text-[#131C2B]'
              }`}
            >
              {mode === 'all' ? 'All Files' : mode === 'note' ? 'Notes' : '.docx Files'}
            </button>
          ))}
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center">
          <Clock className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-[#131C2B]">No recent documents</h2>
          <p className="text-sm text-slate-500 mt-1">
            Documents you create or import will show up here sorted by last edit.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          {sorted.map((docItem) => (
            <button
              key={docItem.id}
              type="button"
              onClick={() => onOpenDocument(docItem)}
              className="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 hover:bg-slate-50 transition-colors text-left"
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
                    {getFolderPath(docItem.folderId)}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="tabular-nums">{docItem.wordCount} words</span>
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-slate-500 tabular-nums">
                  {formatRelativeDate(docItem.updatedAt)}
                </p>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                  {docItem.fileType === 'docx' ? '.docx' : 'note'}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
