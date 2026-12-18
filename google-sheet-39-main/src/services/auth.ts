import {
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import { auth } from './firebase';

export { auth };

const sheetsProvider = new GoogleAuthProvider();
sheetsProvider.addScope('https://www.googleapis.com/auth/spreadsheets');
sheetsProvider.setCustomParameters({
  prompt: 'select_account',
});

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export class AuthDomainError extends Error {
  code: string;
  domain: string;
  constructor(domain: string, code: string = 'auth/unauthorized-domain') {
    super(`ডোমেইন ${domain} Firebase-এ অনুমোদিত নয়।`);
    this.name = 'AuthDomainError';
    this.code = code;
    this.domain = domain;
  }
}

const STORAGE_KEY = 'custom_google_access_token';

export const getSavedManualToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
};

export const saveManualToken = (token: string) => {
  cachedAccessToken = token;
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, token);
  }
};

export const clearManualToken = () => {
  cachedAccessToken = null;
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
  }
};

export const formatFirebaseAuthError = (error: any): string => {
  const code = String(error?.code || '');
  switch (code) {
    case 'auth/invalid-email':
      return 'সঠিক ইমেইল বা Gmail ঠিকানা লিখুন।';
    case 'auth/user-disabled':
      return 'এই অ্যাকাউন্টটি সাময়িকভাবে নিষ্ক্রিয় করা হয়েছে।';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।';
    case 'auth/email-already-in-use':
      return 'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট তৈরি করা আছে। লগইন ট্যাবে গিয়ে লগইন করুন।';
    case 'auth/weak-password':
      return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
    case 'auth/operation-not-allowed':
      return 'Firebase Console-এ Email/Password লগইন এখনো চালু করা হয়নি। Authentication > Sign-in method থেকে Email/Password চালু করুন অথবা Google দিয়ে লগইন করুন।';
    case 'auth/too-many-requests':
      return 'অনেকবার ভুল চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    case 'auth/network-request-failed':
      return 'ইন্টারনেট সংযোগ পাওয়া যায়নি। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।';
    case 'auth/popup-closed-by-user':
      return 'Google লগইন পপআপ বন্ধ করা হয়েছে।';
    case 'auth/unauthorized-domain':
      return `বর্তমান ডোমেইনটি Firebase-এ অনুমোদিত নয়।`;
    default:
      return error?.message || 'লগইন বা রেজিস্ট্রেশনে সমস্যা হয়েছে।';
  }
};

export const subscribeFirebaseAuth = (
  onChange: (state: { authReady: boolean; user: User | null }) => void
) => {
  return onAuthStateChanged(auth, (user) => {
    onChange({ authReady: true, user });
  });
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  const savedToken = getSavedManualToken();
  if (savedToken) {
    cachedAccessToken = savedToken;
  }

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      const activeToken = cachedAccessToken || savedToken;
      if (activeToken) {
        if (onAuthSuccess) onAuthSuccess(user, activeToken);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      if (!savedToken) {
        cachedAccessToken = null;
      }
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const loginWithEmail = async (email: string, password: string): Promise<User> => {
  const cleanEmail = email.trim();
  const res = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return res.user;
};

export const registerWithEmail = async (
  displayName: string,
  email: string,
  password: string
): Promise<{ user: User; verificationSent: boolean }> => {
  const cleanEmail = email.trim();
  const cleanName = displayName.trim();
  const res = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (cleanName) {
    try {
      await updateProfile(res.user, { displayName: cleanName });
    } catch {}
  }
  let verificationSent = false;
  try {
    await sendEmailVerification(res.user);
    verificationSent = true;
  } catch {
    verificationSent = false;
  }
  return { user: res.user, verificationSent };
};

export const resetPasswordWithEmail = async (email: string): Promise<void> => {
  await sendPasswordResetEmail(auth, email.trim());
};

export const resendVerificationEmail = async (): Promise<boolean> => {
  if (!auth.currentUser) return false;
  await sendEmailVerification(auth.currentUser);
  return true;
};

export const reloadFirebaseUser = async (): Promise<User | null> => {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
};

export const loginWithGoogleApp = async (): Promise<User> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, basicGoogleProvider);
    return result.user;
  } catch (error: any) {
    const currentDomain = typeof window !== 'undefined' ? window.location.hostname : 'domain';
    if (
      error?.code === 'auth/unauthorized-domain' ||
      (error?.message && error.message.includes('unauthorized-domain'))
    ) {
      throw new AuthDomainError(currentDomain, error?.code || 'auth/unauthorized-domain');
    }
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, sheetsProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Google Auth');
    }

    cachedAccessToken = credential.accessToken;
    saveManualToken(cachedAccessToken);
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error('Sign in error:', error);
    const currentDomain = typeof window !== 'undefined' ? window.location.hostname : 'domain';
    if (
      error?.code === 'auth/unauthorized-domain' ||
      (error?.message && error.message.includes('unauthorized-domain')) ||
      (error?.code === 'auth/popup-closed-by-user' &&
        !currentDomain.includes('localhost') &&
        !currentDomain.includes('run.app'))
    ) {
      throw new AuthDomainError(currentDomain, error?.code || 'auth/unauthorized-domain');
    }
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken || getSavedManualToken();
};

export const setAccessToken = (token: string | null) => {
  cachedAccessToken = token;
  if (token) {
    saveManualToken(token);
  } else {
    clearManualToken();
  }
};

export const logout = async () => {
  await signOut(auth);
  clearManualToken();
};
