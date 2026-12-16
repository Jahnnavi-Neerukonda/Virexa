import { 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../../config/firebase';

const COLLECTION_NAME = 'users';

/**
 * User Service - Handles user profiles, medical settings, and biometric preferences.
 */
export const userService = {
  /**
   * Create or initialize a new user profile document.
   */
  async createUserProfile(uid, profileData) {
    try {
      const userRef = doc(db, COLLECTION_NAME, uid);
      const payload = {
        uid,
        displayName: profileData.displayName || '',
        email: profileData.email || '',
        photoURL: profileData.photoURL || '',
        bloodType: profileData.bloodType || 'Unknown',
        age: profileData.age || null,
        gender: profileData.gender || '',
        height: profileData.height || '',
        weight: profileData.weight || '',
        emergencyContact: profileData.emergencyContact || {
          name: '',
          relation: '',
          phone: ''
        },
        preferences: profileData.preferences || {
          notificationsEnabled: true,
          aiContextSharing: true,
          theme: 'dark'
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      await setDoc(userRef, payload, { merge: true });
      return { success: true, id: uid, data: payload };
    } catch (error) {
      console.error('[userService] createUserProfile Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Retrieve user profile by UID.
   */
  async getUserProfile(uid) {
    if (!uid) return { success: false, error: 'UID is required' };
    try {
      const userRef = doc(db, COLLECTION_NAME, uid);
      const docSnap = await getDoc(userRef);

      if (docSnap.exists()) {
        return { success: true, data: { id: docSnap.id, ...docSnap.data() } };
      }
      return { success: false, error: 'User profile not found' };
    } catch (error) {
      console.error('[userService] getUserProfile Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Update fields in user profile.
   */
  async updateUserProfile(uid, updateData) {
    if (!uid) return { success: false, error: 'UID is required' };
    try {
      const userRef = doc(db, COLLECTION_NAME, uid);
      await updateDoc(userRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });
      return { success: true };
    } catch (error) {
      console.error('[userService] updateUserProfile Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Delete user profile document.
   */
  async deleteUserProfile(uid) {
    if (!uid) return { success: false, error: 'UID is required' };
    try {
      const userRef = doc(db, COLLECTION_NAME, uid);
      await deleteDoc(userRef);
      return { success: true };
    } catch (error) {
      console.error('[userService] deleteUserProfile Error:', error);
      return { success: false, error: error.message };
    }
  }
};
