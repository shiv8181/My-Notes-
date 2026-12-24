import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  Moon,
  Palette,
  RefreshCw,
  Smartphone,
  Sun,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  GoogleAccountInfo,
  StorageLocationConfig,
  SyncStateSnapshot,
} from '../types';
import {
  ACCENT_PRESETS,
  type AccentPresetId,
  type AppliedThemeStatus,
  type ThemePreferences,
} from '../lib/dynamicTheme';
import {
  ensureAndroidStoragePermission,
  pickWebDirectory,
  sanitizePathSegment,
  saveStorageLocationConfig,
  supportsWebDirectoryPicker,
} from '../lib/fileSync';

interface SettingsModalProps {
  storageConfig: StorageLocationConfig;
  documentCount: number;
  googleAccount: GoogleAccountInfo | null;
  syncState: SyncStateSnapshot;
  offlineLibraryCount: { folders: number; documents: number };
  onGoogleSignIn: () => Promise<void>;
  onGoogleSwitchAccount: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onDriveSyncNow: () => Promise<void>;
  onOpenConflicts: () => void;
  onCopyOfflineToDrive: () => Promise<void>;
  onChangeStorageConfig: (config: StorageLocationConfig) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  themePrefs: ThemePreferences;
  themeStatus: AppliedThemeStatus;
  onChangeThemePrefs: (prefs: ThemePreferences) => void;
  onSyncAllNow: () => Promise<void>;
  onBackupLibrary: () => void;
  onRestoreBackup: (file: File) => Promise<void>;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function SettingsModal({
  storageConfig,
  documentCount,
  googleAccount,
  syncState,
  offlineLibraryCount,
  onGoogleSignIn,
  onGoogleSwitchAccount,
  onGoogleSignOut,
  onDriveSyncNow,
  onOpenConflicts,
  onCopyOfflineToDrive,
  onChangeStorageConfig,
  darkMode,
  onToggleDarkMode,
  themePrefs,
  themeStatus,
  onChangeThemePrefs,
  onSyncAllNow,
  onBackupLibrary,
  onRestoreBackup,
  onClose,
}: SettingsModalProps) {
  const isNative = Capacitor.isNativePlatform();
  const canPickWebDir = supportsWebDirectoryPicker();
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const [folderNameInput, setFolderNameInput] = useState(storageConfig.folderName || 'My Notes');
  const [syncing, setSyncing] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [copyingOffline, setCopyingOffline] = useState(false);
  const [changingDir, setChangingDir] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [driveFeedback, setDriveFeedback] = useState<{
    type: 'error' | 'info';
    text: string;
  } | null>(null);

  const handleGoogleAction = async (fn: () => Promise<void>, successMsg?: string) => {
    setDriveBusy(true);
    setFeedback(null);
    setDriveFeedback(null);
    try {
      await fn();
      if (successMsg) setDriveFeedback({ type: 'info', text: successMsg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive action failed.';
      setDriveFeedback({ type: 'error', text: msg });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleCopyOffline = async () => {
    setCopyingOffline(true);
    setFeedback(null);
    try {
      await onCopyOfflineToDrive();
      setFeedback('Offline notes copied to your Google Drive account and queued to sync.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not copy offline notes.');
    } finally {
      setCopyingOffline(false);
    }
  };

  const statusMeta: Record<
    SyncStateSnapshot['status'],
    { label: string; colorClass: string; dotClass: string }
  > = {
    synced: { label: 'Synced', colorClass: 'text-emerald-700', dotClass: 'bg-emerald-500' },
    syncing: { label: 'Syncing…', colorClass: 'text-[#1D5FA7]', dotClass: 'bg-[#1D5FA7] animate-pulse' },
    offline: { label: 'Offline', colorClass: 'text-slate-600', dotClass: 'bg-slate-400' },
    error: { label: 'Error', colorClass: 'text-red-700', dotClass: 'bg-red-500' },
    conflict: {
      label: `Conflict (${syncState.conflictCount})`,
      colorClass: 'text-amber-800',
      dotClass: 'bg-amber-500',
    },
    disconnected: { label: 'Not connected', colorClass: 'text-slate-500', dotClass: 'bg-slate-300' },
  };
  const currentStatus = statusMeta[syncState.status];
  const quotaPct =
    syncState.quota && syncState.quota.limitBytes > 0
      ? Math.min(100, Math.round((syncState.quota.usageBytes / syncState.quota.limitBytes) * 100))
      : 0;

  const handleAndroidTarget = async (mode: 'android-documents' | 'android-external' | 'internal') => {
    setChangingDir(true);
    setFeedback(null);
    try {
      const cleanName = sanitizePathSegment(folderNameInput) || 'My Notes';
      if (mode !== 'internal') {
        await ensureAndroidStoragePermission(mode);
      }
      const next: StorageLocationConfig = {
        mode,
        folderName: cleanName,
        displayLabel:
          mode === 'android-external'
            ? `Internal Storage / ${cleanName}`
            : mode === 'android-documents'
              ? `Documents / ${cleanName}`
              : `App Storage / ${cleanName}`,
        setupDone: true,
      };
      saveStorageLocationConfig(next);
      onChangeStorageConfig(next);
      setFeedback(`Save location updated to ${next.displayLabel}`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not update folder.');
    } finally {
      setChangingDir(false);
    }
  };

  const handlePickWebDir = async () => {
    setChangingDir(true);
    setFeedback(null);
    try {
      const next = await pickWebDirectory();
      setFolderNameInput(next.folderName);
      onChangeStorageConfig(next);
      setFeedback(`Save location updated to ${next.displayLabel}`);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setFeedback(err instanceof Error ? err.message : 'Could not choose folder.');
      }
    } finally {
      setChangingDir(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      await onSyncAllNow();
      setFeedback('All .docx files synced to your folder.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleRestoreChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    setFeedback(null);
    try {
      await onRestoreBackup(file);
      setFeedback('Backup restored successfully.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoring(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="w-full max-w-lg max-h-[90vh] bg-white rounded-2xl shadow-xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#131C2B]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-6">
          {/* Section 0: Google Drive Cloud Sync */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {syncState.status === 'offline' ? (
                  <CloudOff className="w-4 h-4 text-slate-400" />
                ) : (
                  <Cloud className="w-4 h-4 text-[#1D5FA7]" />
                )}
                <h3 className="text-sm font-semibold text-[#131C2B]">
                  Google Drive &amp; Cloud Sync
                </h3>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${currentStatus.colorClass}`}
              >
                <span className={`w-2 h-2 rounded-full ${currentStatus.dotClass}`} />
                {currentStatus.label}
              </span>
            </div>

            {!googleAccount ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Sign in with Google to automatically back up and sync your folders, notes, and <span className="font-mono">.docx</span> files inside a dedicated <strong>My Notes</strong> folder in your own Google Drive. Offline editing always works without internet.
                </p>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => void handleGoogleAction(onGoogleSignIn, 'Connected to Google Drive.')}
                  className="w-full h-10 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors shadow-xs disabled:opacity-60"
                >
                  {driveBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                  ) : (
                    <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                  )}
                  <span>{driveBusy ? 'Connecting…' : 'Sign in with Google'}</span>
                </button>
                {driveFeedback && (
                  <p
                    role={driveFeedback.type === 'error' ? 'alert' : 'status'}
                    className={`text-[11px] rounded-lg px-2.5 py-2 leading-relaxed break-words border ${
                      driveFeedback.type === 'error'
                        ? 'text-red-700 bg-red-50 border-red-200'
                        : 'text-[#131C2B] bg-[#FBF3DF] border-[#E8B85A]/50'
                    }`}
                  >
                    {driveFeedback.text}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#1A2538] text-[#E8B85A] flex items-center justify-center shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#131C2B] truncate">
                        {googleAccount.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {googleAccount.email}
                      </p>
                    </div>
                  </div>
                  {syncState.rootFolderUrl && (
                    <a
                      href={syncState.rootFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open My Notes folder in Google Drive"
                      className="text-[11px] font-medium text-[#1D5FA7] hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Drive</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {/* Sync metadata row */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {syncState.lastSyncedAt
                      ? `Last synced: ${new Date(syncState.lastSyncedAt).toLocaleString()}`
                      : 'Not synced yet'}
                  </span>
                  {syncState.pendingCount > 0 && (
                    <span className="font-semibold text-[#C28A20] tabular-nums">
                      {syncState.pendingCount} pending
                    </span>
                  )}
                </div>

                {/* Drive storage bar */}
                {syncState.quota && syncState.quota.limitBytes > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Drive storage</span>
                      <span className="tabular-nums">
                        {formatBytes(syncState.quota.usageBytes)} / {formatBytes(syncState.quota.limitBytes)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1D5FA7]"
                        style={{ width: `${quotaPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {(syncState.lastError || driveFeedback) && (
                  <p
                    role={syncState.lastError || driveFeedback?.type === 'error' ? 'alert' : 'status'}
                    className={`text-[11px] rounded-lg px-2.5 py-2 leading-relaxed break-words border ${
                      syncState.lastError || driveFeedback?.type === 'error'
                        ? 'text-red-700 bg-red-50 border-red-200'
                        : 'text-[#131C2B] bg-[#FBF3DF] border-[#E8B85A]/50'
                    }`}
                  >
                    {driveFeedback?.text || syncState.lastError}
                  </p>
                )}

                {syncState.conflictCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenConflicts();
                    }}
                    className="w-full h-8.5 rounded-lg bg-amber-100 hover:bg-amber-200/80 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Resolve {syncState.conflictCount} Conflict{syncState.conflictCount === 1 ? '' : 's'}</span>
                  </button>
                )}

                {syncState.needsReconnect && (
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={() =>
                      void handleGoogleAction(onGoogleSignIn, 'Reconnected to Google Drive.')
                    }
                    className="w-full h-8.5 rounded-lg bg-[#1A2538] hover:bg-[#23324A] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reconnect Google Drive</span>
                  </button>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={driveBusy || syncState.status === 'syncing'}
                    onClick={() => void handleGoogleAction(onDriveSyncNow)}
                    className="h-8.5 px-2 rounded-lg bg-[#1D5FA7] hover:bg-[#184E8A] text-white text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    {syncState.status === 'syncing' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>Sync Now</span>
                  </button>
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={() =>
                      void handleGoogleAction(onGoogleSwitchAccount, 'Switched Google account.')
                    }
                    className="h-8.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold"
                  >
                    Switch
                  </button>
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={() =>
                      void handleGoogleAction(onGoogleSignOut, 'Signed out. Offline notes are still safe.')
                    }
                    className="h-8.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-red-50 text-red-600 text-[11px] font-semibold flex items-center justify-center gap-1"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Sign Out</span>
                  </button>
                </div>

                {(offlineLibraryCount.folders > 0 || offlineLibraryCount.documents > 0) && (
                  <button
                    type="button"
                    disabled={copyingOffline}
                    onClick={() => void handleCopyOffline()}
                    className="w-full h-8.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {copyingOffline ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-[#1D5FA7]" />
                    )}
                    <span>
                      Copy {offlineLibraryCount.documents} offline .docx notes to this account
                    </span>
                  </button>
                )}
              </div>
            )}
          </section>

          <hr className="border-slate-100" />

          {/* Section 1: Save Location */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#C28A20]" />
              <h3 className="text-sm font-semibold text-[#131C2B]">Save Location (Offline)</h3>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">Current folder</p>
                <p className="text-sm font-semibold text-[#131C2B] truncate">
                  {storageConfig.displayLabel}
                </p>
              </div>
              <span className="text-[11px] font-medium text-slate-500 shrink-0 tabular-nums">
                {documentCount} .docx
              </span>
            </div>

            {isNative ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={folderNameInput}
                  onChange={(e) => setFolderNameInput(e.target.value)}
                  maxLength={60}
                  placeholder="My Notes"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#1A2538]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={changingDir}
                    onClick={() => void handleAndroidTarget('android-documents')}
                    className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      storageConfig.mode === 'android-documents'
                        ? 'border-[#1A2538] bg-[#EEF2F7] text-[#131C2B]'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Documents Folder</span>
                  </button>
                  <button
                    type="button"
                    disabled={changingDir}
                    onClick={() => void handleAndroidTarget('android-external')}
                    className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      storageConfig.mode === 'android-external'
                        ? 'border-[#1A2538] bg-[#EEF2F7] text-[#131C2B]'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>Internal Storage</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {canPickWebDir && (
                  <button
                    type="button"
                    disabled={changingDir}
                    onClick={() => void handlePickWebDir()}
                    className="h-9 px-3.5 rounded-lg bg-[#1A2538] hover:bg-[#23324A] text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Change Folder</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={changingDir}
                  onClick={() => void handleAndroidTarget('internal')}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium"
                >
                  Use App Storage
                </button>
              </div>
            )}

            {(isNative || storageConfig.mode === 'directory-picker') && (
              <button
                type="button"
                disabled={syncing || documentCount === 0}
                onClick={() => void handleSync()}
                className="w-full h-9 rounded-lg border border-[#1D5FA7]/30 bg-[#EBF2FA] hover:bg-[#DCE8F6] text-[#1D5FA7] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Sync All .docx Files to Folder Now</span>
              </button>
            )}
          </section>

          <hr className="border-slate-100" />

          {/* Section 2: Appearance & Dynamic Accent Color */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#1D5FA7]" />
                <h3 className="text-sm font-semibold text-[#131C2B]">
                  Appearance &amp; Accent Color
                </h3>
              </div>
              {themeStatus.source === 'wallpaper' && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1D5FA7]">
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/15"
                    style={{ backgroundColor: themeStatus.swatch }}
                  />
                  Wallpaper active
                </span>
              )}
            </div>

            {/* Dark Mode toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {darkMode ? (
                  <Moon className="w-4 h-4 text-[#C28A20] shrink-0" />
                ) : (
                  <Sun className="w-4 h-4 text-[#C28A20] shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#131C2B]">Dark Mode</p>
                  <p className="text-[11px] text-slate-500">
                    Document paper stays soft ivory for clear reading
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={darkMode}
                aria-label="Toggle dark mode"
                onClick={onToggleDarkMode}
                className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 ${
                  darkMode ? 'bg-[#1D5FA7]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                    darkMode ? 'translate-x-4.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Android 12+ Wallpaper Dynamic Color toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Smartphone className="w-4 h-4 text-[#1D5FA7] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#131C2B]">
                    Match Phone Wallpaper
                  </p>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    {isNative
                      ? themeStatus.wallpaperSupported
                        ? 'Auto-matches your Android Material You wallpaper colors.'
                        : 'Requires Android 12 or newer; uses selected accent below.'
                      : 'Auto-matches wallpaper colors on the Android 12+ app; uses selected accent in browsers.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={themePrefs.useWallpaperAccent}
                aria-label="Match phone wallpaper colors"
                onClick={() =>
                  onChangeThemePrefs({
                    ...themePrefs,
                    useWallpaperAccent: !themePrefs.useWallpaperAccent,
                  })
                }
                className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 ${
                  themePrefs.useWallpaperAccent ? 'bg-[#1D5FA7]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                    themePrefs.useWallpaperAccent ? 'translate-x-4.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Manual accent swatches */}
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-slate-500">
                {themeStatus.source === 'wallpaper'
                  ? 'Fallback accent color (when wallpaper colors are turned off)'
                  : 'Accent color'}
              </p>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {(Object.keys(ACCENT_PRESETS) as AccentPresetId[]).map((presetId) => {
                  const preset = ACCENT_PRESETS[presetId];
                  const selected =
                    themePrefs.accentPreset === presetId && themeStatus.source !== 'wallpaper';
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() =>
                        onChangeThemePrefs({
                          ...themePrefs,
                          useWallpaperAccent: false,
                          accentPreset: presetId,
                        })
                      }
                      title={preset.label}
                      aria-label={`${preset.label} accent color`}
                      aria-pressed={selected}
                      className={`flex flex-col items-center gap-1 rounded-xl border px-1.5 py-2 transition-colors ${
                        selected
                          ? 'border-[#1A2538] bg-[#EEF2F7]'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-full border border-slate-400/50 flex items-center justify-center shrink-0"
                        style={{ backgroundColor: preset.swatch }}
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-white drop-shadow-xs" />}
                      </span>
                      <span className="text-[10px] font-medium text-slate-700 leading-tight text-center">
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <hr className="border-slate-100" />

          {/* Section 3: Backup & Restore */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[#131C2B]">Backup &amp; Restore</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onBackupLibrary}
                className="h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Backup (.json)</span>
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => restoreInputRef.current?.click()}
                className="h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {restoring ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>Import Backup (.json)</span>
              </button>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleRestoreChange}
              />
            </div>
          </section>

          {feedback && (
            <p className="text-xs font-medium text-[#131C2B] bg-[#FBF3DF] border border-[#E8B85A]/50 rounded-lg px-3 py-2">
              {feedback}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-[#1A2538] hover:bg-[#23324A] text-white text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
