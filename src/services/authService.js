import { 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { auth, googleProvider } from '../config/firebase';
import { saveUserProfile, getUserProfile } from './firestoreService';
import { DEMO_PROFILE } from '../mock';

/**
 * Sign in user using Firebase Google Auth popup.
 * Guarantees proper profile initialization in Firestore or graceful error capture.
 */
export const signInWithGoogle = async () => {
  try {
    if (!auth) {
      throw new Error('Firebase Auth instance is not initialized.');
    }

    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;

    // Check if user profile exists in Firestore, if not initialize with default structure
    const existingProfile = await getUserProfile(user.uid);
    if (!existingProfile) {
      await saveUserProfile(user.uid, {
        uid: user.uid,
        displayName: user.displayName || 'Patient User',
        email: user.email,
        photoURL: user.photoURL || '',
        bloodType: '',
        age: null,
        gender: '',
        height: '',
        weight: '',
        allergies: [],
        conditions: [],
        medications: [],
        emergencyContact: { name: '', relation: '', phone: '' },
        createdAt: new Date().toISOString()
      });
    }

    return {
      success: true,
      user
    };
  } catch (error) {
    console.error('Firebase Google Sign-In Error:', error);
    return {
      success: false,
      error: error.message || 'Failed to authenticate with Google.'
    };
  }
};

/**
 * Sign out current authenticated user safely.
 */
export const signOutUser = async () => {
  try {
    if (auth) {
      await signOut(auth);
    }
    return { success: true };
  } catch (error) {
    console.warn('Firebase Sign-Out Error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Listen for authentication state changes safely.
 */
export const subscribeToAuthChanges = (callback) => {
  try {
    if (!auth) {
      callback(null);
      return () => {};
    }
    return onAuthStateChanged(auth, (user) => {
      callback(user);
    }, (error) => {
      console.warn('Auth state change listener notice:', error);
      callback(null);
    });
  } catch (err) {
    console.warn('subscribeToAuthChanges initialization notice:', err);
    callback(null);
    return () => {};
  }
};
