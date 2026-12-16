import { executeReasoning, processMedicalIntake } from '../ai';

/**
 * Ask HealthPilot AI a safe medical document or general health question.
 */
export const queryHealthPilot = async (userPrompt, patientContext = null) => {
  const result = await executeReasoning(userPrompt, patientContext || {
    diseases: [],
    medicines: [],
    allergies: [],
    doctorAdvice: [],
    reports: [],
    recentSymptoms: []
  });
  return result.answer;
};

/**
 * Extract structured medical JSON from an uploaded PDF or image file via Agentic AI Intake module.
 */
export const extractMedicalDocumentData = async (fileOrBase64, fileType, fileName = '') => {
  return await processMedicalIntake(fileOrBase64, fileType, fileName);
};
