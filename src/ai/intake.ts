import { ExtractedMedicalData } from './types';
import { executeMedicalIntakeProxy, isGeminiAvailable } from './geminiClient';

const MEDICAL_EXTRACTION_PROMPT = `You are the Virexa Agentic AI Medical Document & Prescription Intake Module.
Analyze the uploaded medical document (Lab Report, Prescription, Imaging, Discharge Summary, Vaccination Record, or Doctor Note).

CRITICAL ACCURACY & SAFETY RULES:
1. NEVER invent, guess, or assume any test value, unit, reference range, medicine name, strength, dosage, frequency, or duration.
2. If any field on the document is unreadable, blurry, cut off, handwritten unclearly, or missing, write "Not documented" or "Unclear" and explicitly list it in "unreadableOrUncertain" and/or "prescriptionIssues".
3. Preserve the exact relationship between each testName, value, unit, and referenceRange.
4. For medical terminology found in the document, provide clear, plain-language explanations in "terminologyExplanations".
5. For prescriptions or medication orders:
   - Extract ONLY what is explicitly documented by the prescriber into "extractedMedications" (medicineName, strength, dosageInstructions, frequency, duration, route).
   - Provide reliable general educational reference info in "generalPurpose" (what that medicine is generally used for) — NEVER claim it as the doctor's specific reason unless stated on the prescription.
   - Populate "missingFields" on each medication for any missing strength, dosageInstructions, frequency, or duration.
   - Populate "prescriptionIssues" with any unclear handwriting, missing dosage/duration/strength details, or conflicting instructions within the document.
6. Provide "pageSections" referencing which page or section (e.g., "Page 1 - Complete Blood Count", "Rx Section") contains each set of findings.

Return ONLY a clean JSON object with NO markdown formatting matching this exact schema:
{
  "documentTitle": "Title from document or filename",
  "category": "Lab Report" | "Prescription" | "Imaging" | "Discharge Summary" | "Vaccination" | "Doctor Note",
  "documentDate": "YYYY-MM-DD or Not documented",
  "physicianName": "Doctor name or null",
  "facilityName": "Facility or null",
  "summary": "Factual clinical summary of what is documented",
  "plainLanguageSummary": "Simple, easy-to-understand summary explaining what this document contains without giving personalized medical advice",
  "extractedVitals": [
    {
      "testName": "Test Name",
      "value": "Measured Value or Unclear",
      "unit": "Unit or Not documented",
      "referenceRange": "Reference Range or Not documented",
      "status": "Normal" | "High" | "Low" | "Flagged" | "Unclear" | "Not Documented",
      "sourceSection": "Page 1 / Section Name",
      "uncertaintyNote": null
    }
  ],
  "terminologyExplanations": [
    {
      "term": "Medical term or abbreviation",
      "plainExplanation": "Simple non-technical explanation",
      "sourceSection": "Page 1 / Section Name"
    }
  ],
  "dietaryInstructions": [
    {
      "instruction": "Exact dietary guidance or restriction documented by clinician (only if explicitly present)",
      "condition": "Related condition if stated or null",
      "sourceSection": "Page 1 / Recommendations"
    }
  ],
  "extractedMedications": [
    {
      "medicineName": "Exact medicine name or Unclear",
      "strength": "e.g. 10mg or Not documented",
      "dosageInstructions": "e.g. 1 tablet orally or Not documented",
      "frequency": "e.g. Once daily or Not documented",
      "duration": "e.g. 7 days or Not documented",
      "route": "Oral / Inhaled / Topical / Not documented",
      "generalPurpose": "General educational description of what this medicine is typically used for",
      "missingFields": ["list any missing strength/dosage/frequency/duration"],
      "uncertaintyNote": "Note if handwriting or instruction is unclear, else null",
      "sourceSection": "Page 1 / Rx Line 1"
    }
  ],
  "prescriptionIssues": {
    "unclearHandwriting": [],
    "missingDetails": [],
    "conflictingDetails": []
  },
  "unreadableOrUncertain": [],
  "pageSections": [
    { "pageOrSection": "Page 1", "summary": "What appears in this section" }
  ],
  "flaggedAnomalies": [],
  "tags": [],
  "confidenceScore": 0.0
}`;

