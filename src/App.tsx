import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Loader2,
  Plus,
  Search,
  StickyNote,
  Upload,
} from 'lucide-react';
import { auth, signOutUser, testConnection } from './lib/firebase';
import { importDocxFile } from './lib/docxService';
import {
  collectDescendantFolderIds,
  createFolder,
  createNoteDocument,
  deleteFolderCascade,
  deleteNoteDocument,
  ensureUserProfile,
  moveFolder,
  moveNoteDocument,
  renameFolder,
  saveNoteDocument,
  seedSampleDocuments,
  seedStarterFolders,
  subscribeDocuments,
  subscribeFolders,
  togglePinDocument,
  togglePinFolder,
} from './lib/storage';
import {
  exportLibraryBackupJson,
  localCreateDocument,
  localCreateFolder,
  localDeleteDocument,
  localDeleteFolderCascade,
  localMoveDocument,
  localMoveFolder,
  localRenameFolder,
  localSaveDocument,
  localSeedStarter,
  localTogglePinDocument,
  localTogglePinFolder,
  subscribeLocalDocuments,
  subscribeLocalFolders,
} from './lib/localDb';
import type { DocFileType, Folder, NavTab, NoteDocument, NoteTemplate } from './types';
import { formatRelativeDate } from './lib/sanitize';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { WorkspaceHeader } from './components/WorkspaceHeader';
import { BottomNav } from './components/BottomNav';
import { FolderTree } from './components/FolderTree';
import { HomeView } from './components/HomeView';
import { FolderContentsView } from './components/FolderContentsView';
import { TagsView } from './components/TagsView';
import { RecentView } from './components/RecentView';
import { DocumentEditor } from './components/DocumentEditor';
import {
  ConfirmDeleteModal,
  CreateDocumentModal,
  FolderNameModal,
  MoveItemModal,
} from './components/Dialogs';

type ModalState =
  | null
  | { type: 'createFolder'; parentId: string }
  | { type: 'renameFolder'; folder: Folder }
  | { type: 'createDoc'; folderId: string; fileType: DocFileType }
  | { type: 'moveFolder'; folder: Folder }
  | { type: 'moveDoc'; doc: NoteDocument }
  | { type: 'deleteFolder'; folder: Folder }
  | { type: 'deleteDoc'; doc: NoteDocument };

const STORAGE_MODE_KEY = 'my-notes-storage-mode';

