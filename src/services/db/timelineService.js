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
  onSnapshot,
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../../config/firebase';

const COLLECTION_NAME = 'timeline';

/**
 * Timeline Service - Scalable medical history timeline event logging & realtime listener.
 */
export const timelineService = {
  /**
   * Log a new medical event into patient's chronological timeline.
   */
  async addTimelineEvent(eventData) {
    try {
      const payload = {
        userId: eventData.userId,
        title: eventData.title,
        category: eventData.category || 'General', // 'Consultations', 'Reports', 'Medicines', 'Tests', 'Follow-ups'
        eventDate: eventData.eventDate || new Date().toISOString().split('T')[0],
        doctor: eventData.doctor || '',
        facility: eventData.facility || '',
        summary: eventData.summary || '',
        details: eventData.details || '',
        badgeColor: eventData.badgeColor || 'teal',
        attachedRecordId: eventData.attachedRecordId || null,
        tags: eventData.tags || [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
      return { success: true, id: docRef.id };
    } catch (error) {
      console.error('[timelineService] addTimelineEvent Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Realtime Firestore Listener for User Timeline Events.
   * Streams live updates whenever new consultations, reports, medicines, tests, or follow-ups are added.
   * 
   * @param {string} userId - Patient UID
   * @param {function} onUpdate - Callback function receiving array of timeline events
   * @returns {function} Unsubscribe function
   */
  subscribeToUserTimeline(userId, onUpdate) {
    if (!userId) return () => {};

    try {
      const q = query(
        collection(db, COLLECTION_NAME),
        where('userId', '==', userId),
        orderBy('eventDate', 'desc')
      );

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const events = [];
        snapshot.forEach((docSnap) => {
          events.push({ id: docSnap.id, ...docSnap.data() });
        });
        onUpdate(events);
      }, (error) => {
        console.warn('[timelineService] Realtime subscription notice:', error);
      });

      return unsubscribe;
    } catch (err) {
      console.warn('[timelineService] subscribeToUserTimeline error:', err);
      return () => {};
    }
  },

  /**
   * Fetch timeline event by ID.
   */
  async getTimelineEventById(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { success: true, data: { id: docSnap.id, ...docSnap.data() } };
      }
      return { success: false, error: 'Timeline event not found' };
    } catch (error) {
      console.error('[timelineService] getTimelineEventById Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Fetch user timeline with optional category filter.
   */
  async getTimelineEventsByUser(userId, category = null, limitCount = 50) {
    if (!userId) return { success: false, error: 'userId is required' };
    try {
      let q;
      if (category && category !== 'All') {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          where('category', '==', category),
          orderBy('eventDate', 'desc'),
          limit(limitCount)
        );
      } else {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          orderBy('eventDate', 'desc'),
          limit(limitCount)
        );
      }

      const querySnapshot = await getDocs(q);
      const events = [];
      querySnapshot.forEach((docSnap) => {
        events.push({ id: docSnap.id, ...docSnap.data() });
      });
      return { success: true, data: events };
    } catch (error) {
      console.error('[timelineService] getTimelineEventsByUser Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Update an existing timeline event.
   */
  async updateTimelineEvent(id, updateData) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });
      return { success: true };
    } catch (error) {
      console.error('[timelineService] updateTimelineEvent Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Delete a timeline event.
   */
  async deleteTimelineEvent(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await deleteDoc(docRef);
      return { success: true };
    } catch (error) {
      console.error('[timelineService] deleteTimelineEvent Error:', error);
      return { success: false, error: error.message };
    }
  }
};
