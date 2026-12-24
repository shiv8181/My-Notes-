import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import type { GoogleAccountInfo } from '../types';
import { auth, DRIVE_SCOPES, googleProvider } from './firebase';

// Access token is kept STRICTLY in memory — never in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let tokenExpiresAtMs = 0;
let isSigningIn = false;

const TOKEN_TTL_BUFFER_MS = 50 * 60 * 1000; // Refresh proactively after ~50 min

function toAccountInfo(user: User): GoogleAccountInfo {
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'Google User',
    photoURL: user.photoURL,
  };
}

export function getDriveScopes(): readonly string[] {
  return DRIVE_SCOPES;
}

export function getDriveAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() >= tokenExpiresAtMs) {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedDriveToken(): void {
  cachedAccessToken = null;
  tokenExpiresAtMs = 0;
}

export function hasActiveDriveToken(): boolean {
  return getDriveAccessToken() !== null;
}

export function initDriveAuth(callbacks: {
  onAccountChange: (account: GoogleAccountInfo | null, hasToken: boolean) => void;
}): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      clearCachedDriveToken();
      callbacks.onAccountChange(null, false);
      return;
    }
    if (!isSigningIn && !getDriveAccessToken()) {
      // User session persisted via Firebase Auth, but the short-lived Drive access
      // token is not kept in browser storage; prompt one-tap reconnect when online.
      callbacks.onAccountChange(toAccountInfo(user), false);
      return;
    }
    callbacks.onAccountChange(toAccountInfo(user), hasActiveDriveToken());
  });
}

export async function signInToGoogleDrive(
  options?: { forceAccountSelect?: boolean },
): Promise<{ account: GoogleAccountInfo; accessToken: string }> {
  try {
    isSigningIn = true;
    const provider = options?.forceAccountSelect
      ? (() => {
          const p = new GoogleAuthProvider();
          for (const scope of DRIVE_SCOPES) {
            p.addScope(scope);
          }
          p.setCustomParameters({ prompt: 'select_account' });
          return p;
        })()
      : googleProvider;

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive permission. Please try again.');
    }

    cachedAccessToken = credential.accessToken;
    tokenExpiresAtMs = Date.now() + TOKEN_TTL_BUFFER_MS;
    return {
      account: toAccountInfo(result.user),
      accessToken: cachedAccessToken,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Sign-in was cancelled.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Sign-in popup was blocked. Please allow popups and try again.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error('This app domain is not yet authorized for Google Sign-In.');
    }
    throw err instanceof Error
      ? err
      : new Error('Google sign-in failed. Please try again.');
  } finally {
    isSigningIn = false;
  }
}

export async function switchGoogleAccount(): Promise<{
  account: GoogleAccountInfo;
  accessToken: string;
}> {
  clearCachedDriveToken();
  return signInToGoogleDrive({ forceAccountSelect: true });
}

export async function signOutGoogleDrive(): Promise<void> {
  clearCachedDriveToken();
  await signOut(auth);
}
