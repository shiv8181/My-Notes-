import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  BookOpen,
  FileText,
  FolderTree,
  Loader2,
  Smartphone,
  Type,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

interface AuthGateProps {
  onUseLocalDevice: () => void;
}

export function AuthGate({ onUseLocalDevice }: AuthGateProps) {
  const isNative = Capacitor.isNativePlatform();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in popup was closed before completing.');
      } else {
        setError('Google sign-in is unavailable here. You can continue on this device offline.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] flex flex-col">
      {/* Top navy bar echoing the main app */}
      <header className="bg-gradient-to-b from-[#1A2538] to-[#23324A] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#E8B85A]" />
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap">
              My Notes
            </span>
          </div>
          <span className="text-xs text-slate-300 whitespace-nowrap">
            Literature &amp; Grammar Workspace
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left editorial introduction */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#131C2B] leading-tight [text-wrap:balance]">
              Organize every literature and grammar note in one calm library.
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
              Build unlimited nested folders and subfolders under Subjects, save rich-text
              notes right beside your Word documents, open and edit{' '}
              <span className="font-mono text-[14px] text-[#1D5FA7]">.docx</span> files,
              and adjust fonts smoothly while studying.
            </p>

            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#FBF3DF] flex items-center justify-center shrink-0">
                  <FolderTree className="w-4.5 h-4.5 text-[#B8801A]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#172133]">
                    Unlimited Folders &amp; Subfolders
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Create sections like English Literature, Literary Terms, Parts of Speech, Voice, and Narration.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#EBF2FA] flex items-center justify-center shrink-0">
                  <FileText className="w-4.5 h-4.5 text-[#1D5FA7]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#172133]">
                    Create, Import &amp; Export .docx Files
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Upload Word documents directly into any folder, edit headings and tables, and download back as .docx.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <Type className="w-4.5 h-4.5 text-slate-700" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#172133]">
                    Focused Formatting Tools
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Increase or decrease font size in one tap, switch reading fonts, highlight key lines, and insert grammar tables.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right sign-in panel */}
          <div className="lg:col-span-5 flex items-center">
            <div className="w-full bg-white border border-slate-200 rounded-2xl p-7 shadow-sm">
              <div className="w-11 h-11 rounded-xl bg-[#1A2538] flex items-center justify-center mb-5">
                <BookOpen className="w-5 h-5 text-[#E8B85A]" />
              </div>

              {isNative ? (
                <>
                  <h2 className="text-xl font-semibold text-[#131C2B]">
                    Open My Notes Offline
                  </h2>
                  <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                    Google popup sign-in is blocked inside Android app WebViews. Your folders, notes, and .docx documents are saved privately right on your device — no internet required.
                  </p>

                  <button
                    onClick={onUseLocalDevice}
                    className="mt-6 w-full h-11 inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] transition-colors"
                  >
                    <Smartphone className="w-4 h-4 text-[#E8B85A]" />
                    Continue on This Device
                  </button>

                  <p className="mt-4 text-xs text-slate-400 text-center">
                    Private on-device storage · Export backup anytime
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-xl font-semibold text-[#131C2B]">
                    Sign in to your library
                  </h2>
                  <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                    Your folders, notes, and .docx documents are stored privately and stay synced across your phone, tablet, and computer.
                  </p>

                  {error && (
                    <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      {error}
                    </div>
                  )}

                  <button
                    onClick={handleSignIn}
                    disabled={signingIn}
                    className="mt-6 w-full h-11 inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] disabled:opacity-60 transition-colors"
                  >
                    {signingIn ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Signing in...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#EA4335"
                            d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.7-5.4 3.7-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12S6.6 21.8 12 21.8c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M3.3 7.3l3.2 2.3C7.4 7.5 9.5 6.1 12 6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.2 12 2.2c-3.8 0-7.1 2.2-8.7 5.1z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 21.8c2.6 0 4.7-.9 6.3-2.3l-2.9-2.4c-.8.5-1.9.9-3.4.9-3.8 0-5.1-2.5-5.4-3.7L3.4 16.7c1.6 3 4.8 5.1 8.6 5.1z"
                          />
                          <path
                            fill="#4285F4"
                            d="M21.6 14.5c0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.4-1.1 2.5-2.1 3.1l2.9 2.4c1.7-1.6 3.4-4 3.4-8.1z"
                          />
                        </svg>
                        Continue with Google
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onUseLocalDevice}
                    className="mt-2.5 w-full h-10 rounded-xl border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors"
                  >
                    Or continue offline on this device
                  </button>

                  <p className="mt-4 text-xs text-slate-400 text-center">
                    Private per-account storage · No public sharing
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
