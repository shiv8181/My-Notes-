import { Capacitor } from '@capacitor/core';
import {
  ErrorCode as NativeGoogleErrorCode,
  GoogleSignIn,
} from '@capawesome/capacitor-google-sign-in';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import type { GoogleAccountInfo } from '../types';
import { auth, DRIVE_SCOPES, googleProvider, WEB_OAUTH_CLIENT_ID } from './firebase';
import { loadMeta, saveMeta } from './localDb';

// Non-sensitive profile metadata only (NO access tokens or ID tokens are ever persisted).
const NATIVE_ACCOUNT_META_KEY = 'native-google-account-profile';

// Access token is kept STRICTLY in memory — never in localStorage, sessionStorage, or IndexedDB.
let cachedAccessToken: string | null = null;
let tokenExpiresAtMs = 0;
let isSigningIn = false;
let isRenewingToken = false;
let nativeInitialized = false;
let nativeAccount: GoogleAccountInfo | null = null;

type AuthChangeCallback = (account: GoogleAccountInfo | null, hasToken: boolean) => void;
const nativeAuthListeners = new Set<AuthChangeCallback>();

const TOKEN_TTL_BUFFER_MS = 50 * 60 * 1000; // Refresh proactively after ~50 min

// Public Web application Client ID from the user's "My Notes" Google Cloud project (1054187628702),
// paired with the Android OAuth client for com.mynotes.litgrammar. Not a secret.
const ANDROID_WEB_CLIENT_ID =
  '1054187628702-4b245rkpeligdn99fcfub2olvavvjvnh.apps.googleusercontent.com';

export function isNativeAndroidAuth(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function getWebClientId(): string {
  const envClientId = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim();
  if (envClientId) return envClientId;
  return isNativeAndroidAuth() ? ANDROID_WEB_CLIENT_ID : WEB_OAUTH_CLIENT_ID;
}

function toAccountInfoFromFirebase(user: User): GoogleAccountInfo {
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'Google User',
    photoURL: user.photoURL,
  };
}

function sanitizeUid(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return cleaned ? `google_${cleaned}` : 'google_user';
}

function cacheAccessToken(token: string): void {
  cachedAccessToken = token;
  tokenExpiresAtMs = Date.now() + TOKEN_TTL_BUFFER_MS;
}

function notifyNativeListeners(account: GoogleAccountInfo | null, hasToken: boolean): void {
  for (const cb of nativeAuthListeners) {
    cb(account, hasToken);
  }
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
  const raw = err as { code?: string; message?: string; errorMessage?: string };
  const code = String(raw?.code || '');
  const msg = String(raw?.message || raw?.errorMessage || (typeof err === 'string' ? err : ''));
  const detail = [code, msg].filter(Boolean).join(' — ');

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
  if (
    code === NativeGoogleErrorCode.ProviderConfigurationError ||
    msg.includes('28444') ||
    msg.includes('DEVELOPER_ERROR') ||
    msg.includes('Account reauth failed') ||
    msg.includes('[16]') ||
    msg.includes('10:')
  ) {
    return new Error(
      `Android Google Sign-In configuration mismatch. Verify package name (com.mynotes.litgrammar), APK SHA-1 fingerprint, and Web Client ID in Google Cloud Console. Details: ${detail || 'unknown'}`,
    );
  }
  return new Error(detail || 'Native Google sign-in failed. Please try again.');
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
 * Silently renews the Google Drive access token on native Android using Google Play
 * Services AuthorizationClient (no UI if the user already granted drive.file).
 * Completely independent of Firebase Auth.
 */
export async function renewDriveAccessToken(): Promise<string | null> {
  if (!isNativeAndroidAuth()) return null;
  if (!nativeAccount) return null;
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
  onAccountChange: AuthChangeCallback;
}): () => void {
  // Native Android: 100% pure native Google Sign-In (zero Firebase Auth dependency)
  if (isNativeAndroidAuth()) {
    nativeAuthListeners.add(callbacks.onAccountChange);

    let cancelled = false;
    void loadMeta<GoogleAccountInfo>(NATIVE_ACCOUNT_META_KEY).then((saved) => {
      if (cancelled) return;
      if (!saved || !saved.uid) {
        nativeAccount = null;
        callbacks.onAccountChange(null, false);
        return;
      }
      nativeAccount = saved;
      // Immediately open the user's partitioned offline library while renewing Drive token in background
      callbacks.onAccountChange(saved, hasActiveDriveToken());

      if (!hasActiveDriveToken() && navigator.onLine) {
        void renewDriveAccessToken().then((renewedToken) => {
          if (cancelled || nativeAccount?.uid !== saved.uid) return;
          if (renewedToken) {
            callbacks.onAccountChange(saved, true);
          }
        });
      }
    });

    return () => {
      cancelled = true;
      nativeAuthListeners.delete(callbacks.onAccountChange);
    };
  }

  // Web / Browser preview: keep existing browser popup flow separate
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      clearCachedDriveToken();
      callbacks.onAccountChange(null, false);
      return;
    }

    if (hasActiveDriveToken()) {
      callbacks.onAccountChange(toAccountInfoFromFirebase(user), true);
      return;
    }

    if (!isSigningIn) {
      callbacks.onAccountChange(toAccountInfoFromFirebase(user), false);
    }
  });
}

async function signInNativeAndroid(): Promise<{
  account: GoogleAccountInfo;
  accessToken: string;
}> {
  await ensureNativeGoogleInitialized();

  // Opens native Android Google account picker and requests drive.file scope
  const result = await GoogleSignIn.signIn();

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

  const account: GoogleAccountInfo = {
    uid: sanitizeUid(result.userId || result.email || 'user'),
    email: result.email || '',
    displayName: result.displayName || result.email || 'Google User',
    photoURL: result.imageUrl || null,
  };

  nativeAccount = account;
  cacheAccessToken(accessToken);
  // Save only non-sensitive display metadata so offline notes stay partitioned across restarts
  await saveMeta<GoogleAccountInfo>(NATIVE_ACCOUNT_META_KEY, account);
  notifyNativeListeners(account, true);

  return { account, accessToken };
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
    account: toAccountInfoFromFirebase(result.user),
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
    nativeAccount = null;
    await saveMeta<GoogleAccountInfo | null>(NATIVE_ACCOUNT_META_KEY, null);
    try {
      await ensureNativeGoogleInitialized();
      await GoogleSignIn.signOut();
    } catch {
      // Always finish sign-out cleanly even if native credential state was already cleared
    }
    notifyNativeListeners(null, false);
    return;
  }
  await signOut(auth);
}
