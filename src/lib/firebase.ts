import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';

const configModules = import.meta.glob<{ default: FirebaseOptions }>(
  '../../firebase-applet-config.json',
  { eager: true }
);
const fileConfig = Object.values(configModules)[0]?.default;

const firebaseConfig: FirebaseOptions = fileConfig ?? {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const SCOPES = ['https://www.googleapis.com/auth/drive.appdata'] as const;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Strictly in-memory token cache (never written to localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export class AndroidOAuthUnsupportedError extends Error {
  constructor() {
    super(
      'L’accesso diretto con Google non è supportato dentro l’APK Android. Usa «Salva su Drive / Condividi» o «Importa da Drive / File» qui sotto.'
    );
    this.name = 'AndroidOAuthUnsupportedError';
  }
}

export function isAndroidAppWrapper(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { SfogliaNative?: { fetchUrl?: unknown } };
  if (typeof win.SfogliaNative?.fetchUrl === 'function') return true;
  if (window.location.protocol === 'capacitor:') return true;
  return (
    window.location.hostname === 'localhost' &&
    /Android/i.test(navigator.userAgent || '')
  );
}

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  if (isAndroidAppWrapper()) {
    throw new AndroidOAuthUnsupportedError();
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Impossibile ottenere il token di accesso da Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = () => {
  cachedAccessToken = null;
};

export const logout = async () => {
  cachedAccessToken = null;
  await auth.signOut();
};
