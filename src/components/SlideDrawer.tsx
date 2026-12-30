import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Home,
  ListTree,
  Moon,
  Settings,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import {
  DEFAULT_HEADING_LABELS,
  type DocFileType,
  type DocHeadingItem,
  type Folder,
  type HeadingLabels,
  type NavTab,
  type NoteDocument,
  type SyncStateSnapshot,
} from '../types';
import { FolderTree } from './FolderTree';

interface HeadingTreeNode extends DocHeadingItem {
  children: HeadingTreeNode[];
}

function buildHeadingTree(items: DocHeadingItem[]): HeadingTreeNode[] {
  const roots: HeadingTreeNode[] = [];
  const stack: HeadingTreeNode[] = [];

  for (const item of items) {
    const node: HeadingTreeNode = { ...item, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].level >= item.level) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }

  return roots;
}

function collectParentHeadingIds(nodes: HeadingTreeNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.children.length > 0) {
      out.push(node.id);
      collectParentHeadingIds(node.children, out);
    }
  }
  return out;
}

export interface SidebarPanelProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  storageLabel: string;
  onOpenSettings: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNewFolder: (parentId: string) => void;
  onNewDocument: (folderId: string, fileType?: DocFileType) => void;
  onImportDocx: (targetFolderId: string) => void;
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
  onCopyFolder: (folder: Folder) => void;
  onMoveFolder: (folder: Folder) => void;
  onTogglePinFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onRenameDocument: (docItem: NoteDocument) => void;
  onCopyDocument: (docItem: NoteDocument) => void;
  onMoveDocument: (docItem: NoteDocument) => void;
  onDeleteDocument: (docItem: NoteDocument) => void;
  onTogglePinDocument: (docItem: NoteDocument) => void;
  isEditorOpen: boolean;
  docHeadings?: DocHeadingItem[];
  activeHeadingPos?: number | null;
  headingLabels?: HeadingLabels;
  outlineActive?: boolean;
  onSelectOutlineTab?: () => void;
  onExitOutlineTab?: () => void;
  onSelectHeading?: (pos: number) => void;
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
  storageLabel,
  onOpenSettings,
  darkMode,
  onToggleDarkMode,
  onNewFolder,
  onNewDocument,
  onImportDocx,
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
  onCopyFolder,
  onMoveFolder,
  onTogglePinFolder,
  onDeleteFolder,
  onRenameDocument,
  onCopyDocument,
  onMoveDocument,
  onDeleteDocument,
  onTogglePinDocument,
  isEditorOpen,
  docHeadings = [],
  activeHeadingPos = null,
  headingLabels = DEFAULT_HEADING_LABELS,
  outlineActive = false,
  onSelectOutlineTab,
  onExitOutlineTab,
  onSelectHeading,
  syncState,
  googleEmail,
  onOpenConflicts,
  onCloseDrawer,
}: SidebarPanelProps) {
  const [collapsedHeadingIds, setCollapsedHeadingIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setCollapsedHeadingIds(new Set());
  }, [activeDocId]);

  const headingTree = useMemo(() => buildHeadingTree(docHeadings), [docHeadings]);
  const parentHeadingIds = useMemo(
    () => collectParentHeadingIds(headingTree),
    [headingTree],
  );
  const allParentsCollapsed =
    parentHeadingIds.length > 0 &&
    parentHeadingIds.every((id) => collapsedHeadingIds.has(id));

  const showOutlineView = isEditorOpen && outlineActive;

  const afterNav = (fn: () => void) => {
    fn();
    onCloseDrawer?.();
  };

  const toggleHeadingCollapse = (id: string) => {
    setCollapsedHeadingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAllHeadings = () => {
    setCollapsedHeadingIds(() =>
      allParentsCollapsed ? new Set() : new Set(parentHeadingIds),
    );
  };

  const getBadgeLabel = (level: number) => {
    const clamped = Math.max(1, Math.min(6, level));
    const custom = headingLabels[clamped]?.trim();
    const fallback = DEFAULT_HEADING_LABELS[clamped];
    if (custom && custom !== fallback) return { text: custom, title: `${custom} (H${clamped})`, isCustom: true };
    return { text: `H${clamped}`, title: fallback, isCustom: false };
  };

  const renderHeadingNodes = (nodes: HeadingTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = collapsedHeadingIds.has(node.id);
      const isActive = activeHeadingPos === node.pos;
      const clampedLevel = Math.max(1, Math.min(6, node.level));
      const badge = getBadgeLabel(clampedLevel);
      const textClass =
        depth === 0
          ? 'text-[13px] font-semibold'
          : depth === 1
            ? 'text-[12px] font-medium'
            : 'text-[11.5px] font-normal';

      return (
        <div key={node.id}>
          <div
            className={`group flex items-center gap-1 rounded-lg transition-colors border-l-2 pr-1 ${
              isActive
                ? 'bg-[#EEF2F7] border-[#C28A20] text-[#131C2B]'
                : 'border-transparent text-slate-700 hover:bg-slate-50 hover:text-[#131C2B]'
            }`}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleHeadingCollapse(node.id);
                }}
                aria-label={isCollapsed ? `Expand ${node.text}` : `Collapse ${node.text}`}
                aria-expanded={!isCollapsed}
                className="w-5 h-7 shrink-0 flex items-center justify-center rounded-md text-slate-400 hover:text-[#131C2B] hover:bg-slate-200/60 transition-colors"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-5 h-7 shrink-0" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={() => afterNav(() => onSelectHeading?.(node.pos))}
              title={node.text}
              className={`flex-1 min-w-0 flex items-center gap-1.5 text-left py-1.5 pr-1 leading-snug ${textClass} ${
                isActive ? 'text-[#131C2B] font-semibold' : ''
              }`}
            >
              <span
                title={badge.title}
                className={`outline-badge-${clampedLevel} shrink-0 rounded px-1 py-0.5 text-[9px] font-bold leading-none tracking-tight ${
                  badge.isCustom ? 'max-w-[66px] truncate' : 'min-w-[22px] text-center tabular-nums'
                }`}
              >
                {badge.text}
              </span>
              <span className="truncate">{node.text}</span>
            </button>
          </div>
          {hasChildren && !isCollapsed && (
            <div className="ml-2.5 pl-2 border-l border-slate-200 space-y-0.5 mt-0.5">
              {renderHeadingNodes(node.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });

  return (
    <div className="flex flex-col h-full bg-white text-[#172133]">
      {/* Compact Drawer / Sidebar Brand Header — merged with menu background */}
      <div className="bg-white border-b border-slate-100 pt-safe shrink-0">
        <div className="px-4 h-13 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              afterNav(() => {
                onExitOutlineTab?.();
                onSelectTab('folders');
              })
            }
            className="flex items-center gap-2 text-[#131C2B] hover:opacity-80 transition-opacity min-w-0"
          >
            <BookOpen className="w-4.5 h-4.5 text-[#C28A20] shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight truncate">
              My Notes
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Switch to light mode' : 'Enable dark mode'}
              aria-label={darkMode ? 'Switch to light mode' : 'Enable dark mode'}
              aria-pressed={darkMode}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-[#C28A20]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => afterNav(onOpenSettings)}
              title="Settings"
              aria-label="Settings"
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
            {onCloseDrawer && (
              <button
                type="button"
                onClick={onCloseDrawer}
                title="Close menu"
                aria-label="Close menu"
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Workspace navigation" className="px-2 py-2 border-b border-slate-100 shrink-0">
        <div className={`grid gap-1 ${isEditorOpen ? 'grid-cols-5' : 'grid-cols-4'}`}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !isEditorOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  afterNav(() => {
                    onExitOutlineTab?.();
                    onSelectTab(item.id);
                  })
                }
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-lg text-[10px] font-medium transition-colors min-w-0 ${
                  active
                    ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C28A20]' : ''}`} />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
          {isEditorOpen && (
            <button
              type="button"
              onClick={() => onSelectOutlineTab?.()}
              aria-pressed={showOutlineView}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-lg text-[10px] font-medium transition-colors min-w-0 ${
                showOutlineView
                  ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <ListTree
                className={`w-4 h-4 shrink-0 ${showOutlineView ? 'text-[#C28A20]' : ''}`}
              />
              <span className="truncate whitespace-nowrap">Outline</span>
            </button>
          )}
        </div>
      </nav>

      {showOutlineView ? (
        <>
          {/* Document Headings Outline Header */}
          <div className="px-3.5 pt-2.5 pb-1 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Headings
              </span>
              {docHeadings.length > 0 && (
                <span className="text-[10px] font-semibold tabular-nums text-slate-400">
                  {docHeadings.length}
                </span>
              )}
            </div>
            {parentHeadingIds.length > 0 && (
              <button
                type="button"
                onClick={toggleAllHeadings}
                title={allParentsCollapsed ? 'Expand all headings' : 'Collapse all headings'}
                aria-label={allParentsCollapsed ? 'Expand all headings' : 'Collapse all headings'}
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-[#131C2B] hover:bg-slate-100 transition-colors"
              >
                {allParentsCollapsed ? (
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {/* Hierarchical Headings Tree */}
          <div className="flex-1 overflow-y-auto thin-scroll px-2 pb-3">
            {headingTree.length === 0 ? (
              <div className="px-3 py-8 text-center space-y-2">
                <ListTree className="w-6 h-6 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-600">No headings yet</p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Apply Heading 1, Heading 2, or Heading 3 in your document to build a navigation outline here.
                </p>
              </div>
            ) : (
              <div className="space-y-0.5 py-0.5">{renderHeadingNodes(headingTree, 0)}</div>
            )}
          </div>
        </>
      ) : (
        <>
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
              <div className="px-3 py-6 text-center">
                <p className="text-xs text-slate-500 leading-relaxed">
                  No folders or files yet. Create your first folder or .docx note from Home.
                </p>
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
                onCopyFolder={(folder) => afterNav(() => onCopyFolder(folder))}
                onMoveFolder={(folder) => afterNav(() => onMoveFolder(folder))}
                onTogglePinFolder={onTogglePinFolder}
                onDeleteFolder={(folder) => afterNav(() => onDeleteFolder(folder))}
                onRenameDocument={(docItem) => afterNav(() => onRenameDocument(docItem))}
                onCopyDocument={(docItem) => afterNav(() => onCopyDocument(docItem))}
                onMoveDocument={(docItem) => afterNav(() => onMoveDocument(docItem))}
                onDeleteDocument={(docItem) => afterNav(() => onDeleteDocument(docItem))}
                onTogglePinDocument={onTogglePinDocument}
                compact
                showDocuments
              />
            )}
          </div>
        </>
      )}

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
