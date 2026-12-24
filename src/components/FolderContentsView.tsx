import {
  ChevronRight,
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

interface FolderContentsViewProps {
  folder: Folder | null;
  breadcrumbs: Folder[];
  subfolders: Folder[];
  documents: NoteDocument[];
  allFolders: Folder[];
  allDocuments: NoteDocument[];
  onSelectFolder: (folderId: string) => void;
  onOpenDocument: (doc: NoteDocument) => void;
  onOpenItemOptions: (target: ContextTarget) => void;
  onCreateSubfolder: (parentId: string) => void;
  onCreateDocument: (folderId: string, fileType?: DocFileType) => void;
  onImportDocx: (folderId: string) => void;
}

function SubfolderCard({
  folder,
  childSubCount,
  childDocCount,
  onSelect,
  onOpenOptions,
}: {
  folder: Folder;
  childSubCount: number;
  childDocCount: number;
  onSelect: () => void;
  onOpenOptions: () => void;
}) {
  return (
    <div className="flex items-center gap-1 p-2 pl-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-colors">
      <button
        type="button"
        onClick={onSelect}
        className="flex items-center gap-3 min-w-0 flex-1 py-1.5 text-left"
      >
        <FolderIcon className="w-5 h-5 text-[#D49A2A] shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-semibold text-[#131C2B] truncate">
              {folder.name}
            </p>
            {folder.isPinned && (
              <Pin className="w-3 h-3 text-[#C28A20] shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {childSubCount} folders · {childDocCount} docs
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

function DocumentRow({
  docItem,
  onOpen,
  onOpenOptions,
}: {
  docItem: NoteDocument;
  onOpen: () => void;
  onOpenOptions: () => void;
}) {
  return (
    <div className="flex items-center gap-2 pr-2.5 sm:pr-3.5 hover:bg-slate-50 transition-colors">
      <button
        type="button"
        onClick={onOpen}
        className="flex items-start gap-3 min-w-0 flex-1 pl-4 sm:pl-5 py-3.5 text-left"
      >
        {docItem.fileType === 'docx' ? (
          <FileText className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
        ) : (
          <StickyNote className="w-4.5 h-4.5 text-slate-400 mt-0.5 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-[#131C2B] truncate">
              {docItem.title}
            </p>
            {docItem.isPinned && (
              <Pin className="w-3 h-3 text-[#C28A20] shrink-0" />
            )}
          </div>
          {docItem.excerpt && (
            <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
              {docItem.excerpt}
            </p>
          )}
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {docItem.fileType === 'docx' ? 'Word (.docx)' : 'Note'}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {docItem.wordCount} words
            <span className="mx-1.5" aria-hidden="true">·</span>
            {formatRelativeDate(docItem.updatedAt)}
          </p>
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

export function FolderContentsView({
  folder,
  breadcrumbs,
  subfolders,
  documents,
  allFolders,
  allDocuments,
  onSelectFolder,
  onOpenDocument,
  onOpenItemOptions,
  onCreateSubfolder,
  onCreateDocument,
  onImportDocx,
}: FolderContentsViewProps) {
  const currentId = folder?.id || '';
  const sortedDocs = [...documents].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return toMillis(b.updatedAt) - toMillis(a.updatedAt);
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1 text-xs text-slate-500">
        <button
          type="button"
          onClick={() => onSelectFolder('')}
          className="hover:text-[#131C2B] transition-colors"
        >
          All Folders
        </button>
        {breadcrumbs.map((crumb) => (
          <span key={crumb.id} className="inline-flex items-center gap-1">
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <button
              type="button"
              onClick={() => onSelectFolder(crumb.id)}
              className={`hover:text-[#131C2B] transition-colors ${
                crumb.id === folder?.id ? 'font-semibold text-[#131C2B]' : ''
              }`}
            >
              {crumb.name}
            </button>
          </span>
        ))}
      </nav>

      {/* Folder title & actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#FBF3DF] flex items-center justify-center shrink-0">
            <FolderIcon className="w-5.5 h-5.5 text-[#C28A20]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-[#131C2B] truncate">
              {folder ? folder.name : 'All Subjects & Folders'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {subfolders.length} subfolder{subfolders.length === 1 ? '' : 's'} ·{' '}
              {sortedDocs.length} document{sortedDocs.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onCreateSubfolder(currentId)}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 px-2 sm:px-3 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap min-w-0"
          >
            <FolderPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#C28A20] shrink-0" />
            <span className="truncate">Subfolder</span>
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument(currentId, 'docx')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 px-2 sm:px-3 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap min-w-0"
          >
            <FilePlus2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1D5FA7] shrink-0" />
            <span className="truncate">New .docx</span>
          </button>
          <button
            type="button"
            onClick={() => onImportDocx(currentId)}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 px-2 sm:px-3 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap min-w-0"
          >
            <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1D5FA7] shrink-0" />
            <span className="truncate">Import .docx</span>
          </button>
        </div>
      </div>

      {/* Subfolders grid */}
      {subfolders.length > 0 && (
        <section>
          <h2 className="text-xs font-semibold text-slate-500 mb-3">Subfolders</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subfolders.map((sub) => {
              const childSubCount = allFolders.filter((f) => f.parentId === sub.id).length;
              const childDocCount = allDocuments.filter((d) => d.folderId === sub.id).length;
              return (
                <SubfolderCard
                  key={sub.id}
                  folder={sub}
                  childSubCount={childSubCount}
                  childDocCount={childDocCount}
                  onSelect={() => onSelectFolder(sub.id)}
                  onOpenOptions={() => onOpenItemOptions({ itemType: 'folder', item: sub })}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Documents inside this folder */}
      {sortedDocs.length > 0 && (
        <section>
          <h2 className="text-xs font-semibold text-slate-500 mb-3">Documents</h2>
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {sortedDocs.map((docItem) => (
              <DocumentRow
                key={docItem.id}
                docItem={docItem}
                onOpen={() => onOpenDocument(docItem)}
                onOpenOptions={() => onOpenItemOptions({ itemType: 'document', item: docItem })}
              />
            ))}
          </div>
        </section>
      )}

      {/* Empty folder state */}
      {subfolders.length === 0 && sortedDocs.length === 0 && (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 sm:p-10 text-center">
          <FolderIcon className="w-9 h-9 text-[#D49A2A]/70 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-[#131C2B]">
            This folder is empty
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
            Create a nested subfolder, start a new note or Word (.docx) document, or import an existing .docx file from your device.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onCreateSubfolder(currentId)}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Add Subfolder
            </button>
            <button
              type="button"
              onClick={() => onCreateDocument(currentId, 'docx')}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Create .docx
            </button>
            <button
              type="button"
              onClick={() => onImportDocx(currentId)}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Import .docx
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
