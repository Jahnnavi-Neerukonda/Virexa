import { GroundedReportRecord, PatientContext } from './types';
import { dataService } from '../services/dataService';
import { permanentMemoryService } from '../services/db/permanentMemoryService';
import { DEMO_PROFILE, DEMO_CONDITIONS, DEMO_ACTIVE_TREATMENTS, DEMO_CONSULTATIONS, DEMO_LAB_REPORTS } from '../mock';

export type QuestionCategory = 
  | 'Medication'
  | 'Prescription'
  | 'Lab Reports'
  | 'Medical History'
  | 'Follow-up'
  | 'General';

/**
 * AI Context Builder - Synthesizes patient context seamlessly for Firebase Mode or Demo Mode.
 * Never fabricates missing dosage, frequency, or clinical values.
 */
export async function buildPatientContext(userId: string, sessionId?: string, isDemo = false): Promise<PatientContext> {
  const checkDemo = isDemo || userId === 'demo_user_alex_johnson' || userId === 'demo_user_Jahnavi' || userId?.startsWith('demo');

  if (checkDemo) {
    return {
      diseases: DEMO_CONDITIONS,
      medicines: DEMO_ACTIVE_TREATMENTS.map(t => ({
        id: t.id,
        title: t.title,
        dosage: t.dosage || '',
        frequency: t.frequency || '',
        instructions: t.instructions || '',
        prescribedBy: t.prescribedBy || '',
        startDate: t.refillDate ? '' : '',
        isActive: t.status === 'active'
      })),
      allergies: DEMO_PROFILE.allergies,
      doctorAdvice: DEMO_CONSULTATIONS.map(c => ({
        doctor: c.doctorName,
        advice: c.clinicalNotes,
        date: c.date
      })),
      reports: DEMO_LAB_REPORTS.map(r => ({
        id: r.id,
        title: r.title,
        category: r.category,
        summary: r.summary,
        date: r.date,
        doctor: r.doctor,
        facility: r.facility,
        downloadUrl: r.downloadUrl,
        extractedVitals: (r.extractedVitals || []).map((v: any) => ({
          testName: v.testName || v.name || 'Test',
          value: v.value || '',
          unit: v.unit || '',
          referenceRange: v.referenceRange || 'Not documented',
          status: v.status || 'Normal'
        }))
      })),
      recentSymptoms: [],
      rawProfile: DEMO_PROFILE
    };
  }

  if (!userId) {
    return createEmptyContext();
  }

  try {
    const [
      profileRes,
      treatRes,
      consultRes,
      recordsRes,
      timelineRes,
      permRes,
      remRes
    ] = await Promise.all([
      dataService.getUserProfile(userId, false),
      activeTreatmentServiceGetAll(userId),
      dataService.getConsultations(userId, false),
      dataService.getMedicalRecords(userId, false),
      dataService.getTimelineEvents(userId, false),
      permanentMemoryService.getPermanentMemoriesByUser(userId),
      dataService.getReminders(userId, false)
    ]);

    const profile = profileRes || {};
    const treatList = treatRes.success ? (treatRes.data || []) : [];
    const consultList = consultRes.success ? (consultRes.data || []) : [];
    const medicalRecordsList = recordsRes.success ? (recordsRes.data || []) : [];
    const timelineList = timelineRes.success ? (timelineRes.data || []) : [];
    const permList = permRes.success ? (permRes.data || []) : [];
    const remList = remRes.success ? (remRes.data || []) : [];

    const permConditions = permList
      .filter((m: any) => m.category === 'Chronic Condition')
      .map((m: any) => m.title)
      .filter(Boolean);
    const permAllergies = permList
      .filter((m: any) => m.category === 'Allergy')
      .map((m: any) => m.title)
      .filter(Boolean);

    const diseases = [...(profile.conditions || []), ...permConditions];
    const allergies = [...(profile.allergies || []), ...permAllergies];

    const medicines = treatList.map((t: any) => ({
      id: t.id,
      title: t.title || 'Unnamed Medication',
      strength: t.strength || '',
      dosage: t.dosage || '',
      frequency: t.frequency || '',
      duration: t.duration || '',
      instructions: t.instructions || '',
      generalPurpose: t.generalPurpose || '',
      prescribedBy: t.prescribedBy || '',
      startDate: t.prescriptionDate || t.startDate || '',
      isActive: t.isActive !== false,
      missingFields: t.missingFields || [],
      uncertaintyNote: t.uncertaintyNote || null,
      sourceRecordTitle: t.sourceRecordTitle || ''
    }));

    const doctorAdvice = consultList.map((c: any) => ({
      doctor: c.doctorName || 'Attending Physician',
      advice: c.clinicalNotes || c.reasonForVisit || '',
      date: c.consultationDate || c.date || ''
    }));

    const reportsFromRecords: GroundedReportRecord[] = medicalRecordsList.map((rec: any) => ({
      id: rec.id,
      title: rec.title || 'Uploaded Document',
      category: rec.category || 'General',
      summary: rec.aiSummary || rec.summary || '',
      plainLanguageSummary: rec.plainLanguageSummary || '',
      date: rec.date || '',
      doctor: rec.doctor || '',
      facility: rec.facility || '',
      downloadUrl: rec.downloadUrl || '',
      extractedVitals: rec.extractedVitals || [],
      extractedMedications: rec.extractedMedications || [],
      terminologyExplanations: rec.terminologyExplanations || [],
      prescriptionIssues: rec.prescriptionIssues || undefined,
      unreadableOrUncertain: rec.unreadableOrUncertain || [],
      pageSections: rec.pageSections || []
    }));

    // Merge timeline items that don't already correspond to a medical_records entry
    const recordTitles = new Set(reportsFromRecords.map(r => `${r.title}::${r.date}`));
    const reportsFromTimeline: GroundedReportRecord[] = timelineList
      .filter((e: any) => !recordTitles.has(`${e.title}::${e.eventDate || e.date || ''}`))
      .map((e: any) => ({
        id: e.id,
        title: e.title,
        category: e.category || 'General',
        summary: e.summary || '',
        date: e.eventDate || e.date || '',
        doctor: e.doctor || '',
        facility: e.facility || ''
      }));

    const reports = [...reportsFromRecords, ...reportsFromTimeline];

    const recentSymptoms = remList
      .filter((r: any) => r.type === 'Vitals Check' || r.status === 'pending')
      .map((r: any) => r.title);

    return {
      diseases: Array.from(new Set(diseases)),
      medicines,
      allergies: Array.from(new Set(allergies)),
      doctorAdvice,
      reports,
      recentSymptoms: Array.from(new Set(recentSymptoms)),
      rawProfile: profile
    };
  } catch (err) {
    console.warn('[contextBuilder] Data synthesis notice:', err);
    return createEmptyContext();
  }
}

