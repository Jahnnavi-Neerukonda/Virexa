/**
 * Agentic AI Healthcare System - Type Definitions
 */

export type WorkflowType = 
  | 'UploadMedicalRecord'
  | 'AskMedicalQuestion'
  | 'FoodGuidance'
  | 'ReconcileMedications'
  | 'UpdateProfile'
  | 'GenerateReminder'
  | 'RetrieveHistory'
  | 'CompareReports';

export interface WorkflowPlanResult {
  workflow: WorkflowType;
  confidence: number;
  parameters: Record<string, any>;
  reasoning: string;
}

export interface ExtractedVital {
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: 'Normal' | 'High' | 'Low' | 'Flagged' | 'Unclear' | 'Not Documented';
  sourceSection?: string;
  uncertaintyNote?: string | null;
}

export interface TerminologyExplanation {
  term: string;
  plainExplanation: string;
  sourceSection?: string;
}

export interface DietaryInstruction {
  instruction: string;
  condition?: string;
  sourceRecordTitle?: string;
  date?: string;
  sourceSection?: string;
}

export interface ExtractedMedication {
  medicineName: string;
  strength: string;
  dosageInstructions: string;
  frequency: string;
  duration: string;
  route?: string;
  generalPurpose: string;
  missingFields?: string[];
  uncertaintyNote?: string | null;
  sourceSection?: string;
}

export interface PrescriptionIssues {
  unclearHandwriting: string[];
  missingDetails: string[];
  conflictingDetails: string[];
}

export interface DocumentPageSection {
  pageOrSection: string;
  summary: string;
}

export interface ExtractedMedicalData {
  documentTitle: string;
  category: 'Lab Report' | 'Prescription' | 'Imaging' | 'Discharge Summary' | 'Vaccination' | 'Doctor Note';
  documentDate: string;
  physicianName?: string | null;
  facilityName?: string | null;
  summary: string;
  plainLanguageSummary?: string;
  extractedVitals: ExtractedVital[];
  terminologyExplanations?: TerminologyExplanation[];
  dietaryInstructions?: DietaryInstruction[];
  extractedMedications?: ExtractedMedication[];
  prescriptionIssues?: PrescriptionIssues;
  unreadableOrUncertain?: string[];
  pageSections?: DocumentPageSection[];
  flaggedAnomalies: string[];
  tags: string[];
  confidenceScore: number;
}

export interface PermanentMemoryItem {
  category: 'Chronic Condition' | 'Allergy' | 'Surgical History' | 'Baseline Vital' | 'Family History';
  title: string;
  description: string;
  severity: 'Mild' | 'Moderate' | 'High' | 'Critical';
}

export interface ActiveTreatmentItem {
  title: string;
  type: 'Medication' | 'Physical Therapy' | 'Dietary' | 'Supplement';
  strength?: string;
  dosage: string;
  frequency: string;
  duration?: string;
  instructions: string;
  generalPurpose?: string;
  missingFields?: string[];
  uncertaintyNote?: string | null;
  prescriptionDate?: string;
  sourceRecordId?: string;
  sourceRecordTitle?: string;
  prescribedBy?: string;
}

export interface TemporaryMemoryItem {
  queryText: string;
  tempSymptomTags: string[];
  responseSummary: string;
}

export interface MemoryClassificationResult {
  permanentMemories: PermanentMemoryItem[];
  activeTreatments: ActiveTreatmentItem[];
  temporaryMemories: TemporaryMemoryItem[];
  ignoredItems: string[];
  classificationUnavailable?: boolean;
  errorMessage?: string;
}

export interface GroundedReportRecord {
  id?: string;
  title: string;
  category: string;
  summary: string;
  plainLanguageSummary?: string;
  date: string;
  doctor?: string;
  facility?: string;
  downloadUrl?: string;
  extractedVitals?: ExtractedVital[];
  extractedMedications?: ExtractedMedication[];
  terminologyExplanations?: TerminologyExplanation[];
  dietaryInstructions?: DietaryInstruction[];
  prescriptionIssues?: PrescriptionIssues;
  unreadableOrUncertain?: string[];
  pageSections?: DocumentPageSection[];
}

