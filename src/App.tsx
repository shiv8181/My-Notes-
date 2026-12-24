import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ChevronRight,
  FileText,
  Folder as FolderIcon,
  Loader2,
  PanelLeft,
  Plus,
  Search,
  Settings,
} from 'lucide-react';
import { buildDocxBlob, importDocxFile } from './lib/docxService';
import {
  collectLocalDescendantFolderIds,
  copyLocalLibraryToAccount,
  countLocalDeviceItems,
  exportLibraryBackupJson,
  LOCAL_OWNER_ID,
  loadPageMargins,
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
  restoreLibraryFromBackupJson,
  savePageMargins,
  setActiveAccountId,
  subscribeLocalDocuments,
  subscribeLocalFolders,
  subscribeLocalMutations,
  subscribeSyncConflicts,
  subscribeSyncQueueCount,
} from './lib/localDb';
import {
  initDriveAuth,
  signInToGoogleDrive,
  signOutGoogleDrive,
  switchGoogleAccount,
} from './lib/driveAuth';
import {
  loadAccountSyncMeta,
  resolveSyncConflict,
  restoreRevisionToDocument,
  runDriveSync,
} from './lib/driveSyncEngine';
import {
  loadStorageLocationConfig,
  saveDocxToChosenLocation,
  saveStorageLocationConfig,
  syncAllDocumentsToLocation,
} from './lib/fileSync';
import type {
  DocFileType,
  DocumentRevision,
  Folder,
  GoogleAccountInfo,
  NavTab,
  NoteDocument,
  NoteTemplate,
  PageMargins,
  StorageLocationConfig,
  SyncConflict,
  SyncStateSnapshot,
} from './types';
import { ensureDocxExtension, formatRelativeDate } from './lib/sanitize';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SetupLocationPage } from './components/SetupLocationPage';
import { SettingsModal } from './components/SettingsModal';
import { ConflictResolutionModal } from './components/ConflictResolutionModal';
import { SidebarPanel, SlideDrawer } from './components/SlideDrawer';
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

