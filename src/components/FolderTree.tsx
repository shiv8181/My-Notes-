import { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  MoreVertical,
  Pencil,
  Pin,
  Plus,
  Trash2,
  Upload,
  FolderInput,
  StickyNote,
} from 'lucide-react';
import type { DocFileType, Folder, NoteDocument } from '../types';

interface FolderTreeProps {
  folders: Folder[];
  documents: NoteDocument[];
  expandedIds: Set<string>;
  onToggleExpand: (folderId: string) => void;
  selectedFolderId: string | null;
  activeDocId: string | null;
  onSelectFolder: (folderId: string) => void;
  onOpenDocument: (doc: NoteDocument) => void;
  onCreateSubfolder: (parentId: string) => void;
  onCreateDocument: (folderId: string, defaultType?: DocFileType) => void;
  onImportDocx: (folderId: string) => void;
  onRenameFolder: (folder: Folder) => void;
  onCopyFolder: (folder: Folder) => void;
  onMoveFolder: (folder: Folder) => void;
  onTogglePinFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onRenameDocument: (doc: NoteDocument) => void;
  onCopyDocument: (doc: NoteDocument) => void;
  onMoveDocument: (doc: NoteDocument) => void;
  onDeleteDocument: (doc: NoteDocument) => void;
  onTogglePinDocument: (doc: NoteDocument) => void;
  compact?: boolean;
  showDocuments?: boolean;
}

