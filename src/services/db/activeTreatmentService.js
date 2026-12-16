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

const COLLECTION_NAME = 'activeTreatment';

/**
 * Active Treatment Service - Tracks active prescriptions, therapy plans, dosages, and adherence.
 */
export const activeTreatmentService = {
  /**
   * Add a new active treatment/medication.
   */
  async addTreatment(treatmentData) {
    try {
      const payload = {
        userId: treatmentData.userId,
        title: treatmentData.title, // e.g. "Albuterol Inhaler"
        type: treatmentData.type || 'Medication', // 'Medication', 'Physical Therapy', 'Dietary', 'Supplement'
        strength: treatmentData.strength || '',
        dosage: treatmentData.dosage || '', // Only explicitly documented dosage
        frequency: treatmentData.frequency || '', // Never invent default frequency
        duration: treatmentData.duration || '',
        instructions: treatmentData.instructions || '',
        generalPurpose: treatmentData.generalPurpose || '',
        missingFields: treatmentData.missingFields || [],
        uncertaintyNote: treatmentData.uncertaintyNote || null,
        prescribedBy: treatmentData.prescribedBy || '',
        startDate: treatmentData.startDate || '',
        prescriptionDate: treatmentData.prescriptionDate || treatmentData.startDate || '',
        sourceRecordId: treatmentData.sourceRecordId || '',
        sourceRecordTitle: treatmentData.sourceRecordTitle || '',
        endDate: treatmentData.endDate || null,
        refillDate: treatmentData.refillDate || null,
        isActive: treatmentData.isActive !== undefined ? treatmentData.isActive : true,
        adherenceLog: treatmentData.adherenceLog || [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
      return { success: true, id: docRef.id };
    } catch (error) {
      console.error('[activeTreatmentService] addTreatment Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Fetch active treatment by ID.
   */
  async getTreatmentById(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { success: true, data: { id: docSnap.id, ...docSnap.data() } };
      }
      return { success: false, error: 'Treatment record not found' };
    } catch (error) {
      console.error('[activeTreatmentService] getTreatmentById Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Get all active treatments for a user.
   */
  async getActiveTreatmentsByUser(userId, onlyActive = true) {
    if (!userId) return { success: false, error: 'userId is required' };
    try {
      let q;
      if (onlyActive) {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          where('isActive', '==', true),
          orderBy('startDate', 'desc')
        );
      } else {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          orderBy('startDate', 'desc')
        );
      }

      const querySnapshot = await getDocs(q);
      const treatments = [];
      querySnapshot.forEach((docSnap) => {
        treatments.push({ id: docSnap.id, ...docSnap.data() });
      });
      return { success: true, data: treatments };
    } catch (error) {
      console.error('[activeTreatmentService] getActiveTreatmentsByUser Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Update treatment details.
   */
  async updateTreatment(id, updateData) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });
      return { success: true };
    } catch (error) {
      console.error('[activeTreatmentService] updateTreatment Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Mark treatment as inactive / completed.
   */
  async deactivateTreatment(id) {
    return this.updateTreatment(id, { isActive: false, endDate: new Date().toISOString().split('T')[0] });
  },

  /**
   * Delete treatment document.
   */
  async deleteTreatment(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await deleteDoc(docRef);
      return { success: true };
    } catch (error) {
      console.error('[activeTreatmentService] deleteTreatment Error:', error);
      return { success: false, error: error.message };
    }
  }
};
