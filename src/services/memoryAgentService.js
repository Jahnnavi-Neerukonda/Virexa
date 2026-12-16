import { classifyMemory } from '../ai';
import { permanentMemoryService } from './db/permanentMemoryService';
import { activeTreatmentService } from './db/activeTreatmentService';
import { temporaryMemoryService } from './db/temporaryMemoryService';

/**
 * Memory Agent Service - Uses modular AI Memory classifier and handles Firestore persistence with deduplication.
 */
export async function processMemoryAgent(userId, extractedData, sessionId = null) {
  if (!userId) {
    return { success: false, error: 'userId is required for Memory Agent processing.' };
  }

  try {
    // 1. Modular AI Memory Classification (no direct DB mutation inside classifier)
    const classifiedData = await classifyMemory(extractedData);

    // 2. Fetch existing records for Deduplication Check
    const existingPermanent = await permanentMemoryService.getPermanentMemoriesByUser(userId);
    const existingTreatments = await activeTreatmentService.getActiveTreatmentsByUser(userId, true);

    const savedSummary = {
      permanentCount: 0,
      treatmentCount: 0,
      temporaryCount: 0,
      ignoredCount: (classifiedData.ignoredItems || []).length,
      savedRecords: []
    };

    // 3. Save Permanent Memories (Deduplicated)
    if (classifiedData.permanentMemories && classifiedData.permanentMemories.length > 0) {
      for (const item of classifiedData.permanentMemories) {
        const isDuplicate = isDuplicateMemory(item.title, existingPermanent.data || []);
        if (!isDuplicate) {
          const res = await permanentMemoryService.addMemory({
            userId,
            category: item.category || 'General',
            title: item.title,
            description: item.description || '',
            severity: item.severity || 'Moderate'
          });
          if (res.success) {
            savedSummary.permanentCount++;
            savedSummary.savedRecords.push({ collection: 'permanentMemory', id: res.id, title: item.title });
          }
        }
      }
    }

    // 4. Save Active Treatments (Deduplicated)
    if (classifiedData.activeTreatments && classifiedData.activeTreatments.length > 0) {
      for (const treatment of classifiedData.activeTreatments) {
        const isDuplicate = isDuplicateTreatment(treatment.title, existingTreatments.data || []);
        if (!isDuplicate) {
          const res = await activeTreatmentService.addTreatment({
            userId,
            title: treatment.title,
            type: treatment.type || 'Medication',
            dosage: treatment.dosage || '',
            frequency: treatment.frequency || '',
            instructions: treatment.instructions || ''
          });
          if (res.success) {
            savedSummary.treatmentCount++;
            savedSummary.savedRecords.push({ collection: 'activeTreatment', id: res.id, title: treatment.title });
          }
        }
      }
    }

    // 5. Save Temporary Memories
    if (classifiedData.temporaryMemories && classifiedData.temporaryMemories.length > 0) {
      for (const tempItem of classifiedData.temporaryMemories) {
        const res = await temporaryMemoryService.addTemporaryMemory({
          userId,
          sessionId: sessionId || 'session_' + Date.now(),
          queryText: tempItem.queryText || 'Acute symptom context',
          tempSymptomTags: tempItem.tempSymptomTags || [],
          responseSummary: tempItem.responseSummary || ''
        });
        if (res.success) {
          savedSummary.temporaryCount++;
          savedSummary.savedRecords.push({ collection: 'temporaryMemory', id: res.id, title: tempItem.queryText });
        }
      }
    }

    return {
      success: true,
      classifiedData,
      summary: savedSummary
    };
  } catch (error) {
    console.error('[memoryAgentService] Error:', error);
    return { success: false, error: error.message };
  }
}

function isDuplicateMemory(title, existingList) {
  if (!title || !existingList || existingList.length === 0) return false;
  const clean = title.toLowerCase().trim();
  return existingList.some(i => i.title && i.title.toLowerCase().trim() === clean);
}

function isDuplicateTreatment(title, existingList) {
  if (!title || !existingList || existingList.length === 0) return false;
  const clean = title.toLowerCase().trim();
  return existingList.some(i => i.title && i.title.toLowerCase().trim() === clean);
}

export default {
  processMemoryAgent
};