export function FolderTree({
  folders,
  documents,
  expandedIds,
  onToggleExpand,
  selectedFolderId,
  activeDocId,
  onSelectFolder,
  onOpenDocument,
  onCreateSubfolder,
  onCreateDocument,
  onImportDocx,
  onRenameFolder,
  onCopyFolder,
  onMoveFolder,
  onTogglePinFolder,
  onDeleteFolder,
  onRenameDocument,
  onCopyDocument,
  onMoveDocument,
  onDeleteDocument,
  onTogglePinDocument,
  compact = false,
  showDocuments = true,
}: FolderTreeProps) {
  const [openAddMenuId, setOpenAddMenuId] = useState<string | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenAddMenuId(null);
        setOpenActionMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const childrenByParent = new Map<string, Folder[]>();
  for (const f of folders) {
    const key = f.parentId || '';
    const list = childrenByParent.get(key) || [];
    list.push(f);
    childrenByParent.set(key, list);
  }
  childrenByParent.forEach((list) => {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  });

  const docsByFolder = new Map<string, NoteDocument[]>();
  for (const d of documents) {
    const key = d.folderId || '';
    const list = docsByFolder.get(key) || [];
    list.push(d);
    docsByFolder.set(key, list);
  }
  docsByFolder.forEach((list) => {
    list.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
  });

  const renderFolder = (folder: Folder, depth: number) => {
    const childFolders = childrenByParent.get(folder.id) || [];
    const childDocs = showDocuments ? docsByFolder.get(folder.id) || [] : [];
    const hasChildren = childFolders.length > 0 || childDocs.length > 0;
    const isExpanded = expandedIds.has(folder.id);
    const isSelected = selectedFolderId === folder.id && !activeDocId;
    const isTopHeading = depth <= 1;
    const paddingLeft = depth * (compact ? 16 : 22) + (compact ? 8 : 12);

    return (
      <div key={folder.id}>
        <div
          className={`group relative flex items-center justify-between pr-1.5 rounded-lg transition-colors ${
            compact ? 'min-h-[38px]' : 'min-h-[44px]'
          } ${
            isSelected
              ? 'bg-[#EEF2F7] text-[#0F172A]'
              : 'text-[#1E293B] hover:bg-slate-100/80'
          }`}
          style={{ paddingLeft: `${paddingLeft}px` }}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {/* Chevron toggle */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpand(folder.id);
              }}
              aria-label={isExpanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
              className={`w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 shrink-0 transition-colors ${
                hasChildren ? 'opacity-100' : 'opacity-40 group-hover:opacity-100'
              }`}
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Folder button */}
            <button
              type="button"
              onClick={() => {
                onSelectFolder(folder.id);
                if (!isExpanded && hasChildren) {
                  onToggleExpand(folder.id);
                }
              }}
              className="flex items-center gap-2 min-w-0 flex-1 py-1.5 text-left"
            >
              {isExpanded && hasChildren ? (
                <FolderOpen
                  className={`${compact ? 'w-[17px] h-[17px]' : 'w-[19px] h-[19px]'} text-[#D49A2A] shrink-0`}
                  strokeWidth={1.9}
                />
              ) : (
                <FolderIcon
                  className={`${compact ? 'w-[17px] h-[17px]' : 'w-[19px] h-[19px]'} text-[#D49A2A] shrink-0`}
                  strokeWidth={1.9}
                />
              )}
              <span
                className={`truncate ${
                  compact ? 'text-[13.5px]' : 'text-[15.5px]'
                } ${
                  isTopHeading ? 'font-semibold text-[#131C2B]' : 'font-normal text-[#1E293B]'
                }`}
              >
                {folder.name}
              </span>
              {folder.isPinned && (
                <Pin className="w-3 h-3 text-[#C28A20] shrink-0" aria-label="Pinned" />
              )}
            </button>
          </div>

          {/* Right action buttons (+ matching screenshot & ... menu) */}
          <div className="flex items-center gap-0.5 shrink-0">
            {/* + quick create menu */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenuId(null);
                  setOpenAddMenuId((cur) => (cur === folder.id ? null : folder.id));
                }}
                aria-label={`Add inside ${folder.name}`}
                title="Add subfolder or document"
                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-[#131C2B] hover:bg-slate-200/80 transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>

              {openAddMenuId === folder.id && (
                <div
                  role="menu"
                  className="absolute right-0 top-8 w-48 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-slate-700"
                >
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenAddMenuId(null);
                      onCreateSubfolder(folder.id);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <FolderPlus className="w-4 h-4 text-[#C28A20] shrink-0" />
                    <span>New Subfolder</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenAddMenuId(null);
                      onCreateDocument(folder.id, 'docx');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <FilePlus2 className="w-4 h-4 text-[#1D5FA7] shrink-0" />
                    <span>New .docx File</span>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenAddMenuId(null);
                      onImportDocx(folder.id);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Import .docx Here</span>
                  </button>
                </div>
              )}
            </div>

            {/* ... context actions */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenAddMenuId(null);
                  setOpenActionMenuId((cur) => (cur === folder.id ? null : folder.id));
                }}
                aria-label={`More actions for ${folder.name}`}
                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-200/80 transition-colors opacity-80 group-hover:opacity-100"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>

              {openActionMenuId === folder.id && (
                <div
                  role="menu"
                  className="absolute right-0 top-8 w-44 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-slate-700"
                >
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenActionMenuId(null);
                      onSelectFolder(folder.id);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                    <span>Open</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenActionMenuId(null);
                      onRenameFolder(folder);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-500" />
                    <span>Rename</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenActionMenuId(null);
                      onCopyFolder(folder);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    <span>Copy</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenActionMenuId(null);
                      onMoveFolder(folder);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <FolderInput className="w-3.5 h-3.5 text-slate-500" />
                    <span>Move</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenActionMenuId(null);
                      onTogglePinFolder(folder);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
                  >
                    <Pin className="w-3.5 h-3.5 text-slate-500" />
                    <span>{folder.isPinned ? 'Unpin' : 'Pin'}</span>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenActionMenuId(null);
                      onDeleteFolder(folder);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 text-left"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Children (subfolders + docs) */}
        {isExpanded && (
          <div>
            {childFolders.map((sub) => renderFolder(sub, depth + 1))}
            {childDocs.map((docItem) => renderDocumentRow(docItem, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const renderDocumentRow = (docItem: NoteDocument, depth: number) => {
    const isActive = activeDocId === docItem.id;
    const isDocx = docItem.fileType === 'docx';
    const paddingLeft = depth * (compact ? 16 : 22) + (compact ? 32 : 38);

    return (
      <div
        key={docItem.id}
        className={`group relative flex items-center justify-between pr-1.5 rounded-lg transition-colors ${
          compact ? 'min-h-[34px]' : 'min-h-[40px]'
        } ${
          isActive
            ? 'bg-[#1A2538] text-white'
            : 'text-slate-700 hover:bg-slate-100/80'
        }`}
        style={{ paddingLeft: `${paddingLeft}px` }}
      >
        <button
          type="button"
          onClick={() => onOpenDocument(docItem)}
          className="flex items-center gap-2 min-w-0 flex-1 py-1 text-left"
        >
          {isDocx ? (
            <FileText
              className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#93C5FD]' : 'text-[#1D5FA7]'}`}
              strokeWidth={1.85}
            />
          ) : (
            <StickyNote
              className={`w-4 h-4 shrink-0 ${isActive ? 'text-slate-300' : 'text-slate-400'}`}
              strokeWidth={1.85}
            />
          )}
          <span
            className={`truncate ${compact ? 'text-[13px]' : 'text-[14.5px]'} ${
              isActive ? 'font-medium' : 'font-normal'
            }`}
          >
            {docItem.title}
          </span>
          {isDocx && (
            <span
              className={`text-[10px] font-mono uppercase shrink-0 ${
                isActive ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              .docx
            </span>
          )}
        </button>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenAddMenuId(null);
              setOpenActionMenuId((cur) => (cur === `doc-${docItem.id}` ? null : `doc-${docItem.id}`));
            }}
            aria-label={`More actions for ${docItem.title}`}
            className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors opacity-60 group-hover:opacity-100 ${
              isActive
                ? 'text-slate-300 hover:text-white hover:bg-white/15'
                : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200/80'
            }`}
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>

          {openActionMenuId === `doc-${docItem.id}` && (
            <div
              role="menu"
              className="absolute right-0 top-7 w-44 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-slate-700"
            >
              <button
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenuId(null);
                  onOpenDocument(docItem);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
              >
                <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                <span>Open</span>
              </button>
              <button
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenuId(null);
                  onRenameDocument(docItem);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
              >
                <Pencil className="w-3.5 h-3.5 text-slate-500" />
                <span>Rename</span>
              </button>
              <button
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenuId(null);
                  onCopyDocument(docItem);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
              >
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Copy</span>
              </button>
              <button
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenuId(null);
                  onMoveDocument(docItem);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
              >
                <FolderInput className="w-3.5 h-3.5 text-slate-500" />
                <span>Move</span>
              </button>
              <button
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenuId(null);
                  onTogglePinDocument(docItem);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 text-left"
              >
                <Pin className="w-3.5 h-3.5 text-slate-500" />
                <span>{docItem.isPinned ? 'Unpin' : 'Pin'}</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenuId(null);
                  onDeleteDocument(docItem);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 text-left"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const rootFolders = childrenByParent.get('') || [];
  const rootDocs = showDocuments ? docsByFolder.get('') || [] : [];

  return (
    <div ref={containerRef} className="space-y-0.5 select-none">
      {rootFolders.map((folder) => renderFolder(folder, 0))}
      {rootDocs.map((docItem) => renderDocumentRow(docItem, 0))}
    </div>
  );
}
