import {
  ChevronRight,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  Pencil,
  Pin,
  StickyNote,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DocFileType, Folder, NoteDocument } from '../types';
import { formatRelativeDate, toMillis } from '../lib/sanitize';

interface FolderContentsViewProps {
  folder: Folder | null;
  breadcrumbs: Folder[];
  subfolders: Folder[];
  documents: NoteDocument[];
  allFolders: Folder[];
  allDocuments: NoteDocument[];
  onSelectFolder: (folderId: string) => void;
  onOpenDocument: (doc: NoteDocument) => void;
  onCreateSubfolder: (parentId: string) => void;
  onCreateDocument: (folderId: string, fileType?: DocFileType) => void;
  onImportDocx: (folderId: string) => void;
  onRenameFolder: (folder: Folder) => void;
  onMoveFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onTogglePinFolder: (folder: Folder) => void;
  onMoveDocument: (doc: NoteDocument) => void;
  onDeleteDocument: (doc: NoteDocument) => void;
  onTogglePinDocument: (doc: NoteDocument) => void;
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
  onCreateSubfolder,
  onCreateDocument,
  onImportDocx,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  onTogglePinFolder,
  onMoveDocument,
  onDeleteDocument,
  onTogglePinDocument,
}: FolderContentsViewProps) {
  const currentId = folder?.id || '';
  const sortedDocs = [...documents].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return toMillis(b.updatedAt) - toMillis(a.updatedAt);
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-12 space-y-6">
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCreateSubfolder(currentId)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-[#C28A20]" />
            <span>Subfolder</span>
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument(currentId, 'note')}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <StickyNote className="w-4 h-4 text-slate-600" />
            <span>New Note</span>
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument(currentId, 'docx')}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#1D5FA7]/25 bg-[#EBF2FA] text-xs sm:text-sm font-medium text-[#1D5FA7] hover:bg-[#DCE8F6] transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New .docx</span>
          </button>
          <button
            type="button"
            onClick={() => onImportDocx(currentId)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#1A2538] text-white text-xs sm:text-sm font-medium hover:bg-[#23324A] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Import .docx</span>
          </button>
        </div>
      </div>

      {/* Folder-specific management actions */}
      {folder && (
        <div className="flex items-center gap-4 text-xs text-slate-500 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => onRenameFolder(folder)}
            className="inline-flex items-center gap-1 hover:text-[#131C2B] transition-colors"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            onClick={() => onMoveFolder(folder)}
            className="inline-flex items-center gap-1 hover:text-[#131C2B] transition-colors"
          >
            <FolderInput className="w-3.5 h-3.5" />
            <span>Move</span>
          </button>
          <button
            type="button"
            onClick={() => onTogglePinFolder(folder)}
            className="inline-flex items-center gap-1 hover:text-[#131C2B] transition-colors"
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{folder.isPinned ? 'Unpin' : 'Pin'}</span>
          </button>
          <button
            type="button"
            onClick={() => onDeleteFolder(folder)}
            className="inline-flex items-center gap-1 hover:text-red-600 transition-colors ml-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Folder</span>
          </button>
        </div>
      )}

      {/* Subfolders grid */}
      {subfolders.length > 0 && (
        <section>
          <h2 className="text-xs font-semibold text-slate-500 mb-3">Subfolders</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subfolders.map((sub) => {
              const childSubCount = allFolders.filter((f) => f.parentId === sub.id).length;
              const childDocCount = allDocuments.filter((d) => d.folderId === sub.id).length;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => onSelectFolder(sub.id)}
                  className="group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-colors text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FolderIcon className="w-5 h-5 text-[#D49A2A] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#131C2B] truncate">
                        {sub.name}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        {childSubCount} folders · {childDocCount} docs
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600 shrink-0 transition-colors" />
                </button>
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
              <div
                key={docItem.id}
                className="group flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenDocument(docItem)}
                  className="flex items-start gap-3 min-w-0 flex-1 text-left"
                >
                  {docItem.fileType === 'docx' ? (
                    <FileText className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
                  ) : (
                    <StickyNote className="w-4.5 h-4.5 text-slate-400 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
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

                <div className="flex items-center gap-1 shrink-0 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => onTogglePinDocument(docItem)}
                    title={docItem.isPinned ? 'Unpin' : 'Pin'}
                    aria-label={docItem.isPinned ? 'Unpin' : 'Pin'}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70"
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveDocument(docItem)}
                    title="Move"
                    aria-label="Move"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDocument(docItem)}
                    title="Delete"
                    aria-label="Delete"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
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
              className="h-9 px-3.5 rounded-lg bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A]"
            >
              Create .docx
            </button>
            <button
              type="button"
              onClick={() => onImportDocx(currentId)}
              className="h-9 px-3.5 rounded-lg border border-[#1D5FA7]/30 bg-[#EBF2FA] text-[#1D5FA7] text-sm font-medium hover:bg-[#DCE8F6]"
            >
              Import .docx
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
