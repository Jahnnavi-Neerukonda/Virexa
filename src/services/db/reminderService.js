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

const COLLECTION_NAME = 'reminders';

/**
 * Reminder Service - Scalable CRUD for medication alerts, appointments, lab re-tests, and health tasks.
 */
export const reminderService = {
  /**
   * Create a new reminder alert.
   */
  async createReminder(reminderData) {
    try {
      const payload = {
        userId: reminderData.userId,
        title: reminderData.title, // e.g. "Take Albuterol Inhaler (2 Puffs)"
        type: reminderData.type || 'Medication', // 'Medication', 'Appointment', 'Lab Test', 'Vitals Check'
        dueDate: reminderData.dueDate || '',
        dueTime: reminderData.dueTime || '',
        repeat: reminderData.repeat || 'None', // 'None', 'Daily', 'Weekly', 'Monthly'
        priority: reminderData.priority || 'Normal', // 'Low', 'Normal', 'High'
        status: reminderData.status || 'pending', // 'pending', 'completed', 'snoozed', 'missed'
        notes: reminderData.notes || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
      return { success: true, id: docRef.id };
    } catch (error) {
      console.error('[reminderService] createReminder Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Fetch reminder by ID.
   */
  async getReminderById(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { success: true, data: { id: docSnap.id, ...docSnap.data() } };
      }
      return { success: false, error: 'Reminder item not found' };
    } catch (error) {
      console.error('[reminderService] getReminderById Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Get all reminders for a user with optional status filter.
   */
  async getRemindersByUser(userId, statusFilter = null) {
    if (!userId) return { success: false, error: 'userId is required' };
    try {
      let q;
      if (statusFilter) {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          where('status', '==', statusFilter),
          orderBy('dueDate', 'asc')
        );
      } else {
        q = query(
          collection(db, COLLECTION_NAME),
          where('userId', '==', userId),
          orderBy('dueDate', 'asc')
        );
      }

      const querySnapshot = await getDocs(q);
      const reminders = [];
      querySnapshot.forEach((docSnap) => {
        reminders.push({ id: docSnap.id, ...docSnap.data() });
      });
      return { success: true, data: reminders };
    } catch (error) {
      // Fallback without orderBy if composite index is still building, then sort in JS
      try {
        const fallbackQ = statusFilter
          ? query(collection(db, COLLECTION_NAME), where('userId', '==', userId), where('status', '==', statusFilter))
          : query(collection(db, COLLECTION_NAME), where('userId', '==', userId));
        const snap = await getDocs(fallbackQ);
        const reminders = [];
        snap.forEach((docSnap) => {
          reminders.push({ id: docSnap.id, ...docSnap.data() });
        });
        reminders.sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));
        return { success: true, data: reminders };
      } catch (fallbackErr) {
        console.error('[reminderService] getRemindersByUser Error:', fallbackErr);
        return { success: false, error: fallbackErr.message || error.message };
      }
    }
  },

  /**
   * Update reminder details.
   */
  async updateReminder(id, updateData) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });
      return { success: true };
    } catch (error) {
      console.error('[reminderService] updateReminder Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * Mark reminder as completed.
   */
  async markReminderCompleted(id) {
    return this.updateReminder(id, { status: 'completed' });
  },

  /**
   * Delete reminder document.
   */
  async deleteReminder(id) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await deleteDoc(docRef);
      return { success: true };
    } catch (error) {
      console.error('[reminderService] deleteReminder Error:', error);
      return { success: false, error: error.message };
    }
  }
};