function WorkspaceApp() {
  const isNativeApp = Capacitor.isNativePlatform();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [localMode, setLocalMode] = useState<boolean>(() => {
    if (isNativeApp) return true;
    try {
      return window.localStorage.getItem(STORAGE_MODE_KEY) === 'local';
    } catch {
      return false;
    }
  });

  const [folders, setFolders] = useState<Folder[]>([]);
  const [documents, setDocuments] = useState<NoteDocument[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('folders');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [focusMode, setFocusMode] = useState(false);

  const [modal, setModal] = useState<ModalState>(null);
  const [seeding, setSeeding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingImportFolderRef = useRef<string>('');
  const initializedExpandRef = useRef(false);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  // Boot connection check + auth listener (skipped in native Android APK offline mode)
  useEffect(() => {
    if (localMode) {
      setAuthReady(true);
      return;
    }
    void testConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setFolders([]);
        setDocuments([]);
        setDataLoading(false);
        initializedExpandRef.current = false;
      }
    });
    return unsub;
  }, [localMode]);

  // Subscribe to local IndexedDB OR live Firestore listeners
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady) return;
    if (!localMode && !uid) return;

    setDataLoading(true);
    setLoadError(null);

    const handleFoldersUpdate = (list: Folder[]) => {
      setFolders(list);
      // Auto-expand top 2 levels once on initial load to mirror the screenshot
      if (!initializedExpandRef.current && list.length > 0) {
        initializedExpandRef.current = true;
        const autoExpand = new Set<string>();
        const roots = list.filter((f) => !f.parentId);
        for (const r of roots) {
          autoExpand.add(r.id);
          for (const child of list.filter((c) => c.parentId === r.id)) {
            autoExpand.add(child.id);
          }
        }
        setExpandedIds(autoExpand);
      }
    };

    if (localMode) {
      let foldersLoaded = false;
      let docsLoaded = false;
      const markReady = () => {
        if (foldersLoaded && docsLoaded) setDataLoading(false);
      };
      const unsubFolders = subscribeLocalFolders((list) => {
        handleFoldersUpdate(list);
        foldersLoaded = true;
        markReady();
      });
      const unsubDocs = subscribeLocalDocuments((list) => {
        setDocuments(list);
        docsLoaded = true;
        markReady();
      });
      return () => {
        unsubFolders();
        unsubDocs();
      };
    }

    if (!uid) return;

    void ensureUserProfile(uid, user?.displayName || 'Reader').catch(() => {
      // Handled inside ErrorBoundary or toast if needed
    });

    let foldersLoaded = false;
    let docsLoaded = false;
    const markReady = () => {
      if (foldersLoaded && docsLoaded) setDataLoading(false);
    };

    const unsubFolders = subscribeFolders(
      uid,
      (list) => {
        handleFoldersUpdate(list);
        foldersLoaded = true;
        markReady();
      },
      (err) => {
        setLoadError(err.message);
        setDataLoading(false);
      },
    );

    const unsubDocs = subscribeDocuments(
      uid,
      (list) => {
        setDocuments(list);
        docsLoaded = true;
        markReady();
      },
      (err) => {
        setLoadError(err.message);
        setDataLoading(false);
      },
    );

    return () => {
      unsubFolders();
      unsubDocs();
    };
  }, [authReady, localMode, uid, user?.displayName]);

  const folderById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders],
  );

  const getFolderPath = useCallback(
    (folderId: string): string => {
      if (!folderId) return 'Root';
      const parts: string[] = [];
      let cur = folderById.get(folderId);
      let guard = 0;
      while (cur && guard < 15) {
        parts.unshift(cur.name);
        cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
        guard++;
      }
      return parts.length ? parts.join(' / ') : 'Root';
    },
    [folderById],
  );

  const getBreadcrumbs = useCallback(
    (folderId: string): Folder[] => {
      const chain: Folder[] = [];
      let cur = folderId ? folderById.get(folderId) : undefined;
      let guard = 0;
      while (cur && guard < 15) {
        chain.unshift(cur);
        cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
        guard++;
      }
      return chain;
    },
    [folderById],
  );

  const activeDoc = useMemo(
    () => (activeDocId ? documents.find((d) => d.id === activeDocId) || null : null),
    [activeDocId, documents],
  );

  const selectedFolder = useMemo(
    () => (selectedFolderId ? folderById.get(selectedFolderId) || null : null),
    [selectedFolderId, folderById],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const matchedFolders = folders.filter((f) => f.name.toLowerCase().includes(q));
    const matchedDocs = documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.excerpt.toLowerCase().includes(q) ||
        d.originalFileName.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q)),
    );
    return { matchedFolders, matchedDocs };
  }, [searchQuery, folders, documents]);

  const toggleExpand = (folderId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setActiveDocId(null);
    setFocusMode(false);
    setSearchQuery('');
  };

  const handleSelectFolder = (folderId: string) => {
    setSelectedFolderId(folderId);
    setActiveDocId(null);
    setActiveTab('folders');
    setFocusMode(false);
    setSearchQuery('');
  };

  const handleOpenDocument = (docItem: NoteDocument) => {
    setActiveDocId(docItem.id);
    if (docItem.folderId) {
      setSelectedFolderId(docItem.folderId);
    }
    setSearchQuery('');
  };

  const triggerImportDocx = (targetFolderId: string) => {
    pendingImportFolderRef.current = targetFolderId;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || (!localMode && !uid)) return;
    setImporting(true);
    try {
      const parsed = await importDocxFile(file);
      const targetFolder = pendingImportFolderRef.current;
      const docInput = {
        folderId: targetFolder,
        title: parsed.title,
        fileType: 'docx' as const,
        originalFileName: parsed.originalFileName,
        contentHtml: parsed.contentHtml,
        tags: ['Imported'],
        fontFamily: 'Source Serif 4',
        baseFontSize: 16,
      };
      const newDocId = localMode
        ? await localCreateDocument(docInput)
        : await createNoteDocument(uid!, docInput);
      if (targetFolder) {
        setExpandedIds((prev) => new Set(prev).add(targetFolder));
      }
      setActiveDocId(newDocId);
      showNotice(`Imported ${parsed.originalFileName}`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not import .docx file.');
    } finally {
      setImporting(false);
    }
  };

  const handleLoadStarter = async () => {
    if (!localMode && !uid) return;
    setSeeding(true);
    try {
      const ids = localMode
        ? await localSeedStarter()
        : await (async () => {
            const seeded = await seedStarterFolders(uid!);
            await seedSampleDocuments(uid!, seeded.literaryTermsId, seeded.voiceId);
            return seeded;
          })();
      setExpandedIds(
        new Set([ids.subjectsId, ids.litId, ids.gramId, ids.literaryTermsId, ids.voiceId]),
      );
      setSelectedFolderId(ids.subjectsId);
      setActiveTab('folders');
      showNotice('Starter Literature & Grammar folders ready!');
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateFolderSubmit = async (parentId: string, name: string) => {
    if (!localMode && !uid) return;
    const siblingCount = folders.filter((f) => f.parentId === parentId).length;
    const newId = localMode
      ? await localCreateFolder({ name, parentId, sortOrder: siblingCount })
      : await createFolder(uid!, { name, parentId, sortOrder: siblingCount });
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (parentId) next.add(parentId);
      next.add(newId);
      return next;
    });
    showNotice(`Created folder “${name}”`);
  };

  const handleCreateDocumentSubmit = async (payload: {
    title: string;
    folderId: string;
    fileType: DocFileType;
    template: NoteTemplate;
  }) => {
    if (!localMode && !uid) return;
    const docInput = {
      folderId: payload.folderId,
      title: payload.title,
      fileType: payload.fileType,
      originalFileName: payload.fileType === 'docx' ? `${payload.title}.docx` : '',
      contentHtml: payload.template.html,
      tags: payload.template.tags,
      fontFamily: payload.fileType === 'docx' ? 'Source Serif 4' : 'Plus Jakarta Sans',
      baseFontSize: 16,
    };
    const newId = localMode
      ? await localCreateDocument(docInput)
      : await createNoteDocument(uid!, docInput);
    if (payload.folderId) {
      setExpandedIds((prev) => new Set(prev).add(payload.folderId));
      setSelectedFolderId(payload.folderId);
    }
    setActiveDocId(newId);
    showNotice(`Created ${payload.fileType === 'docx' ? '.docx document' : 'note'}`);
  };

  const handleSaveDocument = useCallback(
    async (
      docId: string,
      patch: {
        title: string;
        fileType: DocFileType;
        originalFileName: string;
        contentHtml: string;
        tags: string[];
        fontFamily: string;
        baseFontSize: number;
      },
    ) => {
      if (localMode) {
        await localSaveDocument(docId, patch);
        return;
      }
      if (!uid) return;
      await saveNoteDocument(uid, docId, patch);
    },
    [localMode, uid],
  );

  const handlePinFolder = useCallback(
    async (folder: Folder) => {
      if (localMode) {
        await localTogglePinFolder(folder);
        return;
      }
      if (uid) await togglePinFolder(uid, folder);
    },
    [localMode, uid],
  );

  const handlePinDoc = useCallback(
    async (docItem: NoteDocument) => {
      if (localMode) {
        await localTogglePinDocument(docItem);
        return;
      }
      if (uid) await togglePinDocument(uid, docItem);
    },
    [localMode, uid],
  );

  const handleEnableLocalMode = () => {
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, 'local');
    } catch {
      // Ignore storage error
    }
    initializedExpandRef.current = false;
    setLocalMode(true);
  };

  const handleSignOutOrSwitch = () => {
    if (localMode) {
      if (isNativeApp) {
        showNotice('Offline device storage is active in the Android app.');
        return;
      }
      try {
        window.localStorage.removeItem(STORAGE_MODE_KEY);
      } catch {
        // Ignore
      }
      initializedExpandRef.current = false;
      setFolders([]);
      setDocuments([]);
      setActiveDocId(null);
      setLocalMode(false);
      return;
    }
    void signOutUser();
  };

  const handleBackupLibrary = () => {
    exportLibraryBackupJson(folders, documents);
    showNotice('Backup file downloaded');
  };

  // Loading auth screen
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8FB] flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-[#1A2538] animate-spin" />
      </div>
    );
  }

  // Unauthenticated gate (only on web when not in local offline mode)
  if (!localMode && !user) {
    return <AuthGate onUseLocalDevice={handleEnableLocalMode} />;
  }

  // Surface any fatal Firestore listener error to ErrorBoundary
  if (loadError) {
    throw new Error(loadError);
  }

  const currentSubfolders = folders
    .filter((f) => f.parentId === (selectedFolder?.id || ''))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const currentDocs = documents.filter((d) => d.folderId === (selectedFolder?.id || ''));

  const deleteFolderStats =
    modal?.type === 'deleteFolder'
      ? (() => {
          const desc = collectDescendantFolderIds(modal.folder.id, folders);
          const idSet = new Set([modal.folder.id, ...desc]);
          const docCount = documents.filter((d) => idSet.has(d.folderId)).length;
          return { subCount: desc.length, docCount };
        })()
      : null;

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#F6F8FB] overflow-hidden">
      {/* Hidden .docx file input for Import .docx */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Deep Slate-Navy Top Header matching the screenshot */}
      <WorkspaceHeader
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        userName={localMode ? 'My Device' : user?.displayName || 'Reader'}
        isLocalMode={localMode}
        onBackupLibrary={handleBackupLibrary}
        onSignOut={handleSignOutOrSwitch}
        onNewFolder={() => setModal({ type: 'createFolder', parentId: selectedFolderId })}
        onNewDocument={() =>
          setModal({ type: 'createDoc', folderId: selectedFolderId, fileType: 'docx' })
        }
        onImportDocx={() => triggerImportDocx(selectedFolderId)}
        isEditorOpen={Boolean(activeDoc)}
      />

      {/* Main Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Persistent Sidebar Folder Tree */}
        {!focusMode && (
          <aside className="hidden lg:flex w-72 xl:w-80 flex-col bg-white border-r border-slate-200 shrink-0 no-print">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleSelectFolder('')}
                className="text-xs font-semibold text-slate-600 hover:text-[#131C2B] transition-colors"
              >
                Folders &amp; Sections
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setModal({ type: 'createFolder', parentId: '' })}
                  title="New root folder"
                  aria-label="New root folder"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-[#131C2B] hover:bg-slate-100 transition-colors"
                >
                  <FolderPlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => triggerImportDocx(selectedFolderId)}
                  title="Import .docx"
                  aria-label="Import .docx"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-[#1D5FA7] hover:bg-slate-100 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto thin-scroll px-2 py-2.5">
              {dataLoading ? (
                <div className="space-y-2.5 px-2 py-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div key={n} className="h-7 rounded-md bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : folders.length === 0 && documents.length === 0 ? (
                <div className="px-3 py-6 text-center">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    No folders yet. Load the Literature &amp; Grammar starter structure or create your own.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleLoadStarter()}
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
                  onToggleExpand={toggleExpand}
                  selectedFolderId={selectedFolderId}
                  activeDocId={activeDocId}
                  onSelectFolder={handleSelectFolder}
                  onOpenDocument={handleOpenDocument}
                  onCreateSubfolder={(parentId) =>
                    setModal({ type: 'createFolder', parentId })
                  }
                  onCreateDocument={(folderId, fileType = 'docx') =>
                    setModal({ type: 'createDoc', folderId, fileType })
                  }
                  onImportDocx={triggerImportDocx}
                  onRenameFolder={(folder) => setModal({ type: 'renameFolder', folder })}
                  onMoveFolder={(folder) => setModal({ type: 'moveFolder', folder })}
                  onTogglePinFolder={(folder) => void handlePinFolder(folder)}
                  onDeleteFolder={(folder) => setModal({ type: 'deleteFolder', folder })}
                  onMoveDocument={(docItem) => setModal({ type: 'moveDoc', doc: docItem })}
                  onDeleteDocument={(docItem) => setModal({ type: 'deleteDoc', doc: docItem })}
                  onTogglePinDocument={(docItem) => void handlePinDoc(docItem)}
                  compact
                  showDocuments
                />
              )}
            </div>
          </aside>
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 overflow-y-auto thin-scroll">
          {importing && (
            <div className="bg-[#EBF2FA] border-b border-[#1D5FA7]/20 px-4 py-2 text-xs text-[#1D5FA7] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Opening and converting your .docx document…</span>
            </div>
          )}

          {/* Global Search Results */}
          {searchResults ? (
            <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 pb-24 lg:pb-12 space-y-6">
              <div className="flex items-center justify-between">
                <h1 className="text-lg font-semibold text-[#131C2B] flex items-center gap-2">
                  <Search className="w-4.5 h-4.5 text-slate-400" />
                  <span>Results for “{searchQuery}”</span>
                </h1>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-medium text-[#1D5FA7] hover:underline"
                >
                  Clear search
                </button>
              </div>

              {searchResults.matchedFolders.length === 0 &&
              searchResults.matchedDocs.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                  No folders or documents match your search.
                </div>
              ) : (
                <>
                  {searchResults.matchedFolders.length > 0 && (
                    <section className="space-y-2">
                      <h2 className="text-xs font-semibold text-slate-500">Folders</h2>
                      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                        {searchResults.matchedFolders.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => handleSelectFolder(f.id)}
                            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 text-left"
                          >
                            <FolderIcon className="w-4.5 h-4.5 text-[#D49A2A] shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#131C2B] truncate">
                                {f.name}
                              </p>
                              <p className="text-xs text-slate-400 truncate">
                                {getFolderPath(f.parentId)}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {searchResults.matchedDocs.length > 0 && (
                    <section className="space-y-2">
                      <h2 className="text-xs font-semibold text-slate-500">Documents</h2>
                      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                        {searchResults.matchedDocs.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => handleOpenDocument(d)}
                            className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 text-left"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              {d.fileType === 'docx' ? (
                                <FileText className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
                              ) : (
                                <StickyNote className="w-4.5 h-4.5 text-slate-400 mt-0.5 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#131C2B] truncate">
                                  {d.title}
                                </p>
                                <p className="text-xs text-slate-500 truncate mt-0.5">
                                  {getFolderPath(d.folderId)}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs text-slate-400 shrink-0 tabular-nums">
                              {formatRelativeDate(d.updatedAt)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          ) : activeDoc ? (
            <DocumentEditor
              documentItem={activeDoc}
              folderPathLabel={getFolderPath(activeDoc.folderId)}
              onBack={() => setActiveDocId(null)}
              onSave={handleSaveDocument}
              onMove={(docItem) => setModal({ type: 'moveDoc', doc: docItem })}
              onTogglePin={(docItem) => void handlePinDoc(docItem)}
              onDelete={(docItem) => setModal({ type: 'deleteDoc', doc: docItem })}
              focusMode={focusMode}
              onToggleFocusMode={() => setFocusMode((v) => !v)}
            />
          ) : dataLoading ? (
            <div className="max-w-4xl mx-auto px-6 py-10 space-y-4">
              <div className="h-8 w-56 rounded-lg bg-slate-200/70 animate-pulse" />
              <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            </div>
          ) : activeTab === 'home' ? (
            <HomeView
              folders={folders}
              documents={documents}
              onOpenFolder={handleSelectFolder}
              onOpenDocument={handleOpenDocument}
              onNewFolder={(parentId) => setModal({ type: 'createFolder', parentId })}
              onNewDocument={(folderId, fileType = 'docx') =>
                setModal({ type: 'createDoc', folderId, fileType })
              }
              onImportDocx={triggerImportDocx}
              onLoadStarter={handleLoadStarter}
              seeding={seeding}
              getFolderPath={getFolderPath}
            />
          ) : activeTab === 'tags' ? (
            <TagsView
              documents={documents}
              onOpenDocument={handleOpenDocument}
              getFolderPath={getFolderPath}
            />
          ) : activeTab === 'recent' ? (
            <RecentView
              documents={documents}
              onOpenDocument={handleOpenDocument}
              getFolderPath={getFolderPath}
            />
          ) : (
            /* FOLDERS TAB: Mobile shows the exact clean screenshot folder tree + desktop shows FolderContentsView */
            <>
              {/* Mobile/Tablet direct Folder Tree matching the screenshot */}
              <div className="lg:hidden bg-white min-h-full pb-24">
                {folders.length === 0 && documents.length === 0 ? (
                  <div className="px-4 py-6">
                    <HomeView
                      folders={folders}
                      documents={documents}
                      onOpenFolder={handleSelectFolder}
                      onOpenDocument={handleOpenDocument}
                      onNewFolder={(parentId) => setModal({ type: 'createFolder', parentId })}
                      onNewDocument={(folderId, fileType = 'docx') =>
                        setModal({ type: 'createDoc', folderId, fileType })
                      }
                      onImportDocx={triggerImportDocx}
                      onLoadStarter={handleLoadStarter}
                      seeding={seeding}
                      getFolderPath={getFolderPath}
                    />
                  </div>
                ) : (
                  <div className="px-2 py-3">
                    <div className="flex items-center justify-between px-3 pb-2 mb-1 border-b border-slate-100">
                      <span className="text-xs font-medium text-slate-500">
                        Tap any folder to expand or + to add
                      </span>
                      <button
                        type="button"
                        onClick={() => setModal({ type: 'createFolder', parentId: '' })}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A2538]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Folder</span>
                      </button>
                    </div>
                    <FolderTree
                      folders={folders}
                      documents={documents}
                      expandedIds={expandedIds}
                      onToggleExpand={toggleExpand}
                      selectedFolderId={selectedFolderId}
                      activeDocId={activeDocId}
                      onSelectFolder={(folderId) => {
                        setSelectedFolderId(folderId);
                        toggleExpand(folderId);
                      }}
                      onOpenDocument={handleOpenDocument}
                      onCreateSubfolder={(parentId) =>
                        setModal({ type: 'createFolder', parentId })
                      }
                      onCreateDocument={(folderId, fileType = 'docx') =>
                        setModal({ type: 'createDoc', folderId, fileType })
                      }
                      onImportDocx={triggerImportDocx}
                      onRenameFolder={(folder) => setModal({ type: 'renameFolder', folder })}
                      onMoveFolder={(folder) => setModal({ type: 'moveFolder', folder })}
                      onTogglePinFolder={(folder) => void handlePinFolder(folder)}
                      onDeleteFolder={(folder) => setModal({ type: 'deleteFolder', folder })}
                      onMoveDocument={(docItem) => setModal({ type: 'moveDoc', doc: docItem })}
                      onDeleteDocument={(docItem) => setModal({ type: 'deleteDoc', doc: docItem })}
                      onTogglePinDocument={(docItem) => void handlePinDoc(docItem)}
                      showDocuments
                    />
                  </div>
                )}
              </div>

              {/* Desktop right-pane Folder Contents Browser */}
              <div className="hidden lg:block">
                {folders.length === 0 && documents.length === 0 ? (
                  <HomeView
                    folders={folders}
                    documents={documents}
                    onOpenFolder={handleSelectFolder}
                    onOpenDocument={handleOpenDocument}
                    onNewFolder={(parentId) => setModal({ type: 'createFolder', parentId })}
                    onNewDocument={(folderId, fileType = 'docx') =>
                      setModal({ type: 'createDoc', folderId, fileType })
                    }
                    onImportDocx={triggerImportDocx}
                    onLoadStarter={handleLoadStarter}
                    seeding={seeding}
                    getFolderPath={getFolderPath}
                  />
                ) : (
                  <FolderContentsView
                    folder={selectedFolder}
                    breadcrumbs={selectedFolder ? getBreadcrumbs(selectedFolder.id) : []}
                    subfolders={currentSubfolders}
                    documents={currentDocs}
                    allFolders={folders}
                    allDocuments={documents}
                    onSelectFolder={handleSelectFolder}
                    onOpenDocument={handleOpenDocument}
                    onCreateSubfolder={(parentId) =>
                      setModal({ type: 'createFolder', parentId })
                    }
                    onCreateDocument={(folderId, fileType = 'docx') =>
                      setModal({ type: 'createDoc', folderId, fileType })
                    }
                    onImportDocx={triggerImportDocx}
                    onRenameFolder={(folder) => setModal({ type: 'renameFolder', folder })}
                    onMoveFolder={(folder) => setModal({ type: 'moveFolder', folder })}
                    onDeleteFolder={(folder) => setModal({ type: 'deleteFolder', folder })}
                    onTogglePinFolder={(folder) => void handlePinFolder(folder)}
                    onMoveDocument={(docItem) => setModal({ type: 'moveDoc', doc: docItem })}
                    onDeleteDocument={(docItem) => setModal({ type: 'deleteDoc', doc: docItem })}
                    onTogglePinDocument={(docItem) => void handlePinDoc(docItem)}
                  />
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Fixed Bottom Navigation on mobile/tablet (hidden while typing in active editor) */}
      {!activeDoc && <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />}

      {/* Status Notice Toast */}
      {statusNotice && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#1A2538] text-white text-xs font-medium shadow-lg no-print"
        >
          {statusNotice}
        </div>
      )}

      {/* Modals */}
      {modal?.type === 'createFolder' && (
        <FolderNameModal
          mode="create"
          parentFolderName={modal.parentId ? getFolderPath(modal.parentId) : undefined}
          onSubmit={(name) => handleCreateFolderSubmit(modal.parentId, name)}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'renameFolder' && (
        <FolderNameModal
          mode="rename"
          initialName={modal.folder.name}
          onSubmit={async (name) => {
            if (localMode) {
              await localRenameFolder(modal.folder, name);
            } else {
              await renameFolder(uid!, modal.folder, name);
            }
            showNotice(`Renamed to “${name}”`);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'createDoc' && (
        <CreateDocumentModal
          folders={folders}
          initialFolderId={modal.folderId}
          initialFileType={modal.fileType}
          onSubmit={handleCreateDocumentSubmit}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'moveFolder' && (
        <MoveItemModal
          itemType="folder"
          itemId={modal.folder.id}
          itemName={modal.folder.name}
          currentParentId={modal.folder.parentId}
          folders={folders}
          onMove={async (targetParentId) => {
            if (localMode) {
              await localMoveFolder(modal.folder, targetParentId);
            } else {
              await moveFolder(uid!, modal.folder, targetParentId);
            }
            if (targetParentId) {
              setExpandedIds((prev) => new Set(prev).add(targetParentId));
            }
            showNotice(`Moved “${modal.folder.name}”`);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'moveDoc' && (
        <MoveItemModal
          itemType="document"
          itemId={modal.doc.id}
          itemName={modal.doc.title}
          currentParentId={modal.doc.folderId}
          folders={folders}
          onMove={async (targetFolderId) => {
            if (localMode) {
              await localMoveDocument(modal.doc.id, targetFolderId);
            } else {
              await moveNoteDocument(uid!, modal.doc.id, targetFolderId);
            }
            if (targetFolderId) {
              setExpandedIds((prev) => new Set(prev).add(targetFolderId));
            }
            showNotice(`Moved “${modal.doc.title}”`);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'deleteFolder' && deleteFolderStats && (
        <ConfirmDeleteModal
          title={`Delete “${modal.folder.name}”?`}
          description={
            deleteFolderStats.subCount > 0 || deleteFolderStats.docCount > 0
              ? `This will permanently delete this folder along with ${deleteFolderStats.subCount} subfolder${deleteFolderStats.subCount === 1 ? '' : 's'} and ${deleteFolderStats.docCount} document${deleteFolderStats.docCount === 1 ? '' : 's'} inside it.`
              : 'This empty folder will be permanently deleted.'
          }
          confirmLabel="Delete Folder"
          onConfirm={async () => {
            const targetId = modal.folder.id;
            const deletedIds = new Set([
              targetId,
              ...collectDescendantFolderIds(targetId, folders),
            ]);
            if (localMode) {
              await localDeleteFolderCascade(targetId, folders, documents);
            } else {
              await deleteFolderCascade(uid!, targetId, folders, documents);
            }
            if (deletedIds.has(selectedFolderId)) {
              setSelectedFolderId(modal.folder.parentId || '');
            }
            if (activeDoc && deletedIds.has(activeDoc.folderId)) {
              setActiveDocId(null);
            }
            showNotice('Folder deleted');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'deleteDoc' && (
        <ConfirmDeleteModal
          title={`Delete “${modal.doc.title}”?`}
          description="This document will be permanently removed from your library."
          confirmLabel="Delete Document"
          onConfirm={async () => {
            if (localMode) {
              await localDeleteDocument(modal.doc.id);
            } else {
              await deleteNoteDocument(uid!, modal.doc.id);
            }
            if (activeDocId === modal.doc.id) setActiveDocId(null);
            showNotice('Document deleted');
          }}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
