import { Capacitor } from '@capacitor/core';
import {
  ErrorCode as NativeGoogleErrorCode,
  GoogleSignIn,
} from '@capawesome/capacitor-google-sign-in';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import type { GoogleAccountInfo } from '../types';
import { auth, DRIVE_SCOPES, googleProvider, WEB_OAUTH_CLIENT_ID } from './firebase';

// Access token is kept STRICTLY in memory — never in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let tokenExpiresAtMs = 0;
let isSigningIn = false;
let isRenewingToken = false;
let nativeInitialized = false;

const TOKEN_TTL_BUFFER_MS = 50 * 60 * 1000; // Refresh proactively after ~50 min

export function isNativeAndroidAuth(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function getWebClientId(): string {
  const envClientId = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim();
  return envClientId || WEB_OAUTH_CLIENT_ID;
}

function toAccountInfo(user: User): GoogleAccountInfo {
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'Google User',
    photoURL: user.photoURL,
  };
}

function cacheAccessToken(token: string): void {
  cachedAccessToken = token;
  tokenExpiresAtMs = Date.now() + TOKEN_TTL_BUFFER_MS;
}

async function ensureNativeGoogleInitialized(): Promise<void> {
  if (nativeInitialized) return;
  const clientId = getWebClientId();
  if (!clientId) {
    throw new Error('Google Web OAuth Client ID is missing from configuration.');
  }
  await GoogleSignIn.initialize({
    clientId,
    scopes: [...DRIVE_SCOPES],
  });
  nativeInitialized = true;
}

function mapNativeAuthError(err: unknown): Error {
  const raw = err as { code?: string; message?: string };
  const code = raw?.code || '';
  const msg = raw?.message || '';

  if (
    code === NativeGoogleErrorCode.SignInCanceled ||
    code === NativeGoogleErrorCode.AuthorizationCanceled
  ) {
    return new Error('Sign-in was cancelled.');
  }
  if (code === NativeGoogleErrorCode.NoCredentialAvailable) {
    return new Error(
      'No Google account found on this device. Add a Google account in Android Settings and try again.',
    );
  }
  if (code === NativeGoogleErrorCode.ProviderConfigurationError) {
    return new Error(
      'Google Sign-In is not configured for this Android APK signature (verify package name, SHA-1/SHA-256, and Web Client ID in Google Cloud Console).',
    );
  }
  if (msg.includes('28444') || msg.includes('10') || msg.includes('DEVELOPER_ERROR')) {
    return new Error(
      'Android OAuth configuration mismatch. Confirm your package name (com.mynotes.litgrammar) and APK SHA-1 fingerprint are registered in Google Cloud Console.',
    );
  }
  return err instanceof Error
    ? err
    : new Error(msg || 'Native Google sign-in failed. Please try again.');
}

function mapWebAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Sign-in was cancelled.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Sign-in popup was blocked. Please allow popups and try again.');
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error('This app domain is not yet authorized for Google Sign-In.');
  }
  return err instanceof Error
    ? err
    : new Error('Google sign-in failed. Please try again.');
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

/**
 * Attempts silent native Google Drive access-token renewal on Android using
 * Android Identity AuthorizationClient (no re-login if user already granted scope).
 * On Web, returns null so the user can reconnect via the browser prompt.
 */
export async function renewDriveAccessToken(): Promise<string | null> {
  if (!isNativeAndroidAuth()) return null;
  if (!auth.currentUser) return null;
  if (isSigningIn || isRenewingToken) return getDriveAccessToken();

  isRenewingToken = true;
  try {
    await ensureNativeGoogleInitialized();
    const { accessToken } = await GoogleSignIn.authorize({
      scopes: [...DRIVE_SCOPES],
    });
    if (!accessToken) return null;
    cacheAccessToken(accessToken);
    return accessToken;
  } catch {
    return null;
  } finally {
    isRenewingToken = false;
  }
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

    if (hasActiveDriveToken()) {
      callbacks.onAccountChange(toAccountInfo(user), true);
      return;
    }

    if (isSigningIn) {
      return;
    }

    // On native Android, silently renew the drive.file access token from Play Services
    // when reopening the app with a persisted Firebase Auth session.
    if (isNativeAndroidAuth() && navigator.onLine) {
      const account = toAccountInfo(user);
      void renewDriveAccessToken().then((renewedToken) => {
        if (auth.currentUser?.uid !== account.uid) return;
        callbacks.onAccountChange(account, Boolean(renewedToken));
      });
      return;
    }

    callbacks.onAccountChange(toAccountInfo(user), false);
  });
}

async function signInNativeAndroid(): Promise<{
  account: GoogleAccountInfo;
  accessToken: string;
}> {
  await ensureNativeGoogleInitialized();

  // Opens native Android Credential Manager Google account picker and requests drive.file scope
  const result = await GoogleSignIn.signIn();
  if (!result?.idToken) {
    throw new Error('Google Sign-In did not return an ID token.');
  }

  let accessToken = result.accessToken;
  if (!accessToken) {
    const authRes = await GoogleSignIn.authorize({
      scopes: [...DRIVE_SCOPES],
    });
    accessToken = authRes.accessToken;
  }

  if (!accessToken) {
    throw new Error('Could not obtain Google Drive permission. Please try again.');
  }

  // Cache token before signInWithCredential so onAuthStateChanged immediately sees it
  cacheAccessToken(accessToken);

  try {
    const credential = GoogleAuthProvider.credential(result.idToken, accessToken);
    const firebaseResult = await signInWithCredential(auth, credential);
    return {
      account: toAccountInfo(firebaseResult.user),
      accessToken,
    };
  } catch (err) {
    clearCachedDriveToken();
    throw err;
  }
}

async function signInWebBrowser(options?: { forceAccountSelect?: boolean }): Promise<{
  account: GoogleAccountInfo;
  accessToken: string;
}> {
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

  cacheAccessToken(credential.accessToken);
  return {
    account: toAccountInfo(result.user),
    accessToken: credential.accessToken,
  };
}

export async function signInToGoogleDrive(
  options?: { forceAccountSelect?: boolean },
): Promise<{ account: GoogleAccountInfo; accessToken: string }> {
  try {
    isSigningIn = true;
    if (isNativeAndroidAuth()) {
      return await signInNativeAndroid();
    }
    return await signInWebBrowser(options);
  } catch (err) {
    throw isNativeAndroidAuth() ? mapNativeAuthError(err) : mapWebAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function switchGoogleAccount(): Promise<{
  account: GoogleAccountInfo;
  accessToken: string;
}> {
  clearCachedDriveToken();
  if (isNativeAndroidAuth()) {
    try {
      await ensureNativeGoogleInitialized();
      // Clearing native credential state forces Android's account picker to show all accounts
      await GoogleSignIn.signOut();
    } catch {
      // Proceed to native picker even if no cached credential state existed
    }
  }
  return signInToGoogleDrive({ forceAccountSelect: true });
}

export async function signOutGoogleDrive(): Promise<void> {
  clearCachedDriveToken();
  if (isNativeAndroidAuth()) {
    try {
      await ensureNativeGoogleInitialized();
      await GoogleSignIn.signOut();
    } catch {
      // Always finish Firebase sign-out even if native credential state was already cleared
    }
  }
  await signOut(auth);
}
