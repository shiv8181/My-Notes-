import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cloud,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import type { GoogleAccountInfo, StorageLocationConfig } from '../types';
import {
  ensureAndroidStoragePermission,
  pickWebDirectory,
  sanitizePathSegment,
  saveStorageLocationConfig,
  supportsWebDirectoryPicker,
} from '../lib/fileSync';

interface SetupLocationPageProps {
  googleAccount: GoogleAccountInfo | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSwitchAccount: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onComplete: (config: StorageLocationConfig) => Promise<void>;
}

export function SetupLocationPage({
  googleAccount,
  onGoogleSignIn,
  onGoogleSwitchAccount,
  onGoogleSignOut,
  onComplete,
}: SetupLocationPageProps) {
  const isNative = Capacitor.isNativePlatform();
  const canPickWebDir = supportsWebDirectoryPicker();

  const [folderName, setFolderName] = useState('My Notes');
  // Require explicit user choice before entering the app
  const [androidTarget, setAndroidTarget] = useState<'android-documents' | 'android-external' | null>(
    null,
  );
  const [pickedWebConfig, setPickedWebConfig] = useState<StorageLocationConfig | null>(null);
  const [browserStorageSelected, setBrowserStorageSelected] = useState(false);

  const [busy, setBusy] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [authFeedback, setAuthFeedback] = useState<{
    type: 'error' | 'info';
    text: string;
  } | null>(null);

  const cleanName = sanitizePathSegment(folderName) || 'My Notes';

  const hasValidLocation = isNative
    ? androidTarget !== null
    : canPickWebDir
      ? pickedWebConfig !== null || browserStorageSelected
      : browserStorageSelected;

  const handlePickWebFolder = async () => {
    setBusy(true);
    setLocationError(null);
    try {
      const config = await pickWebDirectory();
      setPickedWebConfig(config);
      setFolderName(config.folderName || 'My Notes');
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
      setLocationError(err instanceof Error ? err.message : 'Could not open folder picker.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleAction = async (fn: () => Promise<void>, successText?: string) => {
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      await fn();
      if (successText) {
        setAuthFeedback({ type: 'info', text: successText });
      }
    } catch (err) {
      setAuthFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Google sign-in failed. Please try again.',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleContinue = async () => {
    if (!hasValidLocation) {
      setLocationError('Please choose a storage location first.');
      return;
    }

    setBusy(true);
    setLocationError(null);
    try {
      let config: StorageLocationConfig;
      if (isNative && androidTarget) {
        await ensureAndroidStoragePermission(androidTarget);
        config = {
          mode: androidTarget,
          folderName: cleanName,
          displayLabel:
            androidTarget === 'android-external'
              ? `Internal Storage / ${cleanName}`
              : `Documents / ${cleanName}`,
          setupDone: true,
        };
      } else if (canPickWebDir && pickedWebConfig && !browserStorageSelected) {
        config = {
          ...pickedWebConfig,
          setupDone: true,
        };
      } else {
        config = {
          mode: 'internal',
          folderName: cleanName,
          displayLabel: `Browser Storage / ${cleanName}`,
          setupDone: true,
        };
      }

      saveStorageLocationConfig(config);
      await onComplete(config);
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : 'Could not set up folder.');
    } finally {
      setBusy(false);
    }
  };

  const handleSkipWebSetup = async () => {
    setBusy(true);
    setLocationError(null);
    try {
      const config: StorageLocationConfig = {
        mode: 'internal',
        folderName: cleanName,
        displayLabel: `Browser Storage / ${cleanName}`,
        setupDone: true,
      };
      saveStorageLocationConfig(config);
      await onComplete(config);
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : 'Could not open My Notes.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] flex flex-col">
      {/* Compact brand header */}
      <header className="bg-gradient-to-b from-[#1A2538] to-[#23324A] text-white border-b border-white/10 pt-safe">
        <div className="px-5 h-14 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
            <BookOpen className="w-4.5 h-4.5 text-[#E8B85A]" />
          </div>
          <span className="text-[17px] font-semibold tracking-tight">My Notes</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-7 space-y-6">
          {/* Welcome title */}
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-bold text-[#131C2B] tracking-tight">
              Set up My Notes
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Choose where your <span className="font-mono text-xs">.docx</span> files are saved on this device. Optionally connect your Google account to sync across devices.
            </p>
          </div>

          {/* Step 1: Mandatory Storage Location */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5.5 h-5.5 rounded-full bg-[#1A2538] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <h2 className="text-sm font-semibold text-[#131C2B]">
                  Choose storage location
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-[#C28A20]">Required</span>
            </div>

            {/* Folder name */}
            <div className="space-y-1.5">
              <label
                htmlFor="root-folder-name"
                className="block text-xs font-medium text-slate-600"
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

            {/* Location options */}
            {isNative ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setAndroidTarget('android-documents');
                    setLocationError(null);
                  }}
                  className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                    androidTarget === 'android-documents'
                      ? 'border-[#1A2538] bg-[#F4F7FB]'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Smartphone className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#131C2B] truncate">
                        Documents / {cleanName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Recommended · Easy to find in File Manager
                      </p>
                    </div>
                  </div>
                  {androidTarget === 'android-documents' && (
                    <CheckCircle2 className="w-4.5 h-4.5 text-[#1A2538] shrink-0" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAndroidTarget('android-external');
                    setLocationError(null);
                  }}
                  className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                    androidTarget === 'android-external'
                      ? 'border-[#1A2538] bg-[#F4F7FB]'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <HardDrive className="w-4.5 h-4.5 text-[#C28A20] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#131C2B] truncate">
                        Internal Storage / {cleanName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Saved directly in your main phone storage
                      </p>
                    </div>
                  </div>
                  {androidTarget === 'android-external' && (
                    <CheckCircle2 className="w-4.5 h-4.5 text-[#1A2538] shrink-0" />
                  )}
                </button>
              </div>
            ) : canPickWebDir ? (
              <div className="space-y-2">
                {pickedWebConfig ? (
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[#1A2538] bg-[#F4F7FB]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="w-4.5 h-4.5 text-[#1A2538] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#131C2B] truncate">
                          {pickedWebConfig.displayLabel}
                        </p>
                        <p className="text-xs text-slate-500">Folder selected</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePickWebFolder()}
                      className="text-xs font-semibold text-[#1D5FA7] hover:underline shrink-0"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePickWebFolder()}
                    className="w-full h-11 rounded-xl border border-dashed border-slate-400 hover:border-[#1A2538] hover:bg-slate-50 text-[#131C2B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FolderOpen className="w-4 h-4 text-[#C28A20]" />
                    )}
                    <span>Choose Folder on Device</span>
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setBrowserStorageSelected(true);
                  setLocationError(null);
                }}
                className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                  browserStorageSelected
                    ? 'border-[#1A2538] bg-[#F4F7FB]'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <HardDrive className="w-4.5 h-4.5 text-[#1D5FA7] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#131C2B] truncate">
                      Browser Storage / {cleanName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      This browser doesn&apos;t support direct folder access
                    </p>
                  </div>
                </div>
                {browserStorageSelected && (
                  <CheckCircle2 className="w-4.5 h-4.5 text-[#1A2538] shrink-0" />
                )}
              </button>
            )}

            {locationError && (
              <p
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {locationError}
              </p>
            )}
          </section>

          <hr className="border-slate-100" />

          {/* Step 2: Optional Google Drive Login */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5.5 h-5.5 rounded-full bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-[#1D5FA7]" />
                  <h2 className="text-sm font-semibold text-[#131C2B]">
                    Connect Google Drive
                  </h2>
                </div>
              </div>
              <span className="text-[11px] font-medium text-slate-400">Optional</span>
            </div>

            {!googleAccount ? (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Sign in with Google to automatically back up and sync your notes in a dedicated <strong>My Notes</strong> folder in Google Drive. You can skip this and connect later in Settings.
                </p>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() =>
                    void handleGoogleAction(onGoogleSignIn, 'Google Drive connected.')
                  }
                  className="w-full h-10.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors shadow-xs disabled:opacity-60"
                >
                  {authBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                  ) : (
                    <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                  )}
                  <span>{authBusy ? 'Connecting…' : 'Sign in with Google'}</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#1A2538] text-[#E8B85A] flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#131C2B] truncate">
                      {googleAccount.displayName}
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">
                      {googleAccount.email}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleGoogleAction(onGoogleSwitchAccount)}
                    className="text-[11px] font-semibold text-[#1D5FA7] hover:underline disabled:opacity-50"
                  >
                    Switch
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleGoogleAction(onGoogleSignOut)}
                    aria-label="Sign out of Google account"
                    className="w-7 h-7 rounded-lg hover:bg-white/80 text-slate-500 flex items-center justify-center disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {authFeedback && (
              <p
                role={authFeedback.type === 'error' ? 'alert' : 'status'}
                className={`text-[11px] rounded-lg px-2.5 py-2 leading-relaxed break-words border ${
                  authFeedback.type === 'error'
                    ? 'text-red-700 bg-red-50 border-red-200'
                    : 'text-[#131C2B] bg-[#FBF3DF] border-[#E8B85A]/50'
                }`}
              >
                {authFeedback.text}
              </p>
            )}
          </section>

          {/* Primary enter button */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={!hasValidLocation || busy || authBusy}
              onClick={() => void handleContinue()}
              className="w-full h-11 rounded-xl bg-[#D49A2A] hover:bg-[#C28A20] text-[#131C2B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Continue to My Notes</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
            {!isNative && (
              <button
                type="button"
                disabled={busy || authBusy}
                onClick={() => void handleSkipWebSetup()}
                className="w-full h-9 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#131C2B] hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                Skip for now (use Browser Storage)
              </button>
            )}
            {!hasValidLocation && isNative && (
              <p className="text-[11px] text-slate-400 text-center">
                Select a storage location above to continue
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
