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
  limit, 
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../../config/firebase';

const COLLECTION_NAME = 'consultations';

/**
 * Consultation Service - Scalable CRUD for doctor visits, clinical encounters, and specialist notes.
 */
export const consultationService = {
  /**
   * Create a new consultation entry.
   */
  async createConsultation(consultationData) {
    try {
      const payload = {
        userId: consultationData.userId,
        doctorName: consultationData.doctorName || '',
        specialty: consultationData.specialty || '',
        facility: consultationData.facility || '',
        consultationDate: consultationData.consultationDate || new Date().toISOString().split('T')[0],
        reasonForVisit: consultationData.reasonForVisit || '',
        diagnosis: consultationData.diagnosis || [],
        clinicalNotes: consultationData.clinicalNotes || '',
        prescriptions: consultationData.prescriptions || [],
        followUpDate: consultationData.followUpDate || null,
        attachedRecordIds: consultationData.attachedRecordIds || [],
        status: consultationData.status || 'completed', // 'scheduled', 'completed', 'cancelled'
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
      return { success: true, id: docRef.id };
    } catch (error) {
      console.error('[consultationService] createConsultation Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Get single consultation by ID.
   */
  async getConsultationById(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { success: true, data: { id: docSnap.id, ...docSnap.data() } };
      }
      return { success: false, error: 'Consultation document not found' };
    } catch (error) {
      console.error('[consultationService] getConsultationById Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Fetch consultations for a user ordered by consultation date.
   */
  async getConsultationsByUser(userId, limitCount = 20) {
    if (!userId) return { success: false, error: 'userId is required' };
    try {
      const q = query(
        collection(db, COLLECTION_NAME),
        where('userId', '==', userId),
        orderBy('consultationDate', 'desc'),
        limit(limitCount)
      );
      const querySnapshot = await getDocs(q);
      const consultations = [];
      querySnapshot.forEach((docSnap) => {
        consultations.push({ id: docSnap.id, ...docSnap.data() });
      });
      return { success: true, data: consultations };
    } catch (error) {
      console.error('[consultationService] getConsultationsByUser Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Fetch upcoming scheduled consultations.
   */
  async getUpcomingConsultations(userId) {
    if (!userId) return { success: false, error: 'userId is required' };
    try {
      const today = new Date().toISOString().split('T')[0];
      const q = query(
        collection(db, COLLECTION_NAME),
        where('userId', '==', userId),
        where('status', '==', 'scheduled'),
        where('consultationDate', '>=', today),
        orderBy('consultationDate', 'asc')
      );
      const querySnapshot = await getDocs(q);
      const upcoming = [];
      querySnapshot.forEach((docSnap) => {
        upcoming.push({ id: docSnap.id, ...docSnap.data() });
      });
      return { success: true, data: upcoming };
    } catch (error) {
      console.error('[consultationService] getUpcomingConsultations Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Update an existing consultation.
   */
  async updateConsultation(id, updateData) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });
      return { success: true };
    } catch (error) {
      console.error('[consultationService] updateConsultation Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Delete a consultation by ID.
   */
  async deleteConsultation(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await deleteDoc(docRef);
      return { success: true };
    } catch (error) {
      console.error('[consultationService] deleteConsultation Error:', error);
      return { success: false, error: error.message };
    }
  }
};
