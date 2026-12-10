import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'madakapranaykumar46@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export interface GoogleSignInOutcome {
  user: User | null;
  redirected: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  canTryRedirect: boolean;
}

export interface RedirectResultOutcome {
  user: User | null;
  errorMessage: string | null;
}

let activeSignInPromise: Promise<GoogleSignInOutcome> | null = null;
let redirectResultPromise: Promise<RedirectResultOutcome> | null = null;

export function isSignInPending(): boolean {
  return activeSignInPromise !== null;
}

export function formatAuthError(error: unknown): {
  code: string;
  message: string;
  canTryRedirect: boolean;
} {
  const errObj = error as { code?: string; message?: string } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');

  if (code === 'auth/cancelled-popup-request' || rawMessage.includes('auth/cancelled-popup-request')) {
    return {
      code: 'auth/cancelled-popup-request',
      message:
        'A previous sign-in popup was cancelled or superseded. Please wait for the active window or use Redirect Sign-In.',
      canTryRedirect: true,
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('auth/popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message:
        'The Google sign-in popup was blocked by your browser. Allow popups or continue with Redirect Sign-In.',
      canTryRedirect: true,
    };
  }
  if (code === 'auth/popup-closed-by-user' || rawMessage.includes('auth/popup-closed-by-user')) {
    return {
      code: 'auth/popup-closed-by-user',
      message: 'Sign-in was cancelled before completion. Click Sign in with Google whenever you are ready.',
      canTryRedirect: false,
    };
  }
  if (
    code === 'auth/operation-not-supported-in-this-environment' ||
    rawMessage.includes('auth/operation-not-supported-in-this-environment')
  ) {
    return {
      code: 'auth/operation-not-supported-in-this-environment',
      message: 'Popup sign-in is unsupported in this browser context. Switching to Redirect Sign-In.',
      canTryRedirect: true,
    };
  }
  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: 'This app domain is not yet listed under Firebase Authentication authorized domains.',
      canTryRedirect: false,
    };
  }
  if (code === 'auth/network-request-failed' || rawMessage.includes('auth/network-request-failed')) {
    return {
      code: 'auth/network-request-failed',
      message: 'Network error contacting Google Authentication. Please check your connection and try again.',
      canTryRedirect: false,
    };
  }

  return {
    code: code || 'auth/unknown',
    message: rawMessage || 'Google sign-in failed. Please try again.',
    canTryRedirect: false,
  };
}

export async function consumeGoogleRedirectResult(): Promise<RedirectResultOutcome> {
  if (redirectResultPromise) {
    return redirectResultPromise;
  }

  redirectResultPromise = (async () => {
    try {
      const result = await getRedirectResult(auth);
      return {
        user: result?.user ?? null,
        errorMessage: null,
      };
    } catch (error) {
      const formatted = formatAuthError(error);
      return {
        user: null,
        errorMessage: formatted.message,
      };
    }
  })();

  return redirectResultPromise;
}

export async function signInWithGoogle(options?: {
  preferRedirect?: boolean;
}): Promise<GoogleSignInOutcome> {
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  activeSignInPromise = (async (): Promise<GoogleSignInOutcome> => {
    if (options?.preferRedirect) {
      try {
        await signInWithRedirect(auth, googleProvider);
        return {
          user: null,
          redirected: true,
          errorCode: null,
          errorMessage: null,
          canTryRedirect: false,
        };
      } catch (err) {
        const formatted = formatAuthError(err);
        return {
          user: null,
          redirected: false,
          errorCode: formatted.code,
          errorMessage: formatted.message,
          canTryRedirect: false,
        };
      }
    }

    try {
      const result = await signInWithPopup(auth, googleProvider);
      return {
        user: result.user,
        redirected: false,
        errorCode: null,
        errorMessage: null,
        canTryRedirect: false,
      };
    } catch (err) {
      const formatted = formatAuthError(err);

      // Automatically fall back to redirect when popup mode is explicitly unsupported in this environment
      if (formatted.code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return {
            user: null,
            redirected: true,
            errorCode: null,
            errorMessage: null,
            canTryRedirect: false,
          };
        } catch (redirectErr) {
          const redirectFormatted = formatAuthError(redirectErr);
          return {
            user: null,
            redirected: false,
            errorCode: redirectFormatted.code,
            errorMessage: redirectFormatted.message,
            canTryRedirect: false,
          };
        }
      }

      return {
        user: null,
        redirected: false,
        errorCode: formatted.code,
        errorMessage: formatted.message,
        canTryRedirect: formatted.canTryRedirect,
      };
    }
  })().finally(() => {
    activeSignInPromise = null;
  });

  return activeSignInPromise;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
