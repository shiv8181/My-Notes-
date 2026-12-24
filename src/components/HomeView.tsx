import {
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  MoreVertical,
  Pin,
  StickyNote,
  Upload,
} from 'lucide-react';
import type { DocFileType, Folder, NoteDocument } from '../types';
import { formatRelativeDate, toMillis } from '../lib/sanitize';
import type { ContextTarget } from './ItemActionSheet';

interface HomeViewProps {
  folders: Folder[];
  documents: NoteDocument[];
  onOpenFolder: (folderId: string) => void;
  onOpenDocument: (doc: NoteDocument) => void;
  onOpenItemOptions: (target: ContextTarget) => void;
  onNewFolder: (parentId: string) => void;
  onNewDocument: (folderId: string, fileType?: DocFileType) => void;
  onImportDocx: (folderId: string) => void;
  getFolderPath: (folderId: string) => string;
}

function PinnedFolderCard({
  folder,
  subCount,
  docCount,
  onOpen,
  onOpenOptions,
}: {
  folder: Folder;
  subCount: number;
  docCount: number;
  onOpen: () => void;
  onOpenOptions: () => void;
}) {
  return (
    <div className="flex items-center gap-1 p-2 pl-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:shadow-xs transition-all">
      <button
        type="button"
        onClick={onOpen}
        className="flex items-center gap-3 min-w-0 flex-1 py-2 text-left"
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
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenOptions();
        }}
        aria-label={`More options for ${folder.name}`}
        title="More options"
        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#131C2B] hover:bg-slate-100 active:bg-slate-200 shrink-0 transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>
    </div>
  );
}

function PinnedDocCard({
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
    <div className="flex items-start gap-1 p-3 pl-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-colors">
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 py-1 text-left"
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
          {folderPath} · {docItem.wordCount} words
        </p>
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

function RecentDocRow({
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
              {folderPath}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="tabular-nums">{docItem.wordCount} words</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 text-xs text-slate-400 shrink-0 tabular-nums">
          {docItem.fileType === 'docx' && (
            <span className="font-mono text-[11px] text-[#1D5FA7]">
              .docx
            </span>
          )}
          <span>{formatRelativeDate(docItem.updatedAt)}</span>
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

export function HomeView({
  folders,
  documents,
  onOpenFolder,
  onOpenDocument,
  onOpenItemOptions,
  onNewFolder,
  onNewDocument,
  onImportDocx,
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
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 space-y-8">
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
        <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNewFolder('')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 px-2 sm:px-3.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap min-w-0"
          >
            <FolderPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#C28A20] shrink-0" />
            <span className="truncate">New Folder</span>
          </button>
          <button
            type="button"
            onClick={() => onNewDocument('', 'docx')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 px-2 sm:px-3.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap min-w-0"
          >
            <FilePlus2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1D5FA7] shrink-0" />
            <span className="truncate">New .docx</span>
          </button>
          <button
            type="button"
            onClick={() => onImportDocx('')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 px-2 sm:px-3.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap min-w-0"
          >
            <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1D5FA7] shrink-0" />
            <span className="truncate">Import .docx</span>
          </button>
        </div>
      </div>

      {/* Fresh empty state — prompt user to create their first file or folder */}
      {isEmpty && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="max-w-lg">
            <div className="w-11 h-11 rounded-xl bg-[#FBF3DF] flex items-center justify-center mb-4">
              <FilePlus2 className="w-5 h-5 text-[#B8801A]" />
            </div>
            <h2 className="text-xl font-semibold text-[#131C2B]">
              Create your first note
            </h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Your workspace is empty and ready to use. Create a new{' '}
              <span className="font-mono text-[13px] text-[#1D5FA7]">.docx</span> document,
              add a folder to organize your notes, or import an existing Word file.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNewDocument('', 'docx')}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] transition-colors"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Create New .docx</span>
              </button>
              <button
                type="button"
                onClick={() => onNewFolder('')}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <FolderPlus className="w-4 h-4 text-[#C28A20]" />
                <span>New Folder</span>
              </button>
              <button
                type="button"
                onClick={() => onImportDocx('')}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Upload className="w-4 h-4 text-[#1D5FA7]" />
                <span>Import .docx</span>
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
                <PinnedFolderCard
                  key={folder.id}
                  folder={folder}
                  subCount={subCount}
                  docCount={docCount}
                  onOpen={() => onOpenFolder(folder.id)}
                  onOpenOptions={() => onOpenItemOptions({ itemType: 'folder', item: folder })}
                />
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
              <PinnedDocCard
                key={docItem.id}
                docItem={docItem}
                folderPath={getFolderPath(docItem.folderId)}
                onOpen={() => onOpenDocument(docItem)}
                onOpenOptions={() => onOpenItemOptions({ itemType: 'document', item: docItem })}
              />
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
              <RecentDocRow
                key={docItem.id}
                docItem={docItem}
                folderPath={getFolderPath(docItem.folderId)}
                onOpen={() => onOpenDocument(docItem)}
                onOpenOptions={() => onOpenItemOptions({ itemType: 'document', item: docItem })}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