function WorkspaceApp() {
  const [storageConfig, setStorageConfig] = useState<StorageLocationConfig>(() =>
    loadStorageLocationConfig(),
  );
  const [pageMargins, setPageMargins] = useState<PageMargins>(() => loadPageMargins());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [documents, setDocuments] = useState<NoteDocument[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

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

  const [googleAccount, setGoogleAccount] = useState<GoogleAccountInfo | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [conflictModalState, setConflictModalState] = useState<{
    open: boolean;
    tab: 'conflicts' | 'history';
  }>({ open: false, tab: 'conflicts' });
  const [offlineLibraryCount, setOfflineLibraryCount] = useState<{
    folders: number;
    documents: number;
  }>({ folders: 0, documents: 0 });
  const [syncState, setSyncState] = useState<SyncStateSnapshot>({
    status: 'disconnected',
    pendingCount: 0,
    conflictCount: 0,
    lastSyncedAt: null,
    lastError: null,
    quota: null,
    rootFolderUrl: null,
    needsReconnect: false,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingImportFolderRef = useRef<string>('');
  const initializedExpandRef = useRef(false);
  const edgeTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const pageMarginsRef = useRef<PageMargins>(pageMargins);
  const googleAccountRef = useRef<GoogleAccountInfo | null>(googleAccount);
  const syncDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    pageMarginsRef.current = pageMargins;
  }, [pageMargins]);

  useEffect(() => {
    googleAccountRef.current = googleAccount;
  }, [googleAccount]);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  const patchSyncState = useCallback((patch: Partial<SyncStateSnapshot>) => {
    setSyncState((prev) => ({ ...prev, ...patch }));
  }, []);

  const refreshOfflineCount = useCallback(async () => {
    try {
      const counts = await countLocalDeviceItems();
      setOfflineLibraryCount(counts);
    } catch {
      // Ignore transient DB read errors
    }
  }, []);

  const triggerDriveSync = useCallback(
    async (accountOverride?: GoogleAccountInfo | null) => {
      const acct = accountOverride === undefined ? googleAccountRef.current : accountOverride;
      if (!acct) return;
      await runDriveSync(acct, pageMarginsRef.current, patchSyncState);
    },
    [patchSyncState],
  );

  // Google Auth session listener & account-level local DB partitioning
  useEffect(() => {
    void refreshOfflineCount();
    const unsubAuth = initDriveAuth({
      onAccountChange: (account, hasToken) => {
        setGoogleAccount(account);
        const nextOwnerId = account?.uid || LOCAL_OWNER_ID;

        // Reset view selection when switching accounts so items never bleed across accounts
        setSelectedFolderId('');
        setActiveDocId(null);
        initializedExpandRef.current = false;

        void setActiveAccountId(nextOwnerId).then(async () => {
          await refreshOfflineCount();
          if (!account) {
            setSyncState({
              status: 'disconnected',
              pendingCount: 0,
              conflictCount: 0,
              lastSyncedAt: null,
              lastError: null,
              quota: null,
              rootFolderUrl: null,
              needsReconnect: false,
            });
            return;
          }

          const meta = await loadAccountSyncMeta(account.uid);
          patchSyncState({
            lastSyncedAt: meta.lastSyncedAt,
            rootFolderUrl: meta.rootFolderUrl,
            needsReconnect: !hasToken,
            status: !navigator.onLine
              ? 'offline'
              : hasToken
                ? 'syncing'
                : 'disconnected',
          });

          if (hasToken && navigator.onLine) {
            void runDriveSync(account, pageMarginsRef.current, patchSyncState);
          }
        });
      },
    });
    return unsubAuth;
  }, [patchSyncState, refreshOfflineCount]);

  // Offline-only mode: always subscribe to local IndexedDB after folder setup completes
  useEffect(() => {
    if (!storageConfig.setupDone) {
      setDataLoading(false);
      return;
    }

    setDataLoading(true);

    const handleFoldersUpdate = (list: Folder[]) => {
      setFolders(list);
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

    let foldersLoaded = false;
    let docsLoaded = false;
    const markReady = () => {
      if (foldersLoaded && docsLoaded) setDataLoading(false);
    };

    const unsubFolders = subscribeLocalFolders((list) => {
      handleFoldersUpdate(list);
      foldersLoaded = true;
      markReady();
      if (!googleAccountRef.current) {
        void refreshOfflineCount();
      }
    });
    const unsubDocs = subscribeLocalDocuments((list) => {
      setDocuments(list);
      docsLoaded = true;
      markReady();
      if (!googleAccountRef.current) {
        void refreshOfflineCount();
      }
    });
    const unsubQueue = subscribeSyncQueueCount((pendingCount) => {
      setSyncState((prev) => ({ ...prev, pendingCount }));
    });
    const unsubConflicts = subscribeSyncConflicts((list) => {
      setConflicts(list);
      setSyncState((prev) => ({
        ...prev,
        conflictCount: list.length,
        status: list.length > 0 ? 'conflict' : prev.status === 'conflict' ? 'synced' : prev.status,
      }));
    });

    return () => {
      unsubFolders();
      unsubDocs();
      unsubQueue();
      unsubConflicts();
    };
  }, [storageConfig.setupDone, refreshOfflineCount]);

  // Automatic background/foreground sync triggers when a Google account is connected
  useEffect(() => {
    if (!googleAccount) return;

    const handleOnline = () => {
      patchSyncState({ lastError: null });
      void triggerDriveSync(googleAccount);
    };

    const handleOffline = () => {
      setSyncState((prev) => ({
        ...prev,
        status: prev.conflictCount > 0 ? 'conflict' : 'offline',
      }));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void triggerDriveSync(googleAccount);
      }
    };

    const unsubMutations = subscribeLocalMutations(() => {
      if (!navigator.onLine) return;
      if (syncDebounceRef.current) {
        window.clearTimeout(syncDebounceRef.current);
      }
      syncDebounceRef.current = window.setTimeout(() => {
        void triggerDriveSync(googleAccount);
      }, 4000);
    });

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void triggerDriveSync(googleAccount);
      }
    }, 2 * 60 * 1000);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (syncDebounceRef.current) {
        window.clearTimeout(syncDebounceRef.current);
      }
      window.clearInterval(intervalId);
      unsubMutations();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [googleAccount, patchSyncState, triggerDriveSync]);

  const folderById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders],
  );

  const getFolderSegments = useCallback(
    (folderId: string): string[] => {
      const parts: string[] = [];
      let cur = folderId ? folderById.get(folderId) : undefined;
      let guard = 0;
      while (cur && guard < 15) {
        parts.unshift(cur.name);
        cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
        guard++;
      }
      return parts;
    },
    [folderById],
  );

  const getFolderPath = useCallback(
    (folderId: string): string => {
      const parts = getFolderSegments(folderId);
      return parts.length ? parts.join(' / ') : 'Root';
    },
    [getFolderSegments],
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

  const mirrorDocToFolder = useCallback(
    async (
      folderId: string,
      title: string,
      originalFileName: string,
      contentHtml: string,
      fontFamily: string,
      baseFontSize: number,
    ) => {
      if (storageConfig.mode === 'internal') return;
      try {
        const blob = await buildDocxBlob({
          title,
          contentHtml,
          fontFamily,
          baseFontSize,
          margins: pageMargins,
        });
        await saveDocxToChosenLocation(
          storageConfig,
          getFolderSegments(folderId),
          ensureDocxExtension(originalFileName || title),
          blob,
        );
      } catch {
        // Never block offline editing if mirror folder permission was revoked
      }
    },
    [storageConfig, pageMargins, getFolderSegments],
  );

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
      const newDocId = await localCreateDocument(docInput);
      void mirrorDocToFolder(
        targetFolder,
        docInput.title,
        docInput.originalFileName,
        docInput.contentHtml,
        docInput.fontFamily,
        docInput.baseFontSize,
      );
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
    setSeeding(true);
    try {
      const ids = await localSeedStarter();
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
    const siblingCount = folders.filter((f) => f.parentId === parentId).length;
    const newId = await localCreateFolder({ name, parentId, sortOrder: siblingCount });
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
    const docInput = {
      folderId: payload.folderId,
      title: payload.title,
      fileType: 'docx' as const,
      originalFileName: `${payload.title}.docx`,
      contentHtml: payload.template.html,
      tags: payload.template.tags,
      fontFamily: 'Source Serif 4',
      baseFontSize: 16,
    };
    const newId = await localCreateDocument(docInput);
    void mirrorDocToFolder(
      docInput.folderId,
      docInput.title,
      docInput.originalFileName,
      docInput.contentHtml,
      docInput.fontFamily,
      docInput.baseFontSize,
    );
    if (payload.folderId) {
      setExpandedIds((prev) => new Set(prev).add(payload.folderId));
      setSelectedFolderId(payload.folderId);
    }
    setActiveDocId(newId);
    showNotice('Created .docx document');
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
      await localSaveDocument(docId, { ...patch, fileType: 'docx' });
      const targetDoc = documents.find((d) => d.id === docId);
      void mirrorDocToFolder(
        targetDoc?.folderId || '',
        patch.title,
        patch.originalFileName,
        patch.contentHtml,
        patch.fontFamily,
        patch.baseFontSize,
      );
    },
    [documents, mirrorDocToFolder],
  );

  const handlePinFolder = useCallback(async (folder: Folder) => {
    await localTogglePinFolder(folder);
  }, []);

  const handlePinDoc = useCallback(async (docItem: NoteDocument) => {
    await localTogglePinDocument(docItem);
  }, []);

  const handleChangeMargins = useCallback((nextMargins: PageMargins) => {
    setPageMargins(nextMargins);
    savePageMargins(nextMargins);
  }, []);

  const handleSetupComplete = async (
    config: StorageLocationConfig,
    createStarterFolders: boolean,
  ) => {
    saveStorageLocationConfig(config);
    setStorageConfig(config);
    if (createStarterFolders) {
      const ids = await localSeedStarter();
      setExpandedIds(
        new Set([ids.subjectsId, ids.litId, ids.gramId, ids.literaryTermsId, ids.voiceId]),
      );
      setSelectedFolderId(ids.subjectsId);
    }
    showNotice(`All files will save in ${config.displayLabel}`);
  };

  const handleBackupLibrary = () => {
    exportLibraryBackupJson(folders, documents);
    showNotice('Backup file downloaded');
  };

  const handleRestoreBackup = async (file: File) => {
    const res = await restoreLibraryFromBackupJson(file);
    showNotice(`Restored ${res.foldersCount} folders and ${res.documentsCount} documents`);
  };

  const handleSyncAllNow = async () => {
    const result = await syncAllDocumentsToLocation(
      storageConfig,
      folders,
      documents,
      pageMargins,
    );
    showNotice(`Synced ${result.synced} .docx files to ${result.locationLabel}`);
  };

  const handleGoogleSignIn = async () => {
    const { account } = await signInToGoogleDrive();
    setGoogleAccount(account);
    await setActiveAccountId(account.uid);
    await refreshOfflineCount();
    const meta = await loadAccountSyncMeta(account.uid);
    patchSyncState({
      lastSyncedAt: meta.lastSyncedAt,
      rootFolderUrl: meta.rootFolderUrl,
      needsReconnect: false,
      lastError: null,
    });
    await triggerDriveSync(account);
    showNotice(`Connected Google Drive for ${account.email}`);
  };

  const handleGoogleSwitchAccount = async () => {
    const { account } = await switchGoogleAccount();
    setSelectedFolderId('');
    setActiveDocId(null);
    initializedExpandRef.current = false;
    setGoogleAccount(account);
    await setActiveAccountId(account.uid);
    await refreshOfflineCount();
    const meta = await loadAccountSyncMeta(account.uid);
    patchSyncState({
      lastSyncedAt: meta.lastSyncedAt,
      rootFolderUrl: meta.rootFolderUrl,
      needsReconnect: false,
      lastError: null,
    });
    await triggerDriveSync(account);
    showNotice(`Switched to ${account.email}`);
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleDrive();
    setGoogleAccount(null);
    setSelectedFolderId('');
    setActiveDocId(null);
    initializedExpandRef.current = false;
    await setActiveAccountId(LOCAL_OWNER_ID);
    await refreshOfflineCount();
    showNotice('Signed out. Offline notes are still on this device.');
  };

  const handleDriveSyncNow = async () => {
    if (!googleAccount) return;
    await triggerDriveSync(googleAccount);
  };

  const handleCopyOfflineToDrive = async () => {
    if (!googleAccount) return;
    const { foldersCopied, docsCopied } = await copyLocalLibraryToAccount(googleAccount.uid);
    showNotice(`Copied ${foldersCopied} folders and ${docsCopied} .docx notes to Google Drive queue`);
    await triggerDriveSync(googleAccount);
  };

  const handleResolveConflict = async (
    conflict: SyncConflict,
    choice: 'local' | 'remote' | 'both',
  ) => {
    await resolveSyncConflict(conflict, choice);
    if (googleAccount && navigator.onLine) {
      await triggerDriveSync(googleAccount);
    }
  };

  const handleRestoreRevision = async (revision: DocumentRevision) => {
    await restoreRevisionToDocument(revision);
    showNotice('Document restored from version history');
  };

  // First-launch save location setup page (replaces online login gate)
  if (!storageConfig.setupDone) {
    return <SetupLocationPage onComplete={handleSetupComplete} />;
  }

  const currentSubfolders = folders
    .filter((f) => f.parentId === (selectedFolder?.id || ''))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const currentDocs = documents.filter((d) => d.folderId === (selectedFolder?.id || ''));

  const deleteFolderStats =
    modal?.type === 'deleteFolder'
      ? (() => {
          const desc = collectLocalDescendantFolderIds(modal.folder.id, folders);
          const idSet = new Set([modal.folder.id, ...desc]);
          const docCount = documents.filter((d) => idSet.has(d.folderId)).length;
          return { subCount: desc.length, docCount };
        })()
      : null;

  const handleEdgeTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (drawerOpen) return;
    const t = e.touches[0];
    if (!t) return;
    // Start tracking only when touch begins near the left edge
    if (t.clientX <= 36) {
      edgeTouchStartRef.current = { x: t.clientX, y: t.clientY };
    } else {
      edgeTouchStartRef.current = null;
    }
  };

  const handleEdgeTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = edgeTouchStartRef.current;
    edgeTouchStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = Math.abs(t.clientY - start.y);
    if (dx >= 48 && dy < 72) {
      setDrawerOpen(true);
    }
  };

  const sharedSidebarProps = {
    activeTab,
    onSelectTab: handleSelectTab,
    searchQuery,
    onSearchChange: setSearchQuery,
    storageLabel: storageConfig.displayLabel,
    onOpenSettings: () => setSettingsOpen(true),
    onNewFolder: (parentId: string) => setModal({ type: 'createFolder', parentId }),
    onNewDocument: (folderId: string, fileType: DocFileType = 'docx') =>
      setModal({ type: 'createDoc', folderId, fileType }),
    onImportDocx: triggerImportDocx,
    onLoadStarter: () => void handleLoadStarter(),
    seeding,
    dataLoading,
    folders,
    documents,
    expandedIds,
    onToggleExpand: toggleExpand,
    selectedFolderId,
    activeDocId,
    onSelectFolder: handleSelectFolder,
    onOpenDocument: handleOpenDocument,
    onRenameFolder: (folder: Folder) => setModal({ type: 'renameFolder', folder }),
    onMoveFolder: (folder: Folder) => setModal({ type: 'moveFolder', folder }),
    onTogglePinFolder: (folder: Folder) => void handlePinFolder(folder),
    onDeleteFolder: (folder: Folder) => setModal({ type: 'deleteFolder', folder }),
    onMoveDocument: (docItem: NoteDocument) => setModal({ type: 'moveDoc', doc: docItem }),
    onDeleteDocument: (docItem: NoteDocument) => setModal({ type: 'deleteDoc', doc: docItem }),
    onTogglePinDocument: (docItem: NoteDocument) => void handlePinDoc(docItem),
    isEditorOpen: Boolean(activeDoc),
    syncState,
    googleEmail: googleAccount?.email || null,
    onOpenConflicts: () => setConflictModalState({ open: true, tab: 'conflicts' }),
  };

  return (
    <div
      onTouchStart={handleEdgeTouchStart}
      onTouchEnd={handleEdgeTouchEnd}
      className="min-h-screen h-screen flex flex-col bg-[#F6F8FB] overflow-hidden app-shell"
    >
      {/* Hidden .docx file input for Import .docx */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Slide-out Left Drawer (mobile/tablet always + desktop Focus Mode) */}
      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        {...sharedSidebarProps}
      />

      {/* Subtle Left-Edge Pull Tab to discover and open the immersive drawer */}
      {!drawerOpen && (
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Slide open navigation drawer"
          title="Open menu & folders (or swipe from left edge)"
          className={`fixed left-0 top-[44%] -translate-y-1/2 z-30 w-4.5 h-16 rounded-r-full bg-[#1A2538]/18 hover:bg-[#1A2538]/40 active:bg-[#1A2538]/55 backdrop-blur-sm border border-l-0 border-white/40 flex items-center justify-center text-[#1A2538]/75 hover:text-white transition-all shadow-sm no-print ${
            focusMode ? '' : 'lg:hidden'
          }`}
        >
          <ChevronRight className="w-3 h-3" strokeWidth={2.5} />
        </button>
      )}

      {/* Main Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Persistent Sidebar (holds brand, search, nav, quick create, and folder tree) */}
        {!focusMode && (
          <aside className="hidden lg:flex w-72 xl:w-80 flex-col bg-white border-r border-slate-200 shrink-0 no-print">
            <SidebarPanel {...sharedSidebarProps} />
          </aside>
        )}

        {/* Main Content Viewport */}
        <main
          className={`flex-1 min-w-0 overflow-y-auto thin-scroll ${
            activeDoc ? '' : 'pt-safe'
          }`}
        >
          {/* Compact mobile top strip on browse tabs only (no dark navy bar!) */}
          {!activeDoc && !searchResults && (
            <div className="lg:hidden sticky top-0 z-20 bg-[#F6F8FB]/92 backdrop-blur-md border-b border-slate-200/70 px-3 h-12 flex items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Open menu"
                  className="w-8.5 h-8.5 rounded-lg hover:bg-slate-200/70 text-[#1A2538] flex items-center justify-center shrink-0"
                >
                  <PanelLeft className="w-4.5 h-4.5" />
                </button>
                <span className="text-sm font-semibold text-[#131C2B] truncate capitalize">
                  {activeTab === 'folders' ? 'My Notes' : activeTab}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Search notes and folders"
                  className="w-8.5 h-8.5 rounded-lg hover:bg-slate-200/70 text-slate-600 flex items-center justify-center"
                >
                  <Search className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setModal({ type: 'createDoc', folderId: selectedFolderId, fileType: 'docx' })
                  }
                  className="h-8 px-2.5 rounded-lg bg-[#D49A2A] hover:bg-[#C28A20] text-[#131C2B] text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="Settings"
                  className="w-8.5 h-8.5 rounded-lg hover:bg-slate-200/70 text-slate-600 flex items-center justify-center"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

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
                              <FileText className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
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
              folderSegments={getFolderSegments(activeDoc.folderId)}
              storageConfig={storageConfig}
              pageMargins={pageMargins}
              onChangeMargins={handleChangeMargins}
              onBack={() => setActiveDocId(null)}
              onSave={handleSaveDocument}
              onMove={(docItem) => setModal({ type: 'moveDoc', doc: docItem })}
              onTogglePin={(docItem) => void handlePinDoc(docItem)}
              onDelete={(docItem) => setModal({ type: 'deleteDoc', doc: docItem })}
              focusMode={focusMode}
              onToggleFocusMode={() => setFocusMode((v) => !v)}
              onOpenDrawer={() => setDrawerOpen(true)}
              onOpenHistory={() => setConflictModalState({ open: true, tab: 'history' })}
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
            await localRenameFolder(modal.folder, name);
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
            await localMoveFolder(modal.folder, targetParentId);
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
            await localMoveDocument(modal.doc.id, targetFolderId);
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
              ? `This will permanently delete this folder along with ${deleteFolderStats.subCount} subfolder${deleteFolderStats.subCount === 1 ? '' : 's'} and ${deleteFolderStats.docCount} document${deleteFolderStats.docCount === 1 ? '' : 's'} inside it${googleAccount ? ' from this device and Google Drive' : ''}.`
              : `This empty folder will be permanently deleted${googleAccount ? ' from this device and Google Drive' : ''}.`
          }
          confirmLabel="Delete Folder"
          onConfirm={async () => {
            const targetId = modal.folder.id;
            const deletedIds = new Set([
              targetId,
              ...collectLocalDescendantFolderIds(targetId, folders),
            ]);
            await localDeleteFolderCascade(targetId, folders, documents);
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
          description={`This document will be permanently removed from your library${googleAccount ? ' and moved to Trash in Google Drive on the next sync' : ''}.`}
          confirmLabel="Delete Document"
          onConfirm={async () => {
            await localDeleteDocument(modal.doc.id);
            if (activeDocId === modal.doc.id) setActiveDocId(null);
            showNotice('Document deleted');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          storageConfig={storageConfig}
          pageMargins={pageMargins}
          documentCount={documents.length}
          googleAccount={googleAccount}
          syncState={syncState}
          offlineLibraryCount={offlineLibraryCount}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSwitchAccount={handleGoogleSwitchAccount}
          onGoogleSignOut={handleGoogleSignOut}
          onDriveSyncNow={handleDriveSyncNow}
          onOpenConflicts={() => {
            setSettingsOpen(false);
            setConflictModalState({ open: true, tab: 'conflicts' });
          }}
          onCopyOfflineToDrive={handleCopyOfflineToDrive}
          onChangeStorageConfig={(next) => {
            setStorageConfig(next);
            showNotice(`Save folder: ${next.displayLabel}`);
          }}
          onChangePageMargins={handleChangeMargins}
          onSyncAllNow={handleSyncAllNow}
          onBackupLibrary={handleBackupLibrary}
          onRestoreBackup={handleRestoreBackup}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {conflictModalState.open && (
        <ConflictResolutionModal
          conflicts={conflicts}
          initialTab={conflictModalState.tab}
          activeDocId={activeDoc?.id || null}
          activeDocTitle={activeDoc?.title}
          onResolveConflict={handleResolveConflict}
          onRestoreRevision={handleRestoreRevision}
          onClose={() => setConflictModalState((prev) => ({ ...prev, open: false }))}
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
