import { planUserRequest } from './planner';
import { processMedicalIntake } from './intake';
import { classifyMemory } from './memory';
import { buildPatientContext } from './contextBuilder';
import { executeReasoning } from './reasoning';
import {
  ExtractedMedicalData,
  GroundedReportRecord,
  WorkflowPlanResult,
  PatientContext,
  ReasoningResponse
} from './types';

import { uploadMedicalFile } from '../services/storageService';
import { addMedicalRecord } from '../services/firestoreService';
import { timelineService } from '../services/db/timelineService';
import { permanentMemoryService } from '../services/db/permanentMemoryService';
import { activeTreatmentService } from '../services/db/activeTreatmentService';
import { temporaryMemoryService } from '../services/db/temporaryMemoryService';
import { DEMO_USER } from '../mock';

/**
 * WORKFLOW 1: Upload Medical Record Pipeline
 */
export async function executeUploadWorkflowStage1(
  file: File | Blob, 
  userId: string,
  onProgress?: (p: number) => void
): Promise<{ storageMeta: any; extractedData: ExtractedMedicalData }> {
  if (!userId) {
    throw new Error('User authentication required to upload medical records.');
  }

  const isDemo = userId === DEMO_USER.uid || userId.startsWith('demo');
  const storageMeta = isDemo
    ? {
        downloadURL: '#',
        storagePath: 'demo/file',
        fileName: (file as File).name || 'Medical Document',
        fileSize: file.size,
        fileType: file.type
      }
    : await uploadMedicalFile(file, userId, onProgress);

  const extractedData = await processMedicalIntake(file, file.type, (file as File).name);

  return {
    storageMeta,
    extractedData
  };
}

