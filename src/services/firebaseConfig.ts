export interface AppFirebaseConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket: string;
  messagingSenderId: string;
  measurementId?: string;
}

export const getFirebaseConfig = (): AppFirebaseConfig => {
  const envApiKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_FIREBASE_API_KEY
      ? String(import.meta.env.VITE_FIREBASE_API_KEY).trim()
      : '';

  return {
    apiKey: envApiKey || 'AIzaSyDgkzc_tGIgkzx9OW-i99l-e_IcLB4ukU8',
    authDomain: 'business-app-abd39.firebaseapp.com',
    projectId: 'business-app-abd39',
    storageBucket: 'business-app-abd39.firebasestorage.app',
    messagingSenderId: '1029066836279',
    appId: '1:1029066836279:web:6661aad115c696201272b2',
    measurementId: 'G-ZFLCHFDPWT',
    firestoreDatabaseId: undefined,
  };
};
