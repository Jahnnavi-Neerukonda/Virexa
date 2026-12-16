import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDnk_xgIEDFzTrm6XxyLOP-t7daShiSJok",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "virexa-health.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "virexa-health",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "virexa-health.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "436468956256",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:436468956256:web:7f57764c5a8577641ad705",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-M3WH7VJ3FL"
};

// Initialize Firebase safely
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

// Custom configuration for Google Provider
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

export default app;
