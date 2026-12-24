import { useEffect, useRef } from 'react';
import {
  BookOpen,
  Clock,
  FilePlus2,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Home,
  Search,
  Settings,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import type {
  DocFileType,
  Folder,
  NavTab,
  NoteDocument,
  SyncStateSnapshot,
} from '../types';
import { FolderTree } from './FolderTree';

export interface SidebarPanelProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  storageLabel: string;
  onOpenSettings: () => void;
  onNewFolder: (parentId: string) => void;
  onNewDocument: (folderId: string, fileType?: DocFileType) => void;
  onImportDocx: (targetFolderId: string) => void;
  onLoadStarter: () => void;
  seeding: boolean;
  dataLoading: boolean;
  folders: Folder[];
  documents: NoteDocument[];
  expandedIds: Set<string>;
  onToggleExpand: (folderId: string) => void;
  selectedFolderId: string;
  activeDocId: string | null;
  onSelectFolder: (folderId: string) => void;
  onOpenDocument: (docItem: NoteDocument) => void;
  onRenameFolder: (folder: Folder) => void;
  onMoveFolder: (folder: Folder) => void;
  onTogglePinFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onMoveDocument: (docItem: NoteDocument) => void;
  onDeleteDocument: (docItem: NoteDocument) => void;
  onTogglePinDocument: (docItem: NoteDocument) => void;
  isEditorOpen: boolean;
  syncState?: SyncStateSnapshot;
  googleEmail?: string | null;
  onOpenConflicts?: () => void;
  onCloseDrawer?: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'folders', label: 'Folders', icon: FolderIcon },
  { id: 'tags', label: 'Tags', icon: Tag },
  { id: 'recent', label: 'Recent', icon: Clock },
];

