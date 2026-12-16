import { executeGeminiPrompt, isGeminiAvailable } from './geminiClient';

export interface ReportComparisonResult {
  newFindings: string[];
  removedMedications: string[];
  addedMedications: string[];
  trends: string[];
  summary: string;
  unavailable?: boolean;
}

const REPORT_COMPARISON_PROMPT = `You are the Virexa Agentic AI Report Comparator.
Your task is to compare two medical consultations/reports provided by the user.

COMPARISON TARGETS:
1. Diagnosis differences
2. Medicines (added or removed medications)
3. Lab values & vitals (numerical trends or status shifts)
4. Follow-up instructions

STRICT CONSTRAINTS:
- DO NOT provide medical conclusions, medical advice, or new diagnoses.
- DO NOT invent findings, medications, or lab shifts not present in Record A and Record B.
- ONLY summarize objective, factual differences found between Record A and Record B.
- Return ONLY a valid JSON object matching this schema:

{
  "newFindings": ["New diagnosis or clinical finding present in Record B but not Record A"],
  "removedMedications": ["Medications present in Record A but omitted in Record B"],
  "addedMedications": ["New medications prescribed in Record B"],
  "trends": ["Shift in lab values or vitals e.g. Total Cholesterol decreased from 210 to 185 mg/dL"],
  "summary": "Objective 2-sentence summary comparing Record A and Record B."
}`;

/**
 * AI Report Comparator - Compares two medical consultation or report documents from Firestore.
 * Never fabricates fallback trends or medications when Gemini is unavailable.
 */
export async function compareMedicalReports(
  recordA: Record<string, any>, 
  recordB: Record<string, any>
): Promise<ReportComparisonResult> {
  if (!recordA || !recordB) {
    return {
      newFindings: [],
      removedMedications: [],
      addedMedications: [],
      trends: [],
      summary: 'Two valid records are required to run a comparison.',
      unavailable: true
    };
  }

  if (!isGeminiAvailable()) {
    return {
      newFindings: [],
      removedMedications: [],
      addedMedications: [],
      trends: [],
      summary: 'AI report comparison is currently unavailable because Gemini API is not configured. No comparison data was fabricated.',
      unavailable: true
    };
  }

  try {
    const promptPayload = `${REPORT_COMPARISON_PROMPT}

=================== RECORD A (Earlier / Base Record) ===================
${JSON.stringify(recordA, null, 2)}

=================== RECORD B (Later / Recent Record) ===================
${JSON.stringify(recordB, null, 2)}`;

    const rawJSON = await executeGeminiPrompt(promptPayload, true);
    const parsed = JSON.parse(rawJSON.replace(/```json|```/g, '').trim());

    if (parsed && Array.isArray(parsed.newFindings)) {
      return parsed as ReportComparisonResult;
    }
    throw new Error('Unexpected comparison JSON format.');
  } catch (err: any) {
    console.warn('[reportComparator] Gemini comparison failed:', err);
    return {
      newFindings: [],
      removedMedications: [],
      addedMedications: [],
      trends: [],
      summary: `AI report comparison could not be completed (${err?.message || 'service unavailable'}). No clinical differences were guessed or fabricated.`,
      unavailable: true
    };
  }
}
