import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  MARGIN_PRESETS,
  type MarginPresetId,
  type PageMargins,
  type StorageLocationConfig,
} from '../types';
import {
  ensureAndroidStoragePermission,
  pickWebDirectory,
  sanitizePathSegment,
  saveStorageLocationConfig,
  supportsWebDirectoryPicker,
} from '../lib/fileSync';

interface SettingsModalProps {
  storageConfig: StorageLocationConfig;
  pageMargins: PageMargins;
  documentCount: number;
  onChangeStorageConfig: (config: StorageLocationConfig) => void;
  onChangePageMargins: (margins: PageMargins) => void;
  onSyncAllNow: () => Promise<void>;
  onBackupLibrary: () => void;
  onRestoreBackup: (file: File) => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  storageConfig,
  pageMargins,
  documentCount,
  onChangeStorageConfig,
  onChangePageMargins,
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
  const [changingDir, setChangingDir] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const applyPreset = (preset: Exclude<MarginPresetId, 'custom'>) => {
    const p = MARGIN_PRESETS[preset];
    onChangePageMargins({
      preset,
      topBottomPx: p.topBottomPx,
      leftRightPx: p.leftRightPx,
    });
  };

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

          {/* Section 2: Default Page Margins */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#1D5FA7]" />
              <h3 className="text-sm font-semibold text-[#131C2B]">Page Margins</h3>
            </div>
            <p className="text-xs text-slate-500">
              Applies to the editor page, printed pages, and exported <span className="font-mono">.docx</span> files.
            </p>

            <div className="grid grid-cols-3 gap-2">
              {(['narrow', 'normal', 'wide'] as const).map((key) => {
                const preset = MARGIN_PRESETS[key];
                const active = pageMargins.preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    className={`rounded-xl border px-3 py-2.5 text-center transition-colors ${
                      active
                        ? 'border-[#1A2538] bg-[#EEF2F7] text-[#131C2B]'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <p className="text-xs font-semibold">{preset.label}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                      {preset.topBottomPx} / {preset.leftRightPx}px
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="space-y-3 pt-1">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">Top &amp; Bottom</span>
                  <span className="tabular-nums font-semibold text-[#131C2B]">
                    {pageMargins.topBottomPx}px
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={96}
                  step={2}
                  value={pageMargins.topBottomPx}
                  onChange={(e) =>
                    onChangePageMargins({
                      ...pageMargins,
                      preset: 'custom',
                      topBottomPx: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#1A2538]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">Left &amp; Right</span>
                  <span className="tabular-nums font-semibold text-[#131C2B]">
                    {pageMargins.leftRightPx}px
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={96}
                  step={2}
                  value={pageMargins.leftRightPx}
                  onChange={(e) =>
                    onChangePageMargins({
                      ...pageMargins,
                      preset: 'custom',
                      leftRightPx: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#1A2538]"
                />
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
