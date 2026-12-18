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

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    hint?: string;
  }) => void;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        hint?: string;
        prompt?: string;
        callback: (resp: GisTokenResponse) => void;
        error_callback?: (err: { type?: string }) => void;
      }) => GisTokenClient;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityGlobal;
  }
}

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
 * Attempts fast 1-click renewal via Google Identity Services (`prompt: 'none'`)
 * when called from a user click/gesture, falling back to Firebase signInWithPopup
 * without forcing the account-picker if interaction is required.
 */
export const renewAccessTokenOnGesture = async (
  loginHint?: string | null
): Promise<{ user: User | null; accessToken: string }> => {
  const hint = loginHint ?? auth.currentUser?.email ?? undefined;
  const oauth2 = window.google?.accounts?.oauth2;
  const clientId = firebaseConfig.oAuthClientId;

  if (oauth2 && clientId && hint) {
    const gisToken = await new Promise<string | null>((resolve) => {
      let settled = false;
      const done = (val: string | null) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      const timeoutId = window.setTimeout(() => done(null), 8000);

      try {
        const client = oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPES.join(' '),
          hint,
          prompt: 'none',
          callback: (resp) => {
            window.clearTimeout(timeoutId);
            if (resp.access_token && !resp.error) {
              const ttlMs = Math.max(
                ((resp.expires_in ?? 3500) - 120) * 1000,
                60_000
              );
              cachedAccessToken = resp.access_token;
              tokenExpiresAt = Date.now() + ttlMs;
              didExplicitLogout = false;
              done(resp.access_token);
            } else {
              done(null);
            }
          },
          error_callback: () => {
            window.clearTimeout(timeoutId);
            done(null);
          },
        });
        client.requestAccessToken({ prompt: 'none', hint });
      } catch {
        window.clearTimeout(timeoutId);
        done(null);
      }
    });

    if (gisToken) {
      return { user: auth.currentUser, accessToken: gisToken };
    }
  }

  const fallback = await googleSignIn({ loginHint: hint });
  if (!fallback) {
    throw new Error('Gagal memperbarui izin akses Google Sheets.');
  }
  return fallback;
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
