import {
  BookOpen,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Loader2,
  Pin,
  StickyNote,
  Upload,
} from 'lucide-react';
import type { DocFileType, Folder, NoteDocument } from '../types';
import { formatRelativeDate, toMillis } from '../lib/sanitize';

interface HomeViewProps {
  folders: Folder[];
  documents: NoteDocument[];
  onOpenFolder: (folderId: string) => void;
  onOpenDocument: (doc: NoteDocument) => void;
  onNewFolder: (parentId: string) => void;
  onNewDocument: (folderId: string, fileType?: DocFileType) => void;
  onImportDocx: (folderId: string) => void;
  onLoadStarter: () => Promise<void>;
  seeding: boolean;
  getFolderPath: (folderId: string) => string;
}

export function HomeView({
  folders,
  documents,
  onOpenFolder,
  onOpenDocument,
  onNewFolder,
  onNewDocument,
  onImportDocx,
  onLoadStarter,
  seeding,
  getFolderPath,
}: HomeViewProps) {
  const isEmpty = folders.length === 0 && documents.length === 0;
  const pinnedFolders = folders.filter((f) => f.isPinned).slice(0, 6);
  const pinnedDocs = documents.filter((d) => d.isPinned).slice(0, 4);
  const recentDocs = [...documents]
    .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
    .slice(0, 6);

  const totalDocx = documents.filter((d) => d.fileType === 'docx').length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-12 space-y-8">
      {/* Header & concise library metrics */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#131C2B]">
            Your Study Library
          </h1>
          <div className="mt-1.5 flex items-center gap-2 text-xs sm:text-sm text-slate-500 tabular-nums">
            <span>{folders.length} folders</span>
            <span aria-hidden="true">·</span>
            <span>{documents.length} documents</span>
            <span aria-hidden="true">·</span>
            <span>{totalDocx} .docx files</span>
          </div>
        </div>

        {/* Quick actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNewFolder('')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-[#C28A20]" />
            <span>New Folder</span>
          </button>
          <button
            type="button"
            onClick={() => onNewDocument('', 'docx')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#1D5FA7]/25 bg-[#EBF2FA] text-sm font-medium text-[#1D5FA7] hover:bg-[#DCE8F6] transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New .docx</span>
          </button>
          <button
            type="button"
            onClick={() => onImportDocx('')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Import .docx</span>
          </button>
        </div>
      </div>

      {/* Empty state starter setup matching the screenshot structure */}
      {isEmpty && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="max-w-xl">
            <div className="w-11 h-11 rounded-xl bg-[#FBF3DF] flex items-center justify-center mb-4">
              <BookOpen className="w-5 h-5 text-[#B8801A]" />
            </div>
            <h2 className="text-xl font-semibold text-[#131C2B]">
              Set up your Literature &amp; Grammar folders
            </h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Start instantly with the organized subject tree below, including two sample{' '}
              <span className="font-mono text-[13px] text-[#1D5FA7]">.docx</span> study notes
              you can edit, resize fonts on, and export.
            </p>

            <div className="mt-5 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-sm text-slate-700 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-[#131C2B]">
                <FolderIcon className="w-4 h-4 text-[#D49A2A]" />
                <span>Subjects</span>
              </div>
              <div className="pl-5 flex items-center gap-2 font-semibold text-[#131C2B]">
                <FolderIcon className="w-4 h-4 text-[#D49A2A]" />
                <span>English Literature</span>
                <span className="text-xs font-normal text-slate-500 truncate">
                  — Literary Terms, History of Literature, Poets &amp; Works
                </span>
              </div>
              <div className="pl-5 flex items-center gap-2 font-semibold text-[#131C2B]">
                <FolderIcon className="w-4 h-4 text-[#D49A2A]" />
                <span>English Grammar</span>
                <span className="text-xs font-normal text-slate-500 truncate">
                  — Parts of Speech, Subject-Verb Agreement, Voice, Narration
                </span>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onLoadStarter}
                disabled={seeding}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] disabled:opacity-60 transition-colors"
              >
                {seeding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Setting up folders…
                  </>
                ) : (
                  <span>Load Starter Folders &amp; Sample .docx</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onNewFolder('')}
                className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Start from Scratch
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Pinned Sections */}
      {pinnedFolders.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Pin className="w-4 h-4 text-[#C28A20]" />
            <h2 className="text-sm font-semibold text-[#131C2B]">Pinned Sections</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pinnedFolders.map((folder) => {
              const subCount = folders.filter((f) => f.parentId === folder.id).length;
              const docCount = documents.filter((d) => d.folderId === folder.id).length;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => onOpenFolder(folder.id)}
                  className="flex items-center gap-3 p-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:shadow-xs transition-all text-left"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#FBF3DF] flex items-center justify-center shrink-0">
                    <FolderIcon className="w-5 h-5 text-[#C28A20]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#131C2B] truncate">
                      {folder.name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {subCount} subfolders · {docCount} docs
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Pinned Documents */}
      {pinnedDocs.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-[#131C2B] mb-3">Pinned Documents</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pinnedDocs.map((docItem) => (
              <button
                key={docItem.id}
                type="button"
                onClick={() => onOpenDocument(docItem)}
                className="p-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-colors text-left"
              >
                <div className="flex items-center gap-2">
                  {docItem.fileType === 'docx' ? (
                    <FileText className="w-4 h-4 text-[#1D5FA7] shrink-0" />
                  ) : (
                    <StickyNote className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <p className="text-sm font-semibold text-[#131C2B] truncate">
                    {docItem.title}
                  </p>
                </div>
                {docItem.excerpt && (
                  <p className="text-xs text-slate-500 mt-1.5 line-clamp-2 leading-relaxed">
                    {docItem.excerpt}
                  </p>
                )}
                <p className="text-[11px] text-slate-400 mt-2.5 tabular-nums">
                  {getFolderPath(docItem.folderId)} · {docItem.wordCount} words
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recent Notes */}
      {recentDocs.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-[#131C2B] mb-3">Recently Updated</h2>
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {recentDocs.map((docItem) => (
              <button
                key={docItem.id}
                type="button"
                onClick={() => onOpenDocument(docItem)}
                className="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 hover:bg-slate-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {docItem.fileType === 'docx' ? (
                    <FileText className="w-4.5 h-4.5 text-[#1D5FA7] shrink-0" />
                  ) : (
                    <StickyNote className="w-4.5 h-4.5 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#131C2B] truncate">
                      {docItem.title}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {getFolderPath(docItem.folderId)}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="tabular-nums">{docItem.wordCount} words</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-400 shrink-0 tabular-nums">
                  {docItem.fileType === 'docx' && (
                    <span className="hidden sm:inline font-mono text-[11px] text-[#1D5FA7]">
                      .docx
                    </span>
                  )}
                  <span>{formatRelativeDate(docItem.updatedAt)}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
