import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const REDIRECT_PENDING_KEY = 'cekstok_redirect_pending';

export const SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets.readonly',
];

const provider = new GoogleAuthProvider();
for (const scope of SHEETS_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Flag to indicate if we are in the middle of an interactive sign-in flow.
let isSigningIn = false;
// Keep the OAuth access token strictly in memory (never localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

function setRedirectPending(active: boolean): void {
  try {
    if (active) {
      sessionStorage.setItem(REDIRECT_PENDING_KEY, '1');
    } else {
      sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function consumeRedirectPending(): boolean {
  try {
    const val = sessionStorage.getItem(REDIRECT_PENDING_KEY);
    sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    return val === '1';
  } catch {
    return false;
  }
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (redirectNotice?: string) => void
) {
  let active = true;
  let redirectCheckDone = false;
  let redirectErrorNotice: string | undefined;

  const resolveState = (user: User | null) => {
    if (!active) return;
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn && redirectCheckDone) {
      if (!cachedAccessToken) {
        onAuthFailure?.(redirectErrorNotice);
        redirectErrorNotice = undefined;
      }
    }
  };

  // First, check if the page just returned from a Google signInWithRedirect flow (iPhone/mobile).
  void getRedirectResult(auth)
    .then((result) => {
      if (!active) return;
      const wasRedirectPending = consumeRedirectPending();
      if (result) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          cachedAccessToken = credential.accessToken;
          redirectCheckDone = true;
          onAuthSuccess?.(result.user, cachedAccessToken);
          return;
        }
        redirectErrorNotice =
          'Berhasil masuk, tetapi izin akses Google Sheets belum diterima. Silakan coba lagi dan centang izin Google Sheets.';
      } else if (wasRedirectPending) {
        redirectErrorNotice =
          'Safari memblokir sesi kembali dari Google. Di Pengaturan iPhone → Safari, matikan sementara "Cegah Pelacakan Lintas Situs" (Prevent Cross-Site Tracking), atau buka aplikasi menggunakan Chrome.';
      }
    })
    .catch((err: unknown) => {
      consumeRedirectPending();
      if (!active) return;
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      redirectErrorNotice = code
        ? `Gagal menyelesaikan login redirect (${code}). Pastikan tidak menggunakan mode Privat/Incognito.`
        : 'Gagal menyelesaikan login redirect dari Google. Silakan coba lagi.';
    })
    .finally(() => {
      if (!active) return;
      redirectCheckDone = true;
      resolveState(auth.currentUser);
    });

  const unsubscribe = onAuthStateChanged(auth, (user: User | null) => {
    if (!active) return;
    if (!user) {
      cachedAccessToken = null;
    }
    resolveState(user);
  });

  return () => {
    active = false;
    unsubscribe();
  };
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token akses Google Sheets tidak diperoleh saat masuk.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignInRedirect(): Promise<void> {
  isSigningIn = true;
  setRedirectPending(true);
  try {
    await signInWithRedirect(auth, provider);
  } catch (err) {
    setRedirectPending(false);
    isSigningIn = false;
    throw err;
  }
}

export async function getAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  setRedirectPending(false);
  await auth.signOut();
}

export { formatAuthErrorMessage } from '../utils/authHelpers';
