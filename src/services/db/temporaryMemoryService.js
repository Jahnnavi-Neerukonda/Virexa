import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy, 
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../../config/firebase';

const COLLECTION_NAME = 'temporaryMemory';

/**
 * Temporary Memory Service - Ephemeral session context, recent conversation turns, and short-term symptom logs for Gemini HealthPilot.
 */
export const temporaryMemoryService = {
  /**
   * Save a temporary memory log / active prompt context.
   */
  async addTemporaryMemory(sessionData) {
    try {
      const payload = {
        userId: sessionData.userId,
        sessionId: sessionData.sessionId || 'session_' + Date.now(),
        queryText: sessionData.queryText || '',
        responseSummary: sessionData.responseSummary || '',
        tempSymptomTags: sessionData.tempSymptomTags || [],
        expiresAt: sessionData.expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // default 24hr TTL
        createdAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
      return { success: true, id: docRef.id, sessionId: payload.sessionId };
    } catch (error) {
      console.error('[temporaryMemoryService] addTemporaryMemory Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Fetch temporary memory entry by ID.
   */
  async getTemporaryMemoryById(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { success: true, data: { id: docSnap.id, ...docSnap.data() } };
      }
      return { success: false, error: 'Temporary memory not found' };
    } catch (error) {
      console.error('[temporaryMemoryService] getTemporaryMemoryById Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Get all active session memories for a user and session ID.
   */
  async getActiveSessionMemory(userId, sessionId) {
    if (!userId || !sessionId) return { success: false, error: 'userId and sessionId are required' };
    try {
      const q = query(
        collection(db, COLLECTION_NAME),
        where('userId', '==', userId),
        where('sessionId', '==', sessionId),
        orderBy('createdAt', 'asc')
      );

      const querySnapshot = await getDocs(q);
      const logs = [];
      querySnapshot.forEach((docSnap) => {
        logs.push({ id: docSnap.id, ...docSnap.data() });
      });
      return { success: true, data: logs };
    } catch (error) {
      // Fallback without composite orderBy if index is not yet deployed
      try {
        const fallbackQ = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          where('sessionId', '==', sessionId)
        );
        const snap = await getDocs(fallbackQ);
        const logs = [];
        snap.forEach((docSnap) => {
          logs.push({ id: docSnap.id, ...docSnap.data() });
        });
        return { success: true, data: logs };
      } catch (fallbackErr) {
        console.error('[temporaryMemoryService] getActiveSessionMemory Error:', fallbackErr);
        return { success: false, error: fallbackErr.message || error.message };
      }
    }
  },

  /**
   * Update temporary memory record.
   */
  async updateTemporaryMemory(id, updateData) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, updateData);
      return { success: true };
    } catch (error) {
      console.error('[temporaryMemoryService] updateTemporaryMemory Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Delete temporary memory entry.
   */
  async deleteTemporaryMemory(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await deleteDoc(docRef);
      return { success: true };
    } catch (error) {
      console.error('[temporaryMemoryService] deleteTemporaryMemory Error:', error);
      return { success: false, error: error.message };
    }
  }
};