export function SidebarPanel({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  storageLabel,
  onOpenSettings,
  onNewFolder,
  onNewDocument,
  onImportDocx,
  onLoadStarter,
  seeding,
  dataLoading,
  folders,
  documents,
  expandedIds,
  onToggleExpand,
  selectedFolderId,
  activeDocId,
  onSelectFolder,
  onOpenDocument,
  onRenameFolder,
  onMoveFolder,
  onTogglePinFolder,
  onDeleteFolder,
  onMoveDocument,
  onDeleteDocument,
  onTogglePinDocument,
  isEditorOpen,
  syncState,
  googleEmail,
  onOpenConflicts,
  onCloseDrawer,
}: SidebarPanelProps) {
  const afterNav = (fn: () => void) => {
    fn();
    onCloseDrawer?.();
  };

  return (
    <div className="flex flex-col h-full bg-white text-[#172133]">
      {/* Compact Drawer / Sidebar Brand Header */}
      <div className="bg-gradient-to-b from-[#1A2538] to-[#23324A] text-white pt-safe shrink-0">
        <div className="px-4 h-13 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => afterNav(() => onSelectTab('folders'))}
            className="flex items-center gap-2 text-white hover:opacity-90 transition-opacity min-w-0"
          >
            <BookOpen className="w-4.5 h-4.5 text-[#E8B85A] shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight truncate">
              My Notes
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => afterNav(onOpenSettings)}
              title="Settings"
              aria-label="Settings"
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 flex items-center justify-center transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
            {onCloseDrawer && (
              <button
                type="button"
                onClick={onCloseDrawer}
                title="Close menu"
                aria-label="Close menu"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Search inside drawer/sidebar */}
        <div className="px-3 pb-3">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search notes & folders…"
              aria-label="Search notes and folders"
              className="w-full h-8.5 pl-8 pr-7 rounded-lg bg-[#131C2B]/75 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8B85A]/70"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-1.5 p-1 text-slate-400 hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick Create Actions */}
      <div className="px-3 py-2.5 border-b border-slate-100 grid grid-cols-3 gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => afterNav(() => onNewDocument(selectedFolderId, 'docx'))}
          className="h-8.5 px-2 rounded-lg bg-[#D49A2A] hover:bg-[#C28A20] text-[#131C2B] text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
        >
          <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
          <span>.docx</span>
        </button>
        <button
          type="button"
          onClick={() => afterNav(() => onNewFolder(selectedFolderId))}
          className="h-8.5 px-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
        >
          <FolderPlus className="w-3.5 h-3.5 text-[#C28A20] shrink-0" />
          <span>Folder</span>
        </button>
        <button
          type="button"
          onClick={() => afterNav(() => onImportDocx(selectedFolderId))}
          className="h-8.5 px-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5 text-[#1D5FA7] shrink-0" />
          <span>Import</span>
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Workspace navigation" className="px-2 py-2 border-b border-slate-100 shrink-0">
        <div className="grid grid-cols-4 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !isEditorOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => afterNav(() => onSelectTab(item.id))}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[10px] font-medium transition-colors ${
                  active
                    ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#C28A20]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Folders & Documents Tree */}
      <div className="px-3.5 pt-2.5 pb-1 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => afterNav(() => onSelectFolder(''))}
          className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 hover:text-[#131C2B] transition-colors"
        >
          Folders &amp; Notes
        </button>
        <button
          type="button"
          onClick={() => afterNav(() => onNewFolder(''))}
          title="New root folder"
          aria-label="New root folder"
          className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-[#131C2B] hover:bg-slate-100 transition-colors"
        >
          <FolderPlus className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto thin-scroll px-2 pb-3">
        {dataLoading ? (
          <div className="space-y-2 px-2 py-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-7 rounded-md bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : folders.length === 0 && documents.length === 0 ? (
          <div className="px-3 py-5 text-center">
            <p className="text-xs text-slate-500 leading-relaxed">
              No folders yet. Load starter folders or create your own above.
            </p>
            <button
              type="button"
              onClick={() => afterNav(onLoadStarter)}
              disabled={seeding}
              className="mt-3 w-full h-8 rounded-lg bg-[#1A2538] text-white text-xs font-medium hover:bg-[#23324A] disabled:opacity-60"
            >
              {seeding ? 'Loading…' : 'Load Starter Folders'}
            </button>
          </div>
        ) : (
          <FolderTree
            folders={folders}
            documents={documents}
            expandedIds={expandedIds}
            onToggleExpand={onToggleExpand}
            selectedFolderId={selectedFolderId}
            activeDocId={activeDocId}
            onSelectFolder={(folderId) => afterNav(() => onSelectFolder(folderId))}
            onOpenDocument={(docItem) => afterNav(() => onOpenDocument(docItem))}
            onCreateSubfolder={(parentId) => afterNav(() => onNewFolder(parentId))}
            onCreateDocument={(folderId, fileType = 'docx') =>
              afterNav(() => onNewDocument(folderId, fileType))
            }
            onImportDocx={(folderId) => afterNav(() => onImportDocx(folderId))}
            onRenameFolder={(folder) => afterNav(() => onRenameFolder(folder))}
            onMoveFolder={(folder) => afterNav(() => onMoveFolder(folder))}
            onTogglePinFolder={onTogglePinFolder}
            onDeleteFolder={(folder) => afterNav(() => onDeleteFolder(folder))}
            onMoveDocument={(docItem) => afterNav(() => onMoveDocument(docItem))}
            onDeleteDocument={(docItem) => afterNav(() => onDeleteDocument(docItem))}
            onTogglePinDocument={onTogglePinDocument}
            compact
            showDocuments
          />
        )}
      </div>

      {/* Offline Storage & Cloud Sync Footer */}
      <div className="border-t border-slate-100 bg-slate-50/70 pb-safe shrink-0">
        {syncState && (googleEmail || syncState.status !== 'disconnected') && (
          <button
            type="button"
            onClick={() =>
              afterNav(() =>
                syncState.conflictCount > 0 && onOpenConflicts
                  ? onOpenConflicts()
                  : onOpenSettings(),
              )
            }
            className="w-full px-3.5 pt-2 pb-1 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 truncate">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  syncState.status === 'synced'
                    ? 'bg-emerald-500'
                    : syncState.status === 'syncing'
                      ? 'bg-[#1D5FA7] animate-pulse'
                      : syncState.status === 'conflict'
                        ? 'bg-amber-500'
                        : syncState.status === 'error'
                          ? 'bg-red-500'
                          : 'bg-slate-400'
                }`}
              />
              <span className="truncate">
                {syncState.status === 'synced'
                  ? 'Drive synced'
                  : syncState.status === 'syncing'
                    ? 'Syncing…'
                    : syncState.status === 'conflict'
                      ? `Conflict (${syncState.conflictCount})`
                      : syncState.status === 'offline'
                        ? 'Offline · saved locally'
                        : syncState.status === 'error'
                          ? 'Sync error'
                          : 'Reconnect Drive'}
              </span>
            </span>
            {syncState.pendingCount > 0 && (
              <span className="text-[10px] font-semibold text-[#C28A20] shrink-0 tabular-nums">
                {syncState.pendingCount} pending
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => afterNav(onOpenSettings)}
          className="w-full px-3.5 py-2 hover:bg-slate-100/80 flex items-center gap-2 text-left transition-colors"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#C28A20] shrink-0" />
          <span className="text-[11px] text-slate-600 truncate flex-1">{storageLabel}</span>
          <span className="text-[10px] font-semibold text-[#1D5FA7] shrink-0">Settings</span>
        </button>
      </div>
    </div>
  );
}

interface SlideDrawerProps extends Omit<SidebarPanelProps, 'onCloseDrawer'> {
  open: boolean;
  onClose: () => void;
}

export function SlideDrawer({ open, onClose, ...panelProps }: SlideDrawerProps) {
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    startXRef.current = t.clientX;
    startYRef.current = t.clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - startXRef.current;
    const dy = Math.abs(t.clientY - startYRef.current);
    startXRef.current = null;
    startYRef.current = null;
    if (dx < -55 && dy < 70) {
      onClose();
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 no-print transition-opacity duration-200 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!open}
    >
      {/* Dimmed backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
      />

      {/* Sliding panel from left edge */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative h-full w-[82vw] max-w-[310px] bg-white shadow-2xl border-r border-slate-200 transition-transform duration-250 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <SidebarPanel {...panelProps} onCloseDrawer={onClose} />
      </aside>
    </div>
  );
}