export interface PatientContext {
  diseases: string[];
  medicines: Array<{
    id?: string;
    title: string;
    strength?: string;
    dosage: string;
    frequency: string;
    duration?: string;
    instructions?: string;
    generalPurpose?: string;
    prescribedBy?: string;
    startDate?: string;
    isActive?: boolean;
    missingFields?: string[];
    uncertaintyNote?: string | null;
    sourceRecordTitle?: string;
  }>;
  allergies: string[];
  doctorAdvice: Array<{ doctor: string; advice: string; date: string }>;
  dietaryInstructions?: DietaryInstruction[];
  reports: GroundedReportRecord[];
  recentSymptoms: string[];
  temporaryMemories?: Array<{
    id?: string;
    queryText: string;
    tempSymptomTags: string[];
    responseSummary: string;
  }>;
  rawProfile?: any;
}

export interface ReminderProposal {
  title: string;
  type: 'Medication' | 'Appointment' | 'Lab Test' | 'Vitals Check';
  dueDate: string;
  dueTime: string;
  repeat: 'None' | 'Daily' | 'Weekly' | 'Monthly';
  notes?: string;
  needsUserInput?: boolean;
}

export interface ReasoningCitation {
  documentTitle: string;
  documentDate?: string;
  section?: string;
}

export interface ReasoningResponse {
  answer: string;
  prioritizedHistoryUsed: boolean;
  generalKnowledgeUsed: boolean;
  refusedUnsafeRecommendation?: boolean;
  citations?: ReasoningCitation[];
  disclaimer: string;
}

export type FoodGuidanceVerdict = 'YES' | 'NO' | 'NEEDS_REVIEW';

export interface NutritionReferenceSource {
  sourceName: string;
  sourceUrl?: string;
  category?: 'NUTRITION_FACT' | 'CLINICAL_GUIDELINE' | 'EVIDENCE_GAP';
  provenance?: string;
  detail: string;
}

export interface FoodGuidanceResult {
  verdict: FoodGuidanceVerdict;
  foodItem?: string | null;
  shortAnswer: string;
  whyExplanation: string;
  beneficialSuggestions?: string[];
  moderationNotes?: string[];
  patientRecordsUsed: string[];
  recordsAvailable: boolean;
  hasConflictingRecords?: boolean;
  hasOutdatedRecords?: boolean;
  allergyUncertainty?: boolean;
  usdaLookupUsed?: boolean;
  scopeBlocked?: boolean;
  warnings: string[];
  evidenceSources: NutritionReferenceSource[];
}

export interface MedicationEntrySnapshot {
  id: string;
  rawName: string;
  canonicalIngredient: string;
  drugClass?: string;
  strength: string;
  dosage: string;
  frequency: string;
  duration: string;
  prescribedBy: string;
  prescriptionDate: string;
  sourceRecordTitle: string;
  isActive: boolean;
  missingFields: string[];
  uncertaintyNote?: string | null;
}

export interface MedicationReconciliationIssue {
  kind:
    | 'duplicate_active_ingredient'
    | 'conflicting_dosage'
    | 'conflicting_frequency'
    | 'potential_interaction'
    | 'missing_or_unclear_details'
    | 'dated_or_unconfirmed_prescription';
  severity: 'high' | 'moderate' | 'info';
  title: string;
  summary: string;
  medicationsInvolved: string[];
  actionForClinician: string;
}

export interface MedicationReconciliationResult {
  overallStatus: 'NO_ISSUES_FOUND' | 'REVIEW_RECOMMENDED' | 'INSUFFICIENT_RECORDS';
  shortSummary: string;
  medicationsInspected: MedicationEntrySnapshot[];
  issues: MedicationReconciliationIssue[];
  doctorReviewChecklist: string[];
  aiSummaryUsed: boolean;
  disclaimer: string;
}

export interface ConsultationExtractionDraft {
  originalTranscript: string;
  languageCode: string;
  translatedSummary: string;
  doctorName: string;
  specialty: string;
  facility: string;
  consultationDate: string;
  reasonForVisit: string;
  diagnoses: string[];
  instructions: string[];
  followUpDate: string;
  extractedMedicines: Array<{
    medicineName: string;
    strength: string;
    dosage: string;
    frequency: string;
    duration: string;
    uncertaintyNote?: string | null;
  }>;
  uncertaintyNotes: string[];
  aiExtractionUsed: boolean;
  extractionUnavailableReason?: string;
}
