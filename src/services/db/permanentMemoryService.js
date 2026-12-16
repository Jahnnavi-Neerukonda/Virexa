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

const COLLECTION_NAME = 'permanentMemory';

/**
 * Permanent Memory Service - Manages long-term medical memory context for Gemini AI.
 * Stores chronic conditions, surgical history, family history, baseline vitals, and severe allergies.
 */
export const permanentMemoryService = {
  /**
   * Save a long-term medical memory item.
   */
  async addMemory(memoryData) {
    try {
      const payload = {
        userId: memoryData.userId,
        category: memoryData.category || 'General', // 'Chronic Condition', 'Surgical History', 'Allergy', 'Family History', 'Baseline Vital'
        title: memoryData.title,
        description: memoryData.description || '',
        severity: memoryData.severity || 'Moderate', // 'Mild', 'Moderate', 'High', 'Critical'
        diagnosedYear: memoryData.diagnosedYear || null,
        relevanceScore: memoryData.relevanceScore || 1.0,
        tags: memoryData.tags || [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
      return { success: true, id: docRef.id };
    } catch (error) {
      console.error('[permanentMemoryService] addMemory Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Get single permanent memory item by ID.
   */
  async getMemoryById(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { success: true, data: { id: docSnap.id, ...docSnap.data() } };
      }
      return { success: false, error: 'Memory item not found' };
    } catch (error) {
      console.error('[permanentMemoryService] getMemoryById Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Fetch all permanent memories for a user.
   */
  async getPermanentMemoriesByUser(userId, category = null) {
    if (!userId) return { success: false, error: 'userId is required' };
    try {
      let q;
      if (category) {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          where('category', '==', category),
          orderBy('createdAt', 'desc')
        );
      } else {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          orderBy('createdAt', 'desc')
        );
      }

      const querySnapshot = await getDocs(q);
      const memories = [];
      querySnapshot.forEach((docSnap) => {
        memories.push({ id: docSnap.id, ...docSnap.data() });
      });
      return { success: true, data: memories };
    } catch (error) {
      console.error('[permanentMemoryService] getPermanentMemoriesByUser Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Update permanent memory record.
   */
  async updateMemory(id, updateData) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });
      return { success: true };
    } catch (error) {
      console.error('[permanentMemoryService] updateMemory Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Delete permanent memory record.
   */
  async deleteMemory(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await deleteDoc(docRef);
      return { success: true };
    } catch (error) {
      console.error('[permanentMemoryService] deleteMemory Error:', error);
      return { success: false, error: error.message };
    }
  }
};
