import { executeGeminiPrompt, isGeminiAvailable } from './geminiClient';
import { ConsultationExtractionDraft } from './types';

const CONSULTATION_EXTRACTION_PROMPT = `You are the Virexa Consultation Documentation Assistant.
Extract ONLY what was explicitly discussed in this doctor-patient consultation transcript or visit note.

CRITICAL RULES:
1. NEVER invent medicines, dosages, frequencies, durations, diagnoses, or follow-up dates.
2. Preserve "Not documented" or "" if a detail was not clearly stated.
3. Support multilingual transcripts (if spoken in Hindi, Tamil, Telugu, Spanish, etc., keep the medicine names accurate and write translatedSummary in simple, clear English while noting uncertainty if anything was unclear).
4. Mark extracted instructions as requiring patient review & confirmation before saving.

Return ONLY valid JSON:
{
  "translatedSummary": "Short plain-English summary of what the doctor discussed",
  "doctorName": "Doctor name if mentioned, else ''",
  "specialty": "Specialty if mentioned, else ''",
  "facility": "Clinic/hospital if mentioned, else ''",
  "consultationDate": "YYYY-MM-DD if explicitly mentioned, else ''",
  "reasonForVisit": "Main symptom or visit reason",
  "diagnoses": ["Only explicitly stated diagnoses or assessments"],
  "instructions": ["Explicit instructions stated by the clinician"],
  "followUpDate": "YYYY-MM-DD ONLY if a specific follow-up date is stated, else ''",
  "extractedMedicines": [
    {
      "medicineName": "Exact medicine discussed",
      "strength": "Strength if stated else 'Not documented'",
      "dosage": "Dosage if stated else 'Not documented'",
      "frequency": "Frequency if stated else 'Not documented'",
      "duration": "Duration if stated else 'Not documented'",
      "uncertaintyNote": "Null or note if dose/frequency/name sounded unclear"
    }
  ],
  "uncertaintyNotes": ["Any unclear or ambiguous items requiring user/doctor confirmation"]
}`;

function extractDeterministicDraft(
  transcript: string,
  languageCode: string,
  unavailableReason?: string
): ConsultationExtractionDraft {
  const clean = (transcript || '').trim();
  const dateMatch = clean.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const followUpLine = clean
    .split(/[\n.!?]+/)
    .find(line => /follow[\s-]?up|next\s+visit|return\s+on|revisit/i.test(line));

  const uncertaintyNotes = [
    unavailableReason
      ? `AI consultation extraction unavailable (${unavailableReason}). Your original transcript is preserved; review and fill structured fields manually below before saving.`
      : 'Review every field against your doctor’s visit instructions before confirming.'
  ];

  return {
    originalTranscript: clean,
    languageCode: languageCode || 'en-US',
    translatedSummary: clean ? clean.slice(0, 260) + (clean.length > 260 ? '...' : '') : '',
    doctorName: '',
    specialty: '',
    facility: '',
    consultationDate: dateMatch?.[1] || new Date().toISOString().split('T')[0],
    reasonForVisit: followUpLine ? followUpLine.trim() : '',
    diagnoses: [],
    instructions: clean ? clean.split(/\n+/).map(s => s.trim()).filter(Boolean).slice(0, 4) : [],
    followUpDate: '',
    extractedMedicines: [],
    uncertaintyNotes,
    aiExtractionUsed: false,
    extractionUnavailableReason: unavailableReason
  };
}

/**
 * Processes a consented doctor-patient consultation transcript (typed or speech-recognized)
 * into a review-only draft that NEVER auto-saves uncertain medical instructions.
 */
export async function extractConsultationForReview({
  transcript,
  languageCode = 'en-US',
  consentConfirmed,
  runPrompt
}: {
  transcript: string;
  languageCode?: string;
  consentConfirmed: boolean;
  runPrompt?: (prompt: string, jsonMode: boolean) => Promise<string>;
}): Promise<ConsultationExtractionDraft> {
  if (!consentConfirmed) {
    throw new Error('Explicit patient/clinician recording consent is required before processing consultation audio or notes.');
  }

  const clean = (transcript || '').trim();
  if (!clean) {
    throw new Error('Please record or type the consultation notes before extracting.');
  }

  const runner = runPrompt || (isGeminiAvailable() ? executeGeminiPrompt : null);
  if (!runner) {
    return extractDeterministicDraft(clean, languageCode, 'Sign in with Google for live Gemini 4 Hydrogen extraction');
  }

  try {
    const prompt = `${CONSULTATION_EXTRACTION_PROMPT}

INPUT LANGUAGE: ${languageCode}
ORIGINAL CONSULTATION TRANSCRIPT:
"""
${clean}
"""`;

    const raw = await runner(prompt, true);
    const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());

    const meds = Array.isArray(parsed?.extractedMedicines)
      ? parsed.extractedMedicines.map((m: any) => ({
          medicineName: String(m?.medicineName || 'Unclear').trim(),
          strength: String(m?.strength || 'Not documented').trim(),
          dosage: String(m?.dosage || 'Not documented').trim(),
          frequency: String(m?.frequency || 'Not documented').trim(),
          duration: String(m?.duration || 'Not documented').trim(),
          uncertaintyNote: m?.uncertaintyNote || null
        }))
      : [];

    const followUpRaw = typeof parsed?.followUpDate === 'string' ? parsed.followUpDate.trim() : '';
    const validFollowUp = /^\d{4}-\d{2}-\d{2}$/.test(followUpRaw) ? followUpRaw : '';

    const consultDateRaw = typeof parsed?.consultationDate === 'string' ? parsed.consultationDate.trim() : '';
    const validConsultDate = /^\d{4}-\d{2}-\d{2}$/.test(consultDateRaw)
      ? consultDateRaw
      : new Date().toISOString().split('T')[0];

    return {
      originalTranscript: clean,
      languageCode,
      translatedSummary: String(parsed?.translatedSummary || '').trim(),
      doctorName: String(parsed?.doctorName || '').trim(),
      specialty: String(parsed?.specialty || '').trim(),
      facility: String(parsed?.facility || '').trim(),
      consultationDate: validConsultDate,
      reasonForVisit: String(parsed?.reasonForVisit || '').trim(),
      diagnoses: Array.isArray(parsed?.diagnoses) ? parsed.diagnoses.filter(Boolean).map(String) : [],
      instructions: Array.isArray(parsed?.instructions) ? parsed.instructions.filter(Boolean).map(String) : [],
      followUpDate: validFollowUp,
      extractedMedicines: meds,
      uncertaintyNotes: Array.isArray(parsed?.uncertaintyNotes) ? parsed.uncertaintyNotes.filter(Boolean).map(String) : [],
      aiExtractionUsed: true
    };
  } catch (err: any) {
    console.warn('[consultationAgent] Extraction error:', err);
    return extractDeterministicDraft(clean, languageCode, err?.message || 'Gemini service unavailable');
  }
}
