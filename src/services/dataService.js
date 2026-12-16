import { 
  getUserProfile as getFsUserProfile, 
  saveUserProfile as saveFsUserProfile,
  getMedicalRecords as getFsMedicalRecords 
} from './firestoreService';
import { activeTreatmentService } from './db/activeTreatmentService';
import { consultationService } from './db/consultationService';
import { reminderService } from './db/reminderService';
import { timelineService } from './db/timelineService';

import { 
  DEMO_PROFILE, 
  DEMO_ACTIVE_TREATMENTS, 
  DEMO_CONSULTATIONS, 
  DEMO_LAB_REPORTS, 
  DEMO_TIMELINE_EVENTS,
  DEMO_VACCINATIONS
} from '../mock';

/**
 * Unified Healthcare Data Service Layer.
 * Decouples the UI and AI Agent Architecture from the persistence mechanism.
 * Automatically routes calls to Firestore (Firebase Mode) or Local Mock Files (Demo Mode).
 */
export const dataService = {
  // 1. Patient Profile
  async getUserProfile(userId, isDemo = false) {
    if (isDemo) {
      return DEMO_PROFILE;
    }
    return await getFsUserProfile(userId);
  },

  async saveUserProfile(userId, profileData, isDemo = false) {
    if (isDemo) {
      Object.assign(DEMO_PROFILE, profileData);
      return true;
    }
    return await saveFsUserProfile(userId, profileData);
  },

  // 2. Active Treatments & Medications
  async getActiveTreatments(userId, isDemo = false) {
    if (isDemo) {
      return { success: true, data: DEMO_ACTIVE_TREATMENTS };
    }
    return await activeTreatmentService.getActiveTreatmentsByUser(userId, true);
  },

  // 3. Consultations
  async getConsultations(userId, isDemo = false) {
    if (isDemo) {
      return { success: true, data: DEMO_CONSULTATIONS };
    }
    return await consultationService.getConsultationsByUser(userId);
  },

  // 4. Lab Reports & Medical Records
  async getMedicalRecords(userId, isDemo = false) {
    if (isDemo) {
      return { success: true, data: DEMO_LAB_REPORTS };
    }
    return await getFsMedicalRecords(userId);
  },

  // 5. Timeline Events
  async getTimelineEvents(userId, isDemo = false) {
    if (isDemo) {
      return { success: true, data: DEMO_TIMELINE_EVENTS };
    }
    return await timelineService.getTimelineEventsByUser(userId);
  },

  subscribeTimeline(userId, callback, isDemo = false) {
    if (isDemo) {
      callback(DEMO_TIMELINE_EVENTS);
      return () => {};
    }
    return timelineService.subscribeToUserTimeline(userId, callback);
  },

  // 6. Today's Reminders
  async getReminders(userId, isDemo = false) {
    if (isDemo) {
      const demoReminders = [
        { id: 'dr_1', title: 'Albuterol Inhaler (Morning Dose)', time: '08:00 AM', status: 'completed' },
        { id: 'dr_2', title: 'Cetirizine 10mg (Evening Dose)', time: '08:00 PM', status: 'pending' },
        { id: 'dr_3', title: 'Hydration & Peak Flow Check', time: '02:00 PM', status: 'completed' }
      ];
      return { success: true, data: demoReminders };
    }
    return await reminderService.getRemindersByUser(userId);
  }
};
