import { MemoryClassificationResult, ExtractedMedicalData } from './types';
import { executeGeminiPrompt, isGeminiAvailable } from './geminiClient';

const MEMORY_CLASSIFICATION_PROMPT = `You are the Virexa Agentic AI Memory Module.
Classify ONLY explicitly documented clinical information into EXACTLY ONE of four memory categories:

1. PermanentMemory: Long-term history (chronic conditions, allergies, past surgeries, baseline lab vitals).
2. ActiveTreatment: Documented medical prescriptions/treatments explicitly present in the input (leave missing dosage/frequency empty "" rather than guessing).
3. TemporaryMemory: Short-term contextual information for current session (acute symptoms, query notes).
4. Ignore: Administrative text, facility addresses, routine boilerplate.

RULES:
- DO NOT invent conditions, allergies, or medications not explicitly present in the input data.
- DO NOT fill in default dosages or frequencies if they are missing or "Not documented".
- DO NOT store data directly.

Return ONLY JSON matching schema:
{
  "permanentMemories": [{ "category": "Chronic Condition", "title": "Title", "description": "Desc", "severity": "Mild" }],
  "activeTreatments": [{ "title": "Med", "type": "Medication", "strength": "", "dosage": "", "frequency": "", "duration": "", "instructions": "" }],
  "temporaryMemories": [{ "queryText": "Txt", "tempSymptomTags": [], "responseSummary": "Sum" }],
  "ignoredItems": []
}`;

/**
 * AI Memory Module - Pure classification engine without direct storage side-effects.
 * Never fabricates fallback conditions or prescriptions when Gemini is unavailable.
 */
export async function classifyMemory(
  extractedData: ExtractedMedicalData | Record<string, any>
): Promise<MemoryClassificationResult> {
  if (!isGeminiAvailable()) {
    return {
      permanentMemories: [],
      activeTreatments: [],
      temporaryMemories: [],
      ignoredItems: [],
      classificationUnavailable: true,
      errorMessage: 'Gemini AI unavailable; automatic memory classification skipped without fabricating data.'
    };
  }

  try {
    const prompt = `${MEMORY_CLASSIFICATION_PROMPT}\n\nData: ${JSON.stringify(extractedData, null, 2)}`;
    const rawJSON = await executeGeminiPrompt(prompt, true);
    const parsed = JSON.parse(rawJSON.replace(/```json|```/g, '').trim());
    return {
      permanentMemories: Array.isArray(parsed?.permanentMemories) ? parsed.permanentMemories : [],
      activeTreatments: Array.isArray(parsed?.activeTreatments) ? parsed.activeTreatments : [],
      temporaryMemories: Array.isArray(parsed?.temporaryMemories) ? parsed.temporaryMemories : [],
      ignoredItems: Array.isArray(parsed?.ignoredItems) ? parsed.ignoredItems : []
    };
  } catch (err: any) {
    console.warn('[memory] Gemini memory classification unavailable:', err);
    return {
      permanentMemories: [],
      activeTreatments: [],
      temporaryMemories: [],
      ignoredItems: [],
      classificationUnavailable: true,
      errorMessage: err?.message || 'Memory classification unavailable.'
    };
  }
}
