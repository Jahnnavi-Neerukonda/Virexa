import { planUserRequest } from './planner';
import { processMedicalIntake } from './intake';
import { classifyMemory } from './memory';
import { buildPatientContext } from './contextBuilder';
import { executeReasoning, isIndividualizedClinicalDecisionRequest } from './reasoning';
import { compareMedicalReports, ReportComparisonResult } from './reportComparator';
import { executeFoodGuidance } from './foodGuidanceAgent';
import { executeMedicationReconciliation } from './medicationReconciler';
import {
  ExtractedMedicalData,
  FoodGuidanceResult,
  GroundedReportRecord,
  MedicationReconciliationResult,
  WorkflowPlanResult,
  PatientContext,
  ReasoningResponse,
  ReminderProposal
} from './types';

import { deleteFileFromStorage, uploadMedicalFile } from '../services/storageService';
import { allocateMedicalRecordId, saveConfirmedMedicalRecord } from '../services/firestoreService';
import { timelineService } from '../services/db/timelineService';
import { permanentMemoryService } from '../services/db/permanentMemoryService';
import { activeTreatmentService } from '../services/db/activeTreatmentService';
import { temporaryMemoryService } from '../services/db/temporaryMemoryService';
import { DEMO_USER } from '../mock';

function normalizeKey(value?: string | null): string {
  return (value || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function isDuplicatePermanentMemory(
  item: { category?: string; title?: string },
  existingList: Array<any>
): boolean {
  const targetTitle = normalizeKey(item?.title);
  if (!targetTitle) return true;
  const targetCategory = normalizeKey(item?.category || 'General');
  return (existingList || []).some(
    existing =>
      normalizeKey(existing?.title) === targetTitle &&
      normalizeKey(existing?.category || 'General') === targetCategory
  );
}

function isDuplicateTreatmentRecord(
  item: { title?: string; strength?: string; prescriptionDate?: string; startDate?: string },
  existingList: Array<any>
): boolean {
  const targetTitle = normalizeKey(item?.title);
  if (!targetTitle) return true;
  const targetStrength = normalizeKey(item?.strength);
  const targetDate = normalizeKey(item?.prescriptionDate || item?.startDate);

  return (existingList || []).some(existing => {
    const existingDate = normalizeKey(existing?.prescriptionDate || existing?.startDate);
    return (
      normalizeKey(existing?.title) === targetTitle &&
      normalizeKey(existing?.strength) === targetStrength &&
      existingDate === targetDate
    );
  });
}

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
  if (isDemo) {
    throw new Error(
      'Demo Mode is read-only for live uploads and AI extraction. Sign in with Google to upload documents and run Gemini extraction.'
    );
  }

  const preAllocatedRecordId = allocateMedicalRecordId();
  const storageMeta = await uploadMedicalFile(file, userId, onProgress, preAllocatedRecordId);

  try {
    const extractedData = await processMedicalIntake(
      file,
      file.type,
      (file as File).name,
      storageMeta?.storagePath || ''
    );

    return {
      storageMeta,
      extractedData
    };
  } catch (intakeErr) {
    // Clean up unconfirmed storage blob & pending_upload record when Stage 1 extraction fails
    if (storageMeta?.storagePath || storageMeta?.recordId) {
      await deleteFileFromStorage(storageMeta.storagePath || '', storageMeta.recordId || '').catch(() => {});
    }
    throw intakeErr;
  }
}

export async function executeUploadWorkflowStage2(
  userId: string, 
  confirmedData: ExtractedMedicalData & { storageMeta?: any; fileName?: string; fileSize?: string; fileType?: string },
  sessionId?: string
): Promise<{ success: boolean; recordId?: string; memorySummary: any }> {
  if (!userId) {
    throw new Error('User authentication required to save medical records.');
  }

  const isDemo = userId === DEMO_USER.uid || userId.startsWith('demo');
  if (isDemo) {
    throw new Error('Demo Mode does not persist uploaded records to Firestore.');
  }

  const memoryResult = await classifyMemory(confirmedData);
  let savedRecordId: string | undefined;

  const targetRecordId = confirmedData.storageMeta?.recordId || allocateMedicalRecordId();
  const recordRes = await saveConfirmedMedicalRecord(userId, targetRecordId, {
    title: confirmedData.documentTitle,
    category: confirmedData.category,
    date: confirmedData.documentDate,
    doctor: confirmedData.physicianName || '',
    facility: confirmedData.facilityName || '',
    downloadUrl: confirmedData.storageMeta?.downloadURL || '',
    storageProvider: confirmedData.storageMeta?.storageProvider || '',
    storagePath: confirmedData.storageMeta?.storagePath || '',
    fileName: confirmedData.fileName || confirmedData.storageMeta?.fileName || '',
    fileSize: confirmedData.fileSize || '',
    fileType: confirmedData.fileType || confirmedData.storageMeta?.fileType || '',
    tags: confirmedData.tags || [],
    aiSummary: confirmedData.summary,
    plainLanguageSummary: confirmedData.plainLanguageSummary || '',
    extractedVitals: confirmedData.extractedVitals || [],
    terminologyExplanations: confirmedData.terminologyExplanations || [],
    dietaryInstructions: confirmedData.dietaryInstructions || [],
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

  // Fetch existing records for non-destructive deduplication (never overwrite or delete historical items)
  const [existingPermRes, existingTreatRes] = await Promise.all([
    permanentMemoryService.getPermanentMemoriesByUser(userId),
    activeTreatmentService.getActiveTreatmentsByUser(userId, false)
  ]);

  const existingPermanent = existingPermRes.success ? (existingPermRes.data || []) : [];
  const existingTreatments = existingTreatRes.success ? (existingTreatRes.data || []) : [];

  for (const perm of memoryResult.permanentMemories || []) {
    if (isDuplicatePermanentMemory(perm, existingPermanent)) continue;
    const added = await permanentMemoryService.addMemory({
      userId,
      category: perm.category,
      title: perm.title,
      description: perm.description,
      severity: perm.severity
    });
    if (added.success) {
      existingPermanent.push({ category: perm.category, title: perm.title });
    }
  }

  // Persist verified prescription medications extracted in Stage 1 without inventing missing fields
  const savedMedTitles = new Set<string>();
  for (const med of confirmedData.extractedMedications || []) {
    if (!med.medicineName || med.medicineName.toLowerCase() === 'unclear') continue;
    const key = med.medicineName.toLowerCase().trim();
    savedMedTitles.add(key);

    const treatmentCandidate = {
      title: med.medicineName,
      strength: med.strength || '',
      prescriptionDate: confirmedData.documentDate || '',
      startDate: confirmedData.documentDate || ''
    };
    if (isDuplicateTreatmentRecord(treatmentCandidate, existingTreatments)) continue;

    const added = await activeTreatmentService.addTreatment({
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
    if (added.success) {
      existingTreatments.push(treatmentCandidate);
    }
  }

  for (const treat of memoryResult.activeTreatments || []) {
    if (!treat.title) continue;
    if (savedMedTitles.has(treat.title.toLowerCase().trim())) continue;
    const candidate = {
      title: treat.title,
      strength: treat.strength || '',
      prescriptionDate: confirmedData.documentDate || '',
      startDate: confirmedData.documentDate || ''
    };
    if (isDuplicateTreatmentRecord(candidate, existingTreatments)) continue;

    const added = await activeTreatmentService.addTreatment({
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
    if (added.success) {
      existingTreatments.push(candidate);
    }
  }

  for (const temp of memoryResult.temporaryMemories || []) {
    await temporaryMemoryService.addTemporaryMemory({
      userId,
      sessionId: sessionId || 'session_' + Date.now(),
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

export interface AskVirexaWorkflowResult {
  plan: WorkflowPlanResult;
  context: PatientContext;
  reasoning: ReasoningResponse;
  foodGuidance?: FoodGuidanceResult | null;
  medicationReview?: MedicationReconciliationResult | null;
  comparisonResult?: ReportComparisonResult | null;
  comparedRecords?: { recordA: GroundedReportRecord; recordB: GroundedReportRecord } | null;
  reminderProposal?: ReminderProposal | null;
  actionRoute?: string | null;
}

/**
 * WORKFLOW 2: Controlled Ask Virexa Pipeline
 * Planner output determines the actual workflow branch executed.
 */
export async function executeAskVirexaWorkflow(
  userId: string, 
  userQuestion: string, 
  sessionId?: string,
  isDemo = false,
  focusedRecord?: GroundedReportRecord | null
): Promise<AskVirexaWorkflowResult> {
  if (!userId) {
    throw new Error('User authentication required to query HealthPilot.');
  }

  const checkDemo = isDemo || userId === DEMO_USER.uid;

  // Enforce medical safety boundary before planner/workflow dispatch
  if (isIndividualizedClinicalDecisionRequest(userQuestion)) {
    const context = await buildPatientContext(userId, sessionId, checkDemo);
    const reasoning = await executeReasoning(userQuestion, context, focusedRecord);
    return {
      plan: {
        workflow: 'AskMedicalQuestion',
        confidence: 1,
        parameters: {},
        reasoning: 'Blocked individualized clinical/diet/dosing decision request under safety boundary.'
      },
      context,
      reasoning
    };
  }

  const plan = await planUserRequest(userQuestion);
  const context = await buildPatientContext(userId, sessionId, checkDemo);

  switch (plan.workflow) {
    case 'CompareReports': {
      const sortedReports = [...(context.reports || [])].sort((a, b) =>
        String(b.date || '').localeCompare(String(a.date || ''))
      );

      if (sortedReports.length < 2) {
        return {
          plan,
          context,
          reasoning: {
            answer: `Answer:\nAt least two medical reports or timeline records are required to run a comparison. You currently have ${sortedReports.length} record(s) on file.\n\nWhy?\nReport comparison requires an earlier record and a subsequent record to identify objective changes.\n\nSafety Note:\nUpload another medical report or visit the Timeline page once two records are available.`,
            prioritizedHistoryUsed: sortedReports.length > 0,
            generalKnowledgeUsed: false,
            citations: sortedReports.map(r => ({ documentTitle: r.title, documentDate: r.date })),
            disclaimer: 'Requires at least two saved records for comparison.'
          }
        };
      }

      const recordB = focusedRecord || sortedReports[0];
      const recordA = sortedReports.find(r => r.id !== recordB.id && r.title !== recordB.title) || sortedReports[1];
      const comparisonResult = await compareMedicalReports(recordA, recordB);

      const summaryLines = [
        `Comparing "${recordA.title}" (${recordA.date || 'date unspecified'}) with "${recordB.title}" (${recordB.date || 'date unspecified'}):`,
        comparisonResult.summary
      ];
      if (!comparisonResult.unavailable && comparisonResult.trends?.length > 0) {
        summaryLines.push(`Lab/Vital Shifts:\n• ${comparisonResult.trends.join('\n• ')}`);
      }

      return {
        plan,
        context,
        comparisonResult,
        comparedRecords: { recordA, recordB },
        reasoning: {
          answer: `Answer:\n${summaryLines.join('\n\n')}\n\nWhy?\nCompared your stored records via the Report Comparison workflow.\n\nSafety Note:\nThis is an objective summary of differences between your documents, not a diagnosis or treatment recommendation.`,
          prioritizedHistoryUsed: true,
          generalKnowledgeUsed: false,
          citations: [
            { documentTitle: recordA.title, documentDate: recordA.date },
            { documentTitle: recordB.title, documentDate: recordB.date }
          ],
          disclaimer: 'Objective record comparison only. Consult your physician for clinical interpretation.'
        }
      };
    }

    case 'GenerateReminder': {
      const explicitTitle = typeof plan.parameters?.reminderTitle === 'string' ? plan.parameters.reminderTitle.trim() : '';
      const explicitDate = typeof plan.parameters?.dueDate === 'string' ? plan.parameters.dueDate.trim() : '';
      const explicitTime = typeof plan.parameters?.dueTime === 'string' ? plan.parameters.dueTime.trim() : '';

      const reminderProposal: ReminderProposal = {
        title: explicitTitle || '',
        type: /appointment|visit|follow/i.test(userQuestion) ? 'Appointment' : 'Medication',
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(explicitDate) ? explicitDate : '',
        dueTime: /^\d{2}:\d{2}$/.test(explicitTime) ? explicitTime : '',
        repeat: 'None',
        notes: 'Requires your explicit confirmation before saving. Virexa never invents medicine schedules.',
        needsUserInput: !explicitTitle || !explicitDate
      };

      const documentedMeds = (context.medicines || [])
        .map(m => `${m.title}${m.dosage ? ` (${m.dosage}` : ''}${m.frequency ? `, ${m.frequency})` : m.dosage ? ')' : ''}`)
        .filter(Boolean);

      return {
        plan,
        context,
        reminderProposal,
        reasoning: {
          answer: `Answer:\nTo avoid inventing a schedule, please confirm the exact reminder title, date, and time in the confirmation form below before saving.${documentedMeds.length > 0 ? `\n\nDocumented medications on file: ${documentedMeds.join('; ')}.` : ''}\n\nWhy?\nVirexa only creates medication or follow-up reminders from explicitly documented and user-confirmed instructions.\n\nSafety Note:\nVerify reminder times against your doctor's prescription label.`,
          prioritizedHistoryUsed: documentedMeds.length > 0,
          generalKnowledgeUsed: false,
          citations: [],
          disclaimer: 'Reminders are saved only after explicit user confirmation.'
        }
      };
    }

    case 'UploadMedicalRecord':
      return {
        plan,
        context,
        actionRoute: '/upload',
        reasoning: {
          answer: `Answer:\nYou can upload your medical report or prescription on the Upload Records page, where Virexa extracts details for your confirmation before saving.\n\nWhy?\nThe Upload workflow requires selecting a file (PDF, PNG, JPG, WEBP, or TXT) and reviewing the extracted fields.\n\nSafety Note:\nAlways verify extracted values and dosages during the review step before saving.`,
          prioritizedHistoryUsed: false,
          generalKnowledgeUsed: false,
          citations: [],
          disclaimer: 'Use the Upload Records page to upload and confirm documents.'
        }
      };

    case 'UpdateProfile':
      return {
        plan,
        context,
        actionRoute: '/profile',
        reasoning: {
          answer: `Answer:\nYou can review and update your allergies, chronic conditions, biometrics, and emergency contacts on the Profile page.\n\nWhy?\nProfile updates require explicit confirmation in Patient Profile & Clinical Settings.\n\nSafety Note:\nKeep allergy and emergency contact information accurate and up to date.`,
          prioritizedHistoryUsed: false,
          generalKnowledgeUsed: false,
          citations: [],
          disclaimer: 'Profile changes are managed directly on the Profile page.'
        }
      };

    case 'ReconcileMedications': {
      const medicationReview = await executeMedicationReconciliation(context);
      return {
        plan,
        context,
        medicationReview,
        reasoning: {
          answer: medicationReview.shortSummary,
          prioritizedHistoryUsed: medicationReview.medicationsInspected.length > 0,
          generalKnowledgeUsed: medicationReview.issues.some(i => i.kind === 'potential_interaction'),
          citations: context.reports
            .filter(r => r.category === 'Prescription' || (r.extractedMedications && r.extractedMedications.length > 0))
            .slice(0, 5)
            .map(r => ({ documentTitle: r.title, documentDate: r.date })),
          disclaimer: medicationReview.disclaimer
        }
      };
    }

    case 'FoodGuidance': {
      const foodGuidance = await executeFoodGuidance(userQuestion, context, {
        foodHint: typeof plan.parameters?.foodItem === 'string' ? plan.parameters.foodItem : undefined,
        isDemo: checkDemo
      });

      const verdictLabel =
        foodGuidance.verdict === 'YES'
          ? 'YES'
          : foodGuidance.verdict === 'NO'
          ? 'NO'
          : 'NEEDS REVIEW';

      return {
        plan,
        context,
        foodGuidance,
        reasoning: {
          answer: `${verdictLabel} — ${foodGuidance.shortAnswer}`,
          prioritizedHistoryUsed: foodGuidance.recordsAvailable,
          generalKnowledgeUsed: foodGuidance.evidenceSources.length > 0,
          citations: context.reports.slice(0, 4).map(r => ({
            documentTitle: r.title,
            documentDate: r.date
          })),
          disclaimer: 'Condition-aware food guidance only. Not a diet plan or medical prescription.'
        }
      };
    }

    case 'AskMedicalQuestion':
    case 'RetrieveHistory': {
      const reasoning = await executeReasoning(userQuestion, context, focusedRecord);
      return {
        plan,
        context,
        reasoning
      };
    }

    default:
      return {
        plan,
        context,
        reasoning: {
          answer: `Answer:\nI could not match your request to a supported workflow. I can currently help explain your uploaded medical reports and prescriptions, compare two saved reports, or set a confirmed reminder.\n\nWhy?\nYour request appeared ambiguous or outside currently supported workflows.\n\nSafety Note:\nFor individualized medical advice, diet plans, or medication changes, please consult your doctor or pharmacist.`,
          prioritizedHistoryUsed: false,
          generalKnowledgeUsed: false,
          citations: [],
          disclaimer: 'Unsupported or ambiguous workflow.'
        }
      };
  }
}
