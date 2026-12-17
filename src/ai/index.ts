/**
 * Virexa Agentic AI Healthcare Architecture
 * 
 * Central export of all modular AI sub-agents and workflows:
 * 1. Planner          - Decides workflow without answering user
 * 2. Intake           - Medical document & prescription OCR & structured JSON extraction
 * 3. Memory           - Classifies info into 4 memory tiers without direct storage
 * 4. Context          - Synthesizes Firestore patient history & uploaded records
 * 5. Reasoning        - Grounded document/prescription Q&A with strict safety boundaries
 * 6. ReportComparator - Compares 2 consultations/reports (Zero-Diagnosis Rule)
 */

export * from './types';
export { getGeminiModelName, getGeminiModelDisplayName, isGeminiAvailable, executeMedicalIntakeProxy } from './geminiClient';
export { planUserRequest } from './planner';
export { processMedicalIntake } from './intake';
export { classifyMemory } from './memory';
export { buildPatientContext } from './contextBuilder';
export { executeReasoning, isIndividualizedClinicalDecisionRequest } from './reasoning';
export {
  executeFoodGuidance,
  analyzeFoodMedicalContext,
  evaluateAllergySafety,
  validateFoodGuidanceOutput,
  isOutOfScopeDietPlanRequest,
  extractFoodTopic
} from './foodGuidanceAgent';
export { compareMedicalReports } from './reportComparator';
export type { ReportComparisonResult } from './reportComparator';
export {
  executeMedicationReconciliation,
  reconcileMedicationsDeterministic,
  resolveActiveIngredient,
  collectMedicationSnapshots
} from './medicationReconciler';
export { extractConsultationForReview } from './consultationAgent';
export { executeUploadWorkflowStage1, executeUploadWorkflowStage2, executeAskVirexaWorkflow } from './workflows';
export type { AskVirexaWorkflowResult } from './workflows';
