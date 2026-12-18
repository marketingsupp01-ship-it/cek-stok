import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

let isSigningIn = false;
let didExplicitLogout = false;
// Access token is cached strictly in memory (never localStorage/sessionStorage).
let cachedAccessToken: string | null = null;
let tokenExpiresAt = 0;

function createGoogleProvider(
  loginHint?: string | null,
  forceAccountPicker = false
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }

  const effectiveHint = loginHint ?? auth.currentUser?.email ?? null;
  if (forceAccountPicker || didExplicitLogout) {
    provider.setCustomParameters({ prompt: 'select_account' });
  } else if (effectiveHint) {
    provider.setCustomParameters({ login_hint: effectiveHint });
  }

  return provider;
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (knownEmail: string | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        tokenExpiresAt = 0;
        onAuthFailure?.(user.email ?? null);
      }
    } else {
      cachedAccessToken = null;
      tokenExpiresAt = 0;
      onAuthFailure?.(null);
    }
  });
};

export const googleSignIn = async (options?: {
  loginHint?: string | null;
  forceAccountPicker?: boolean;
}): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const provider = createGoogleProvider(
      options?.loginHint,
      Boolean(options?.forceAccountPicker)
    );
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan token akses Google Sheets.');
    }
    cachedAccessToken = credential.accessToken;
    tokenExpiresAt = Date.now() + 55 * 60 * 1000;
    didExplicitLogout = false;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

/**
 * Renews Google Sheets access via Firebase Auth popup (using firebaseapp.com authDomain,
 * avoiding direct GIS JavaScript origin_mismatch errors) with login_hint pre-filled
 * so the user does not have to re-select their account.
 */
export const renewAccessTokenOnGesture = async (
  loginHint?: string | null
): Promise<{ user: User | null; accessToken: string }> => {
  const hint = loginHint ?? auth.currentUser?.email ?? null;
  const renewed = await googleSignIn({ loginHint: hint });
  if (!renewed) {
    throw new Error('Gagal memperbarui izin akses Google Sheets.');
  }
  return renewed;
};

export const isTokenExpiringSoon = (): boolean => {
  if (!cachedAccessToken || tokenExpiresAt <= 0) return true;
  return Date.now() >= tokenExpiresAt - 2 * 60 * 1000;
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearCachedToken = () => {
  cachedAccessToken = null;
  tokenExpiresAt = 0;
};

export const logout = async () => {
  didExplicitLogout = true;
  await auth.signOut();
  cachedAccessToken = null;
  tokenExpiresAt = 0;
};
