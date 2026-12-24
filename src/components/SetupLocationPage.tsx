import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  BookOpen,
  FolderOpen,
  HardDrive,
  Loader2,
  Smartphone,
} from 'lucide-react';
import type { StorageLocationConfig } from '../types';
import {
  ensureAndroidStoragePermission,
  pickWebDirectory,
  sanitizePathSegment,
  saveStorageLocationConfig,
  supportsWebDirectoryPicker,
} from '../lib/fileSync';

interface SetupLocationPageProps {
  onComplete: (config: StorageLocationConfig, createStarterFolders: boolean) => Promise<void>;
}

export function SetupLocationPage({ onComplete }: SetupLocationPageProps) {
  const isNative = Capacitor.isNativePlatform();
  const canPickWebDir = supportsWebDirectoryPicker();

  const [folderName, setFolderName] = useState('My Notes');
  const [androidTarget, setAndroidTarget] = useState<'android-documents' | 'android-external'>(
    'android-documents',
  );
  const [createStarter, setCreateStarter] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanName = sanitizePathSegment(folderName) || 'My Notes';

  const handleAndroidConfirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await ensureAndroidStoragePermission(androidTarget);
      const config: StorageLocationConfig = {
        mode: androidTarget,
        folderName: cleanName,
        displayLabel:
          androidTarget === 'android-external'
            ? `Internal Storage / ${cleanName}`
            : `Documents / ${cleanName}`,
        setupDone: true,
      };
      saveStorageLocationConfig(config);
      await onComplete(config, createStarter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set up folder.');
    } finally {
      setBusy(false);
    }
  };

  const handlePickWebFolder = async () => {
    setBusy(true);
    setError(null);
    try {
      const config = await pickWebDirectory();
      await onComplete(config, createStarter);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setBusy(false);
        return;
      }
      setError(err instanceof Error ? err.message : 'Could not open folder picker.');
    } finally {
      setBusy(false);
    }
  };

  const handleUseInternal = async () => {
    setBusy(true);
    setError(null);
    try {
      const config: StorageLocationConfig = {
        mode: 'internal',
        folderName: cleanName,
        displayLabel: `App Storage / ${cleanName}`,
        setupDone: true,
      };
      saveStorageLocationConfig(config);
      await onComplete(config, createStarter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initialize storage.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] flex flex-col">
      {/* Navy header matching the app */}
      <header className="bg-gradient-to-b from-[#1A2538] to-[#23324A] text-white border-b border-white/10 pt-safe">
        <div className="px-5 h-14 flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-[#E8B85A] shrink-0" />
          <span className="text-[17px] font-semibold tracking-tight">My Notes</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-7 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-[#FBF3DF] border border-[#E8B85A]/40 flex items-center justify-center">
              <FolderOpen className="w-5 h-5 text-[#C28A20]" />
            </div>
            <h1 className="text-xl font-bold text-[#131C2B] tracking-tight">
              Choose where to save your files
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every folder, subfolder, and <span className="font-mono text-xs">.docx</span> document you create will stay offline inside this location on your device.
            </p>
          </div>

          {/* Root folder name input */}
          <div className="space-y-1.5">
            <label
              htmlFor="root-folder-name"
              className="block text-xs font-semibold text-slate-700"
            >
              Folder name
            </label>
            <input
              id="root-folder-name"
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              maxLength={60}
              placeholder="My Notes"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#1A2538]"
            />
          </div>

          {/* Android storage target selector */}
          {isNative && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Save location</p>
              <button
                type="button"
                onClick={() => setAndroidTarget('android-documents')}
                className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                  androidTarget === 'android-documents'
                    ? 'border-[#1A2538] bg-[#F4F7FB]'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Smartphone className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#131C2B]">
                    Documents / {cleanName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Recommended · Easy to find in File Manager
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAndroidTarget('android-external')}
                className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                  androidTarget === 'android-external'
                    ? 'border-[#1A2538] bg-[#F4F7FB]'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <HardDrive className="w-4.5 h-4.5 text-[#C28A20] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#131C2B]">
                    Internal Storage / {cleanName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Saved directly inside your main phone storage folder
                  </p>
                </div>
              </button>
            </div>
          )}

          {/* Starter folders option */}
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={createStarter}
              onChange={(e) => setCreateStarter(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1A2538] focus:ring-[#1A2538]"
            />
            <span className="text-xs text-slate-600 leading-relaxed">
              Create starter <strong className="text-slate-800">Subjects → English Literature / English Grammar</strong> folders
            </span>
          </label>

          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {/* Primary actions */}
          <div className="space-y-2.5 pt-1">
            {isNative ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAndroidConfirm()}
                  className="w-full h-11 rounded-xl bg-[#D49A2A] hover:bg-[#C28A20] text-[#131C2B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderOpen className="w-4 h-4" />
                  )}
                  <span>Save to This Folder</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUseInternal()}
                  className="w-full h-10 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium transition-colors"
                >
                  Use Private App Storage Instead
                </button>
              </>
            ) : canPickWebDir ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePickWebFolder()}
                  className="w-full h-11 rounded-xl bg-[#D49A2A] hover:bg-[#C28A20] text-[#131C2B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderOpen className="w-4 h-4" />
                  )}
                  <span>Choose Folder on Device</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUseInternal()}
                  className="w-full h-10 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium transition-colors"
                >
                  Use App Storage (Offline)
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUseInternal()}
                className="w-full h-11 rounded-xl bg-[#D49A2A] hover:bg-[#C28A20] text-[#131C2B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FolderOpen className="w-4 h-4" />
                )}
                <span>Start Using {cleanName}</span>
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-400 text-center">
            No login required · Works 100% offline
          </p>
        </div>
      </main>
    </div>
  );
}