export async function executeUploadWorkflowStage2(
  userId: string, 
  confirmedData: ExtractedMedicalData & { storageMeta?: any; fileName?: string; fileSize?: string; fileType?: string }
): Promise<{ success: boolean; recordId?: string; memorySummary: any }> {
  if (!userId) {
    throw new Error('User authentication required to save medical records.');
  }

  const isDemo = userId === DEMO_USER.uid || userId.startsWith('demo');
  const memoryResult = await classifyMemory(confirmedData);
  let savedRecordId: string | undefined;

  if (!isDemo) {
    const recordRes = await addMedicalRecord(userId, {
      title: confirmedData.documentTitle,
      category: confirmedData.category,
      date: confirmedData.documentDate,
      doctor: confirmedData.physicianName || '',
      facility: confirmedData.facilityName || '',
      downloadUrl: confirmedData.storageMeta?.downloadURL || '#',
      storagePath: confirmedData.storageMeta?.storagePath || '',
      fileName: confirmedData.fileName || confirmedData.storageMeta?.fileName || '',
      fileSize: confirmedData.fileSize || '',
      fileType: confirmedData.fileType || confirmedData.storageMeta?.fileType || '',
      tags: confirmedData.tags || [],
      aiSummary: confirmedData.summary,
      plainLanguageSummary: confirmedData.plainLanguageSummary || '',
      extractedVitals: confirmedData.extractedVitals || [],
      terminologyExplanations: confirmedData.terminologyExplanations || [],
      extractedMedications: confirmedData.extractedMedications || [],
      prescriptionIssues: confirmedData.prescriptionIssues || {
        unclearHandwriting: [],
        missingDetails: [],
        conflictingDetails: []
      },
      unreadableOrUncertain: confirmedData.unreadableOrUncertain || [],
      pageSections: confirmedData.pageSections || [],
      flaggedItems: confirmedData.flaggedAnomalies || []
    });

    if (!recordRes.success) {
      throw new Error(recordRes.error || 'Failed to save medical record to Firestore.');
    }
    savedRecordId = recordRes.id;

    for (const perm of memoryResult.permanentMemories || []) {
      await permanentMemoryService.addMemory({
        userId,
        category: perm.category,
        title: perm.title,
        description: perm.description,
        severity: perm.severity
      });
    }

    // Persist verified prescription medications extracted in Stage 1 without inventing missing fields
    const savedMedTitles = new Set<string>();
    for (const med of confirmedData.extractedMedications || []) {
      if (!med.medicineName || med.medicineName.toLowerCase() === 'unclear') continue;
      const key = med.medicineName.toLowerCase().trim();
      savedMedTitles.add(key);

      await activeTreatmentService.addTreatment({
        userId,
        title: med.medicineName,
        type: 'Medication',
        strength: med.strength || '',
        dosage: med.dosageInstructions || '',
        frequency: med.frequency || '',
        duration: med.duration || '',
        instructions: med.dosageInstructions || '',
        generalPurpose: med.generalPurpose || '',
        missingFields: med.missingFields || [],
        uncertaintyNote: med.uncertaintyNote || null,
        prescribedBy: confirmedData.physicianName || '',
        startDate: confirmedData.documentDate || '',
        prescriptionDate: confirmedData.documentDate || '',
        sourceRecordId: savedRecordId || '',
        sourceRecordTitle: confirmedData.documentTitle || '',
        // Never assume an old prescription is currently active without explicit confirmation
        isActive: confirmedData.category !== 'Prescription' ? true : isRecentDate(confirmedData.documentDate)
      });
    }

    for (const treat of memoryResult.activeTreatments || []) {
      if (!treat.title) continue;
      if (savedMedTitles.has(treat.title.toLowerCase().trim())) continue;
      await activeTreatmentService.addTreatment({
        userId,
        title: treat.title,
        type: treat.type,
        strength: treat.strength || '',
        dosage: treat.dosage || '',
        frequency: treat.frequency || '',
        duration: treat.duration || '',
        instructions: treat.instructions || '',
        prescribedBy: confirmedData.physicianName || '',
        startDate: confirmedData.documentDate || '',
        prescriptionDate: confirmedData.documentDate || '',
        sourceRecordId: savedRecordId || '',
        sourceRecordTitle: confirmedData.documentTitle || ''
      });
    }

    for (const temp of memoryResult.temporaryMemories || []) {
      await temporaryMemoryService.addTemporaryMemory({
        userId,
        queryText: temp.queryText,
        tempSymptomTags: temp.tempSymptomTags,
        responseSummary: temp.responseSummary
      });
    }

    await timelineService.addTimelineEvent({
      userId,
      title: confirmedData.documentTitle,
      category: confirmedData.category,
      eventDate: confirmedData.documentDate,
      doctor: confirmedData.physicianName || '',
      facility: confirmedData.facilityName || '',
      summary: confirmedData.plainLanguageSummary || confirmedData.summary,
      details: `Extracted ${confirmedData.extractedVitals?.length || 0} lab items and ${confirmedData.extractedMedications?.length || 0} medication items. User verified.`,
      attachedRecordId: savedRecordId || null,
      tags: confirmedData.tags || []
    });
  }

  return {
    success: true,
    recordId: savedRecordId,
    memorySummary: memoryResult
  };
}

function isRecentDate(dateStr?: string): boolean {
  if (!dateStr) return false;
  const parsed = Date.parse(dateStr);
  if (isNaN(parsed)) return false;
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
  return Date.now() - parsed <= ninetyDaysMs;
}

/**
 * WORKFLOW 2: Ask Virexa Pipeline
 */
export async function executeAskVirexaWorkflow(
  userId: string, 
  userQuestion: string, 
  sessionId?: string,
  isDemo = false,
  focusedRecord?: GroundedReportRecord | null
): Promise<{ plan: WorkflowPlanResult; context: PatientContext; reasoning: ReasoningResponse }> {
  if (!userId) {
    throw new Error('User authentication required to query HealthPilot.');
  }

  const checkDemo = isDemo || userId === DEMO_USER.uid || userId.startsWith('demo');
  const plan = await planUserRequest(userQuestion);
  const context = await buildPatientContext(userId, sessionId, checkDemo);
  const reasoning = await executeReasoning(userQuestion, context, focusedRecord);

  return {
    plan,
    context,
    reasoning
  };
}