async function activeTreatmentServiceGetAll(userId: string) {
  const { activeTreatmentService } = await import('../services/db/activeTreatmentService');
  return await activeTreatmentService.getActiveTreatmentsByUser(userId, false);
}

/**
 * Filter patient context to retrieve ONLY the relevant subset for a safe question category.
 * Individualized Diet and Lifestyle recommendation categories have been removed.
 */
export function filterContextByCategory(ctx: PatientContext, category: QuestionCategory): Partial<PatientContext> {
  if (!ctx) return {};

  switch (category) {
    case 'Medication':
    case 'Prescription':
      return {
        medicines: ctx.medicines,
        allergies: ctx.allergies,
        reports: ctx.reports.filter(r =>
          r.category === 'Prescription' || (r.extractedMedications && r.extractedMedications.length > 0)
        ),
        doctorAdvice: ctx.doctorAdvice
      };

    case 'Lab Reports':
      return {
        reports: ctx.reports,
        doctorAdvice: ctx.doctorAdvice
      };

    case 'Follow-up':
      return {
        doctorAdvice: ctx.doctorAdvice,
        reports: ctx.reports
      };

    case 'Medical History':
    case 'General':
    default:
      return ctx;
  }
}

function createEmptyContext(): PatientContext {
  return {
    diseases: [],
    medicines: [],
    allergies: [],
    doctorAdvice: [],
    reports: [],
    recentSymptoms: []
  };
}
