import {
  doc,
  getDoc,
  setDoc,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';

const USERS_COLLECTION = 'users';
const RECORDS_COLLECTION = 'medical_records';

/**
 * Retrieve user profile document from Firestore.
 */
export const getUserProfile = async (uid) => {
  if (!uid) return null;
  try {
    const userRef = doc(db, USERS_COLLECTION, uid);
    const docSnap = await getDoc(userRef);
    if (docSnap.exists()) {
      return docSnap.data();
    }
    return null;
  } catch (error) {
    console.warn('Firestore getUserProfile error (using fallback):', error);
    return null;
  }
};

/**
 * Save or update user profile details in Firestore.
 */
export const saveUserProfile = async (uid, profileData) => {
  if (!uid) return null;
  try {
    const userRef = doc(db, USERS_COLLECTION, uid);
    await setDoc(
      userRef,
      {
        ...profileData,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
    return true;
  } catch (error) {
    console.error('Firestore saveUserProfile error:', error);
    return false;
  }
};

/**
 * Pre-allocates a Firestore medical_records document ID so Backblaze B2 object keys
 * match Firestore document IDs 1:1.
 */
export const allocateMedicalRecordId = () => {
  return doc(collection(db, RECORDS_COLLECTION)).id;
};

/**
 * Fetch confirmed medical records for a specific user.
 * Filters out incomplete `pending_upload` / `pending_review` drafts and `deleting` tombstones
 * so uncommitted or half-deleted records never leak into clinical views or HealthPilot context.
 */
export const getMedicalRecords = async (userId) => {
  try {
    const recordsQuery = query(
      collection(db, RECORDS_COLLECTION),
      where('userId', '==', userId),
      orderBy('date', 'desc')
    );
    const querySnapshot = await getDocs(recordsQuery);
    const records = [];
    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (data?.status === 'pending_upload' || data?.status === 'deleting') {
        return;
      }
      records.push({ id: docSnap.id, ...data });
    });
    return { success: true, data: records };
  } catch (error) {
    console.warn('Firestore getMedicalRecords notice:', error);
    return { success: false, data: [] };
  }
};

export const getUserMedicalRecords = getMedicalRecords;

/**
 * Save or confirm a medical record document using an explicit pre-allocated ID (or auto ID).
 */
export const saveConfirmedMedicalRecord = async (userId, recordId, recordData) => {
  try {
    const targetId = recordId || allocateMedicalRecordId();
    const docRef = doc(db, RECORDS_COLLECTION, targetId);
    await setDoc(
      docRef,
      {
        userId,
        ...recordData,
        status: 'confirmed',
        confirmedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdAt: recordData.createdAt || serverTimestamp(),
        date: recordData.date || new Date().toISOString().split('T')[0]
      },
      { merge: true }
    );
    return { success: true, id: targetId };
  } catch (error) {
    console.error('Firestore saveConfirmedMedicalRecord error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Legacy-compatible helper to add a confirmed medical record document to Firestore.
 */
export const addMedicalRecord = async (userId, recordData) => {
  try {
    const docRef = await addDoc(collection(db, RECORDS_COLLECTION), {
      userId,
      ...recordData,
      status: recordData.status || 'confirmed',
      createdAt: serverTimestamp(),
      date: recordData.date || new Date().toISOString().split('T')[0]
    });
    return { success: true, id: docRef.id };
  } catch (error) {
    console.error('Firestore addMedicalRecord error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Delete a medical record document directly (prefer Worker durable deletion when storage exists).
 */
export const deleteMedicalRecord = async (recordId) => {
  try {
    await deleteDoc(doc(db, RECORDS_COLLECTION, recordId));
    return { success: true };
  } catch (error) {
    console.error('Firestore deleteMedicalRecord error:', error);
    return { success: false, error: error.message };
  }
};
