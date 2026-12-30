import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  FileText,
  Folder as FolderIcon,
  Loader2,
  PanelLeft,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { buildDocxBlob, importDocxFile } from './lib/docxService';
import {
  applyDynamicTheme,
  loadThemePreferences,
  saveThemePreferences,
  type AppliedThemeStatus,
  type ThemePreferences,
} from './lib/dynamicTheme';
import {
  collectLocalDescendantFolderIds,
  copyLocalLibraryToAccount,
  countLocalDeviceItems,
  exportLibraryBackupJson,
  getUniqueCopyName,
  hasNameConflict,
  LOCAL_OWNER_ID,
  loadPageMargins,
  localCopyDocument,
  localCopyFolderCascade,
  localCreateDocument,
  localCreateFolder,
  localDeleteDocument,
  localDeleteFolderCascade,
  localMoveDocument,
  localMoveFolder,
  localRenameDocument,
  localRenameFolder,
  localSaveDocument,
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
import { LIMITS, loadHeadingLabels, saveHeadingLabels } from './types';
import type {
  DocFileType,
  DocHeadingItem,
  DocumentRevision,
  Folder,
  GoogleAccountInfo,
  HeadingLabels,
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
import { SlideDrawer } from './components/SlideDrawer';
import { BottomNav } from './components/BottomNav';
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
  PasteNameModal,
  RenameDocumentModal,
} from './components/Dialogs';
import {
  ItemActionSheet,
  type ContextTarget,
} from './components/ItemActionSheet';

type ModalState =
  | null
  | { type: 'createFolder'; parentId: string }
  | { type: 'renameFolder'; folder: Folder }
  | { type: 'renameDoc'; doc: NoteDocument }
  | {
      type: 'pasteName';
      itemType: 'folder' | 'document';
      item: Folder | NoteDocument;
      destFolderId: string;
      suggestedName: string;
      existingNames: string[];
    }
  | { type: 'createDoc'; folderId: string; fileType: DocFileType }
  | { type: 'copyFolder'; folder: Folder }
  | { type: 'copyDoc'; doc: NoteDocument }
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
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('my-notes-theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() => loadThemePreferences());
  const [themeStatus, setThemeStatus] = useState<AppliedThemeStatus>({
    source: 'preset',
    swatch: '#7A4F30',
    wallpaperSupported: false,
  });

  const [folders, setFolders] = useState<Folder[]>([]);
  const [documents, setDocuments] = useState<NoteDocument[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>('folders');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [focusMode, setFocusMode] = useState(false);
  const [docHeadings, setDocHeadings] = useState<DocHeadingItem[]>([]);
  const [activeHeadingPos, setActiveHeadingPos] = useState<number | null>(null);
  const [outlineOpenInDrawer, setOutlineOpenInDrawer] = useState(false);
  const [jumpToHeadingRequest, setJumpToHeadingRequest] = useState<{
    pos: number;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (!activeDocId) {
      setDocHeadings([]);
      setActiveHeadingPos(null);
      setOutlineOpenInDrawer(false);
      setJumpToHeadingRequest(null);
    }
  }, [activeDocId]);

  const handleHeadingsChange = useCallback(
    (headings: DocHeadingItem[], activePos: number | null) => {
      setDocHeadings(headings);
      setActiveHeadingPos(activePos);
    },
    [],
  );

  const [headingLabels, setHeadingLabels] = useState<HeadingLabels>(() => loadHeadingLabels());
  const handleChangeHeadingLabels = useCallback((next: HeadingLabels) => {
    setHeadingLabels(saveHeadingLabels(next));
  }, []);

  const [modal, setModal] = useState<ModalState>(null);
  const [contextTarget, setContextTarget] = useState<ContextTarget | null>(null);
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
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('my-notes-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
    saveThemePreferences(themePrefs);

    let cancelled = false;
    const syncPalette = () => {
      void applyDynamicTheme(darkMode, themePrefs).then((status) => {
        if (!cancelled) setThemeStatus(status);
      });
    };
    syncPalette();

    const onResume = () => {
      if (document.visibilityState === 'visible') syncPalette();
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', syncPalette);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', syncPalette);
    };
  }, [darkMode, themePrefs]);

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
      await localCreateDocument(docInput);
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
      showNotice(`Imported ${parsed.originalFileName}`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not import .docx file.');
    } finally {
      setImporting(false);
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

  const executeCopyPaste = useCallback(
    async (
      itemType: 'folder' | 'document',
      item: Folder | NoteDocument,
      destFolderId: string,
      customName?: string,
    ) => {
      if (itemType === 'document') {
        const docItem = item as NoteDocument;
        const result = await localCopyDocument(
          docItem,
          destFolderId,
          documents,
          customName,
        );
        void mirrorDocToFolder(
          destFolderId,
          result.title,
          result.originalFileName,
          docItem.contentHtml,
          docItem.fontFamily,
          docItem.baseFontSize,
        );
        showNotice(`Copied as “${result.title}”`);
      } else {
        const folderItem = item as Folder;
        const result = await localCopyFolderCascade(
          folderItem,
          destFolderId,
          folders,
          documents,
          customName,
        );
        if (destFolderId) {
          setExpandedIds((prev) => new Set(prev).add(destFolderId));
        }
        showNotice(`Copied as “${result.name}”`);
      }
    },
    [documents, folders, mirrorDocToFolder, showNotice],
  );

  const handleCopyToDestination = useCallback(
    async (
      itemType: 'folder' | 'document',
      item: Folder | NoteDocument,
      destFolderId: string,
    ): Promise<boolean> => {
      try {
        if (itemType === 'document') {
          const docItem = item as NoteDocument;
          const existingNames: string[] = [];
          for (const d of documents) {
            if ((d.folderId || '') !== destFolderId) continue;
            existingNames.push(d.title);
            if (d.originalFileName) {
              existingNames.push(d.originalFileName.replace(/\.docx$/i, '').trim());
            }
          }
          if (hasNameConflict(docItem.title, existingNames)) {
            const suggestedName = getUniqueCopyName(
              docItem.title,
              existingNames,
              LIMITS.DOC_TITLE_MAX,
            );
            setModal({
              type: 'pasteName',
              itemType: 'document',
              item: docItem,
              destFolderId,
              suggestedName,
              existingNames,
            });
            return false;
          }
          await executeCopyPaste('document', docItem, destFolderId);
        } else {
          const folderItem = item as Folder;
          const existingNames = folders
            .filter((f) => (f.parentId || '') === destFolderId)
            .map((f) => f.name);
          if (hasNameConflict(folderItem.name, existingNames)) {
            const suggestedName = getUniqueCopyName(
              folderItem.name,
              existingNames,
              LIMITS.FOLDER_NAME_MAX,
            );
            setModal({
              type: 'pasteName',
              itemType: 'folder',
              item: folderItem,
              destFolderId,
              suggestedName,
              existingNames,
            });
            return false;
          }
          await executeCopyPaste('folder', folderItem, destFolderId);
        }
        return true;
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Could not copy item.');
        return true;
      }
    },
    [folders, documents, executeCopyPaste, showNotice],
  );

  const handleChangeMargins = useCallback((nextMargins: PageMargins) => {
    setPageMargins(nextMargins);
    savePageMargins(nextMargins);
  }, []);

  const handleSetupComplete = async (config: StorageLocationConfig) => {
    saveStorageLocationConfig(config);
    setStorageConfig(config);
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

  // First-launch setup page: mandatory storage location + optional Google Drive sign-in
  if (!storageConfig.setupDone) {
    return (
      <SetupLocationPage
        googleAccount={googleAccount}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSwitchAccount={handleGoogleSwitchAccount}
        onGoogleSignOut={handleGoogleSignOut}
        onComplete={handleSetupComplete}
      />
    );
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
    storageLabel: storageConfig.displayLabel,
    onOpenSettings: () => setSettingsOpen(true),
    darkMode,
    onToggleDarkMode: () => setDarkMode((v) => !v),
    onNewFolder: (parentId: string) => setModal({ type: 'createFolder', parentId }),
    onNewDocument: (folderId: string, fileType: DocFileType = 'docx') =>
      setModal({ type: 'createDoc', folderId, fileType }),
    onImportDocx: triggerImportDocx,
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
    onCopyFolder: (folder: Folder) => setModal({ type: 'copyFolder', folder }),
    onMoveFolder: (folder: Folder) => setModal({ type: 'moveFolder', folder }),
    onTogglePinFolder: (folder: Folder) => void handlePinFolder(folder),
    onDeleteFolder: (folder: Folder) => setModal({ type: 'deleteFolder', folder }),
    onRenameDocument: (docItem: NoteDocument) => setModal({ type: 'renameDoc', doc: docItem }),
    onCopyDocument: (docItem: NoteDocument) => setModal({ type: 'copyDoc', doc: docItem }),
    onMoveDocument: (docItem: NoteDocument) => setModal({ type: 'moveDoc', doc: docItem }),
    onDeleteDocument: (docItem: NoteDocument) => setModal({ type: 'deleteDoc', doc: docItem }),
    onTogglePinDocument: (docItem: NoteDocument) => void handlePinDoc(docItem),
    isEditorOpen: Boolean(activeDoc),
    docHeadings,
    activeHeadingPos,
    headingLabels,
    outlineActive: outlineOpenInDrawer && Boolean(activeDoc),
    onSelectOutlineTab: () => setOutlineOpenInDrawer((prev) => !prev),
    onExitOutlineTab: () => setOutlineOpenInDrawer(false),
    onSelectHeading: (pos: number) =>
      setJumpToHeadingRequest({ pos, nonce: Date.now() }),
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

      {/* Main Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Main Content Viewport */}
        <main
          className={`flex-1 min-w-0 overflow-y-auto thin-scroll ${
            activeDoc ? '' : 'pt-safe'
          }`}
        >
          {importing && (
            <div className="bg-[#EBF2FA] border-b border-[#1D5FA7]/20 px-4 py-2 text-xs text-[#1D5FA7] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Opening and converting your .docx document…</span>
            </div>
          )}

          {/* Main Search Bar with Slide Menu (left) and Settings (right) */}
          {!activeDoc && (
            <div className="max-w-4xl mx-auto px-4 sm:px-8 pt-4 pb-1 flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open menu"
                title="Open menu"
                className="w-10 h-10 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 active:bg-slate-100 text-[#131C2B] flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(19,28,43,0.04)] transition-colors"
              >
                <PanelLeft className="w-4.5 h-4.5" />
              </button>

              <div className="relative flex items-center flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files & folders…"
                  aria-label="Search files and folders"
                  className="w-full h-10 pl-10 pr-9 rounded-xl bg-white border border-slate-200 text-sm text-[#131C2B] placeholder:text-slate-400 shadow-[0_1px_2px_rgba(19,28,43,0.04)] focus:outline-none focus:border-[#1D5FA7]/50 focus:ring-2 focus:ring-[#1D5FA7]/15 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 p-1 rounded-md text-slate-400 hover:text-[#131C2B] hover:bg-slate-100 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Settings"
                title="Settings"
                className="w-10 h-10 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 active:bg-slate-100 text-[#131C2B] flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(19,28,43,0.04)] transition-colors"
              >
                <Settings className="w-4.5 h-4.5" />
              </button>
            </div>
          )}

          {/* Global Search Results */}
          {searchResults ? (
            <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 pb-24 space-y-6">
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
              conflictCount={conflicts.length}
              onOpenConflicts={() => setConflictModalState({ open: true, tab: 'conflicts' })}
              onHeadingsChange={handleHeadingsChange}
              jumpToHeadingRequest={jumpToHeadingRequest}
              headingLabels={headingLabels}
              onChangeHeadingLabels={handleChangeHeadingLabels}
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
              onOpenItemOptions={setContextTarget}
              onNewFolder={(parentId) => setModal({ type: 'createFolder', parentId })}
              onNewDocument={(folderId, fileType = 'docx') =>
                setModal({ type: 'createDoc', folderId, fileType })
              }
              onImportDocx={triggerImportDocx}
              getFolderPath={getFolderPath}
            />
          ) : activeTab === 'tags' ? (
            <TagsView
              documents={documents}
              onOpenDocument={handleOpenDocument}
              onOpenItemOptions={setContextTarget}
              getFolderPath={getFolderPath}
            />
          ) : activeTab === 'recent' ? (
            <RecentView
              documents={documents}
              onOpenDocument={handleOpenDocument}
              onOpenItemOptions={setContextTarget}
              getFolderPath={getFolderPath}
            />
          ) : (
            /* FOLDERS TAB: Unified view matching across phone, tablet, and desktop */
            folders.length === 0 && documents.length === 0 ? (
              <HomeView
                folders={folders}
                documents={documents}
                onOpenFolder={handleSelectFolder}
                onOpenDocument={handleOpenDocument}
                onOpenItemOptions={setContextTarget}
                onNewFolder={(parentId) => setModal({ type: 'createFolder', parentId })}
                onNewDocument={(folderId, fileType = 'docx') =>
                  setModal({ type: 'createDoc', folderId, fileType })
                }
                onImportDocx={triggerImportDocx}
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
                onOpenItemOptions={setContextTarget}
                onCreateSubfolder={(parentId) =>
                  setModal({ type: 'createFolder', parentId })
                }
                onCreateDocument={(folderId, fileType = 'docx') =>
                  setModal({ type: 'createDoc', folderId, fileType })
                }
                onImportDocx={triggerImportDocx}
              />
            )
          )}
        </main>
      </div>

      {/* Fixed Bottom Navigation on mobile/tablet (hidden while typing in active editor) */}
      {!activeDoc && <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />}

      {/* Status Notice Toast */}
      {statusNotice && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#1A2538] text-white text-xs font-medium shadow-lg no-print"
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

      {modal?.type === 'renameDoc' && (
        <RenameDocumentModal
          initialTitle={modal.doc.title}
          onSubmit={async (title) => {
            await localRenameDocument(modal.doc, title);
            showNotice(`Renamed to “${title}”`);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'pasteName' && (
        <PasteNameModal
          itemType={modal.itemType}
          suggestedName={modal.suggestedName}
          destinationLabel={
            modal.destFolderId ? getFolderPath(modal.destFolderId) : 'All Folders'
          }
          existingNames={modal.existingNames}
          onSubmit={async (name) => {
            await executeCopyPaste(modal.itemType, modal.item, modal.destFolderId, name);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {contextTarget && (
        <ItemActionSheet
          target={contextTarget}
          onOpen={() => {
            if (contextTarget.itemType === 'folder') {
              handleSelectFolder(contextTarget.item.id);
            } else {
              handleOpenDocument(contextTarget.item);
            }
          }}
          onRename={() => {
            if (contextTarget.itemType === 'folder') {
              setModal({ type: 'renameFolder', folder: contextTarget.item });
            } else {
              setModal({ type: 'renameDoc', doc: contextTarget.item });
            }
          }}
          onCopy={() => {
            if (contextTarget.itemType === 'folder') {
              setModal({ type: 'copyFolder', folder: contextTarget.item });
            } else {
              setModal({ type: 'copyDoc', doc: contextTarget.item });
            }
          }}
          onMove={() => {
            if (contextTarget.itemType === 'folder') {
              setModal({ type: 'moveFolder', folder: contextTarget.item });
            } else {
              setModal({ type: 'moveDoc', doc: contextTarget.item });
            }
          }}
          onTogglePin={() => {
            if (contextTarget.itemType === 'folder') {
              void handlePinFolder(contextTarget.item);
            } else {
              void handlePinDoc(contextTarget.item);
            }
          }}
          onDelete={() => {
            if (contextTarget.itemType === 'folder') {
              setModal({ type: 'deleteFolder', folder: contextTarget.item });
            } else {
              setModal({ type: 'deleteDoc', doc: contextTarget.item });
            }
          }}
          onClose={() => setContextTarget(null)}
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

      {modal?.type === 'copyFolder' && (
        <MoveItemModal
          mode="copy"
          itemType="folder"
          itemId={modal.folder.id}
          itemName={modal.folder.name}
          currentParentId={modal.folder.parentId}
          folders={folders}
          onMove={(targetParentId) =>
            handleCopyToDestination('folder', modal.folder, targetParentId)
          }
          onClose={() => setModal(null)}
        />
      )}

      {modal?.type === 'copyDoc' && (
        <MoveItemModal
          mode="copy"
          itemType="document"
          itemId={modal.doc.id}
          itemName={modal.doc.title}
          currentParentId={modal.doc.folderId}
          folders={folders}
          onMove={(targetFolderId) =>
            handleCopyToDestination('document', modal.doc, targetFolderId)
          }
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
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((v) => !v)}
          themePrefs={themePrefs}
          themeStatus={themeStatus}
          onChangeThemePrefs={setThemePrefs}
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