/**
 * AI Intake Module - Extracts structured clinical & prescription JSON from medical documents
 * via authenticated Firebase Cloud Functions. Never returns fabricated medical data on failure.
 */
export async function processMedicalIntake(
  fileOrBase64: File | Blob | string,
  fileType: string,
  fileName: string = '',
  storagePath: string = ''
): Promise<ExtractedMedicalData> {
  if (!isGeminiAvailable()) {
    throw new Error(
      'Live Gemini document extraction requires Firebase authentication. Sign in with Google to extract uploaded medical documents.'
    );
  }

  let rawJSON: string;

  if (storagePath && !storagePath.startsWith('demo/')) {
    rawJSON = await executeMedicalIntakeProxy({
      prompt: MEDICAL_EXTRACTION_PROMPT,
      fileName: fileName || 'uploaded_document',
      storagePath,
      mimeType: fileType || 'application/pdf'
    });
  } else if ((fileOrBase64 instanceof File || fileOrBase64 instanceof Blob) && fileType === 'text/plain') {
    const textContent = await fileOrBase64.text();
    rawJSON = await executeMedicalIntakeProxy({
      prompt: MEDICAL_EXTRACTION_PROMPT,
      fileName: fileName || 'document.txt',
      textContent
    });
  } else {
    let base64Data = '';
    if (fileOrBase64 instanceof File || fileOrBase64 instanceof Blob) {
      base64Data = await fileToBase64(fileOrBase64);
    } else if (typeof fileOrBase64 === 'string') {
      base64Data = fileOrBase64;
    }

    const mimeType = fileType || 'image/jpeg';
    rawJSON = await executeMedicalIntakeProxy({
      prompt: MEDICAL_EXTRACTION_PROMPT,
      fileName: fileName || 'uploaded_document',
      inlineData: {
        data: base64Data.replace(/^data:(.*);base64,/, ''),
        mimeType
      }
    });
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawJSON.replace(/```json|```/g, '').trim());
  } catch (parseErr) {
    throw new Error('Document extraction returned an unreadable response format. Please retry or review the document image quality.');
  }

  return normalizeExtractedData(parsed, fileName);
}

function normalizeExtractedData(raw: any, fileName: string): ExtractedMedicalData {
  const fallbackTitle = fileName ? fileName.replace(/\.[^/.]+$/, '') : 'Uploaded Medical Document';
  return {
    documentTitle: raw?.documentTitle || fallbackTitle,
    category: raw?.category || 'Lab Report',
    documentDate: raw?.documentDate || new Date().toISOString().split('T')[0],
    physicianName: raw?.physicianName ?? null,
    facilityName: raw?.facilityName ?? null,
    summary: raw?.summary || 'No clinical summary could be extracted.',
    plainLanguageSummary: raw?.plainLanguageSummary || '',
    extractedVitals: Array.isArray(raw?.extractedVitals) ? raw.extractedVitals : [],
    terminologyExplanations: Array.isArray(raw?.terminologyExplanations) ? raw.terminologyExplanations : [],
    dietaryInstructions: Array.isArray(raw?.dietaryInstructions) ? raw.dietaryInstructions : [],
    extractedMedications: Array.isArray(raw?.extractedMedications) ? raw.extractedMedications : [],
    prescriptionIssues: {
      unclearHandwriting: Array.isArray(raw?.prescriptionIssues?.unclearHandwriting) ? raw.prescriptionIssues.unclearHandwriting : [],
      missingDetails: Array.isArray(raw?.prescriptionIssues?.missingDetails) ? raw.prescriptionIssues.missingDetails : [],
      conflictingDetails: Array.isArray(raw?.prescriptionIssues?.conflictingDetails) ? raw.prescriptionIssues.conflictingDetails : []
    },
    unreadableOrUncertain: Array.isArray(raw?.unreadableOrUncertain) ? raw.unreadableOrUncertain : [],
    pageSections: Array.isArray(raw?.pageSections) ? raw.pageSections : [],
    flaggedAnomalies: Array.isArray(raw?.flaggedAnomalies) ? raw.flaggedAnomalies : [],
    tags: Array.isArray(raw?.tags) ? raw.tags : [],
    confidenceScore: typeof raw?.confidenceScore === 'number' ? raw.confidenceScore : 0
  };
}

function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}
