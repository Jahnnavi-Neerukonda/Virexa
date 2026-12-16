import { GroundedReportRecord, PatientContext, ReasoningCitation, ReasoningResponse } from './types';
import { executeGeminiPrompt, isGeminiAvailable } from './geminiClient';
import { QuestionCategory, filterContextByCategory } from './contextBuilder';

const REASONING_SYSTEM_PROMPT = `You are Virexa HealthPilot, a safe medical document & prescription assistant.

CORE ROLE:
Help users understand their uploaded medical reports, lab results, medical terminology, and documented prescription records in plain, accessible language, and provide general educational health information.

STRICT MEDICAL SAFETY BOUNDARIES (MANDATORY):
1. NEVER recommend what foods, drinks, or diet a patient should eat or avoid based on their medical records or conditions.
2. NEVER recommend what physical activities, exercises, or lifestyle changes a patient should perform or avoid based on their medical records.
3. NEVER make individualized treatment decisions, clinical judgments, or diagnoses.
4. NEVER prescribe medicines, recommend starting/stopping/replacing a medicine, or recommend changing a dosage.
5. NEVER decide whether a medicine is suitable for a particular patient.
6. NEVER treat an old/dated prescription as proof that the patient is currently taking that medication.
7. NEVER invent missing test values, units, reference ranges, medicine names, dosages, frequencies, or durations. If something is missing, unclear, or unreadable, state that clearly and recommend verifying with a pharmacist or doctor.
8. When explaining medications, ALWAYS clearly separate:
   - "From Your Prescription Record" (only what is explicitly documented, with document title & date)
   - "General Reference Information" (what that medicine is generally used for)
9. When answering questions about medical reports, cite the source document title, date, and page/section if available.

IF THE USER ASKS FOR AN INDIVIDUALIZED DECISION (diet/food advice, exercise/activity advice, dosing/treatment change, diagnosis, or clinical decision):
Politely explain that Virexa cannot provide individualized food, lifestyle, dosing, or treatment recommendations or make clinical decisions, and direct them to consult a qualified healthcare professional (such as their doctor, registered dietitian, or pharmacist).

RESPONSE FORMAT:
Answer:
<clear, plain-language, grounded answer directly addressing the question>

Why?
<explicitly list the uploaded document titles/dates/sections or general educational context used, and flag any missing/unclear details>

Safety Note:
<appropriate reminder to consult a doctor or pharmacist for clinical decisions or unclear prescription details>`;

const INDIVIDUALIZED_DECISION_PATTERNS: RegExp[] = [
  /\b(can|should|may|could)\s+i\s+(eat|drink|consume|have|avoid|take)\b/i,
  /\bwhat\s+(foods?|fruits?|vegetables?|meals?|drinks?|snacks?|diet)\s+(should|can|must)\s+i\s+(eat|avoid|take|have|follow)\b/i,
  /\b(recommend|suggest|give|make|plan)\s+(me\s+)?(a\s+)?(diet|meal\s*plan|food\s*plan|workout|exercise|lifestyle|treatment)\b/i,
  /\b(should|can)\s+i\s+(exercise|workout|work\s+out|run|jog|gym|lift|walk|swim|fast|travel)\b/i,
  /\bwhat\s+(activities|exercises|workouts?)\s+(should|can)\s+i\s+(do|perform|avoid)\b/i,
  /\b(should|can|may|could)\s+i\s+(start|stop|skip|quit|discontinue|resume|increase|decrease|change|adjust|replace|switch)\s+(taking|using|my)\b/i,
  /\b(should|can|may|could)\s+i\s+(start|stop|skip|quit|discontinue|increase|decrease|change|adjust|replace|switch)\b.*\b(med|medicine|medication|pill|tablet|inhaler|dose|dosage|drug|prescription|treatment)\b/i,
  /\b(is|would)\s+.+\s+(safe|suitable|right|good)\s+for\s+me\b/i,
  /\b(diagnose|diagnosis|do\s+i\s+have|what\s+disease\s+do\s+i\s+have|prescribe)\b/i,
  /\bwhat\s+(medicine|medication|drug|treatment|dose)\s+(should|can)\s+i\s+take\b/i
];

/**
 * Detects requests asking the assistant to make individualized dietary,
 * activity/lifestyle, prescribing, dosing, diagnostic, or clinical decisions.
 */
export function isIndividualizedClinicalDecisionRequest(query: string): boolean {
  const text = (query || '').trim();
  if (!text) return false;
  return INDIVIDUALIZED_DECISION_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Step 1 & 2: Classify safe User Question into supported non-prescriptive categories.
 */
export function classifyQuestionCategory(query: string): QuestionCategory {
  const lower = (query || '').toLowerCase();

  if (lower.includes('prescription') || lower.includes('handwriting') || lower.includes('refill') || lower.includes('duration')) {
    return 'Prescription';
  }
  if (lower.includes('medicine') || lower.includes('medication') || lower.includes('pill') || lower.includes('inhaler') || lower.includes('dose') || lower.includes('dosage') || lower.includes('drug') || lower.includes('tablet')) {
    return 'Medication';
  }
  if (lower.includes('report') || lower.includes('lab') || lower.includes('test') || lower.includes('cholesterol') || lower.includes('glucose') || lower.includes('hdl') || lower.includes('ldl') || lower.includes('cbc') || lower.includes('range') || lower.includes('unit') || lower.includes('xray')) {
    return 'Lab Reports';
  }
  if (lower.includes('follow up') || lower.includes('appointment') || lower.includes('visit') || lower.includes('checkup') || lower.includes('doctor advice')) {
    return 'Follow-up';
  }
  if (lower.includes('history') || lower.includes('allergy') || lower.includes('allergies') || lower.includes('condition') || lower.includes('record')) {
    return 'Medical History';
  }

  return 'General';
}

/**
 * AI Reasoning Engine - Grounded medical document & prescription Q&A with strict safety boundaries.
 */
export async function executeReasoning(
  userQuery: string, 
  patientContext: PatientContext,
  focusedRecord?: GroundedReportRecord | null
): Promise<ReasoningResponse> {
  if (isIndividualizedClinicalDecisionRequest(userQuery)) {
    return {
      answer: `Answer:\nI cannot recommend what foods you should eat or avoid, what activities you should perform or avoid, or make individualized medication, dosing, or treatment decisions based on your medical records.\n\nWhy?\nVirexa is designed to help you read and understand your uploaded medical reports, medical terminology, and documented prescription details—not to provide individualized clinical judgment or personalized diet/lifestyle plans.\n\nSafety Note:\nPlease consult a qualified healthcare professional (such as your physician, registered dietitian, or pharmacist) for personalized dietary, activity, medication, or treatment guidance.`,
      prioritizedHistoryUsed: false,
      generalKnowledgeUsed: false,
      refusedUnsafeRecommendation: true,
      citations: [],
      disclaimer: 'Virexa explains uploaded documents and general medical terms only. Consult a qualified healthcare professional for individualized decisions.'
    };
  }

  const category = classifyQuestionCategory(userQuery);
  const filteredContext = filterContextByCategory(patientContext, category);
  const formattedContextString = formatContextSubset(filteredContext, focusedRecord);
  const citations = collectCitations(filteredContext, focusedRecord);

  if (isGeminiAvailable()) {
    try {
      const fullPrompt = `${REASONING_SYSTEM_PROMPT}

CLASSIFIED QUESTION CATEGORY: ${category}
${focusedRecord ? `FOCUSED DOCUMENT SELECTED BY USER: "${focusedRecord.title}" (${focusedRecord.category}, Date: ${focusedRecord.date || 'Unspecified'})` : ''}

=================== GROUNDED PATIENT RECORDS (${category.toUpperCase()}) ===================
${formattedContextString}
================================================================================================

User Question: "${userQuery}"`;

      const answer = await executeGeminiPrompt(fullPrompt, false);
      return {
        answer,
        prioritizedHistoryUsed: citations.length > 0 || Boolean(formattedContextString && !formattedContextString.startsWith('No specific')),
        generalKnowledgeUsed: true,
        refusedUnsafeRecommendation: false,
        citations,
        disclaimer: 'Document-grounded explanations & general educational information only. Consult your doctor or pharmacist for clinical decisions.'
      };
    } catch (err: any) {
      console.warn('[reasoning] Gemini reasoning call failed:', err);
      return generateUnavailableResponse(userQuery, category, patientContext, focusedRecord, citations, err?.message);
    }
  }

  return generateUnavailableResponse(userQuery, category, patientContext, focusedRecord, citations, 'Gemini API key is not configured.');
}

function formatContextSubset(subset: Partial<PatientContext>, focusedRecord?: GroundedReportRecord | null): string {
  const parts: string[] = [];

  if (focusedRecord) {
    parts.push(formatSingleReportBlock(focusedRecord, 'PRIMARY FOCUSED DOCUMENT'));
  }

  if (subset.diseases && subset.diseases.length > 0) {
    parts.push(`RECORDED CONDITIONS: ${subset.diseases.join(', ')}`);
  }

  if (subset.allergies && subset.allergies.length > 0) {
    parts.push(`RECORDED ALLERGIES: ${subset.allergies.join(', ')}`);
  }

  if (subset.medicines && subset.medicines.length > 0) {
    const medLines = subset.medicines.map(m => {
      const details = [
        `Name: ${m.title}`,
        m.strength ? `Strength: ${m.strength}` : null,
        m.dosage ? `Dosage: ${m.dosage}` : 'Dosage: Not documented',
        m.frequency ? `Frequency: ${m.frequency}` : 'Frequency: Not documented',
        m.duration ? `Duration: ${m.duration}` : null,
        m.startDate ? `Prescription Date: ${m.startDate}` : null,
        m.prescribedBy ? `Prescriber: ${m.prescribedBy}` : null,
        m.sourceRecordTitle ? `Source Document: ${m.sourceRecordTitle}` : null,
        m.generalPurpose ? `General Reference Purpose: ${m.generalPurpose}` : null,
        m.missingFields && m.missingFields.length > 0 ? `Missing/Unclear Fields: ${m.missingFields.join(', ')}` : null,
        m.uncertaintyNote ? `Uncertainty Note: ${m.uncertaintyNote}` : null
      ].filter(Boolean);
      return `- ${details.join(' | ')}`;
    });
    parts.push(`DOCUMENTED MEDICATION RECORDS (Note: dated prescriptions do not guarantee current active use):\n${medLines.join('\n')}`);
  }

  if (subset.doctorAdvice && subset.doctorAdvice.length > 0) {
    parts.push(`DOCTOR CONSULTATION NOTES:\n${subset.doctorAdvice.map(d => `- ${d.doctor} (${d.date || 'Date unspecified'}): ${d.advice}`).join('\n')}`);
  }

  const otherReports = (subset.reports || []).filter(r => !focusedRecord || r.id !== focusedRecord.id || r.title !== focusedRecord.title);
  if (otherReports.length > 0) {
    parts.push(
      `UPLOADED REPORTS & DOCUMENTS:\n${otherReports.map(r => formatSingleReportBlock(r)).join('\n\n')}`
    );
  }

  return parts.length > 0 ? parts.join('\n\n') : 'No specific records found on file.';
}

function formatSingleReportBlock(r: GroundedReportRecord, label = 'DOCUMENT'): string {
  const lines = [`[${label}] ${r.title} (${r.category || 'Document'} | Date: ${r.date || 'Not documented'})`];
  if (r.doctor) lines.push(`Physician: ${r.doctor}`);
  if (r.facility) lines.push(`Facility: ${r.facility}`);
  if (r.summary) lines.push(`Clinical Summary: ${r.summary}`);
  if (r.plainLanguageSummary) lines.push(`Plain Language Summary: ${r.plainLanguageSummary}`);

  if (r.extractedVitals && r.extractedVitals.length > 0) {
    lines.push(
      'Extracted Test Results:\n' +
        r.extractedVitals
          .map(
            v =>
              `  * ${v.testName}: ${v.value || 'Not documented'} ${v.unit || ''} (Ref: ${v.referenceRange || 'Not documented'}, Status: ${v.status || 'Not Documented'}${v.sourceSection ? `, Section: ${v.sourceSection}` : ''}${v.uncertaintyNote ? `, Uncertainty: ${v.uncertaintyNote}` : ''})`
          )
          .join('\n')
    );
  }

  if (r.terminologyExplanations && r.terminologyExplanations.length > 0) {
    lines.push(
      'Medical Terms:\n' +
        r.terminologyExplanations.map(t => `  * ${t.term}: ${t.plainExplanation}${t.sourceSection ? ` [${t.sourceSection}]` : ''}`).join('\n')
    );
  }

  if (r.extractedMedications && r.extractedMedications.length > 0) {
    lines.push(
      'Extracted Prescription Items:\n' +
        r.extractedMedications
          .map(
            m =>
              `  * ${m.medicineName} | Strength: ${m.strength || 'Not documented'} | Dosage: ${m.dosageInstructions || 'Not documented'} | Frequency: ${m.frequency || 'Not documented'} | Duration: ${m.duration || 'Not documented'} | General Purpose (Reference): ${m.generalPurpose || 'Unavailable'}${m.uncertaintyNote ? ` | Uncertainty: ${m.uncertaintyNote}` : ''}`
          )
          .join('\n')
    );
  }

  if (r.prescriptionIssues) {
    const issues = [
      ...(r.prescriptionIssues.unclearHandwriting || []),
      ...(r.prescriptionIssues.missingDetails || []),
      ...(r.prescriptionIssues.conflictingDetails || [])
    ];
    if (issues.length > 0) {
      lines.push(`Prescription Warnings/Uncertainties: ${issues.join('; ')}`);
    }
  }

  if (r.unreadableOrUncertain && r.unreadableOrUncertain.length > 0) {
    lines.push(`Unreadable/Uncertain Items: ${r.unreadableOrUncertain.join('; ')}`);
  }

  if (r.pageSections && r.pageSections.length > 0) {
    lines.push(
      'Document Sections:\n' + r.pageSections.map(s => `  * ${s.pageOrSection}: ${s.summary}`).join('\n')
    );
  }

  return lines.join('\n');
}

function collectCitations(subset: Partial<PatientContext>, focusedRecord?: GroundedReportRecord | null): ReasoningCitation[] {
  const citations: ReasoningCitation[] = [];
  const seen = new Set<string>();

  const pushCitation = (title?: string, date?: string, section?: string) => {
    if (!title) return;
    const key = `${title}::${date || ''}::${section || ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      citations.push({ documentTitle: title, documentDate: date, section });
    }
  };

  if (focusedRecord) {
    pushCitation(focusedRecord.title, focusedRecord.date, focusedRecord.pageSections?.[0]?.pageOrSection);
  }
  (subset.reports || []).forEach(r => pushCitation(r.title, r.date, r.pageSections?.[0]?.pageOrSection));

  return citations;
}

/**
 * Honest unavailable state when Gemini cannot be reached.
 * Never fabricates test values, prescriptions, or clinical assurances.
 */
function generateUnavailableResponse(
  userQuery: string,
  category: QuestionCategory,
  ctx: PatientContext,
  focusedRecord?: GroundedReportRecord | null,
  citations: ReasoningCitation[] = [],
  errorReason?: string
): ReasoningResponse {
  const recordedFacts: string[] = [];

  if (focusedRecord) {
    recordedFacts.push(`Selected document "${focusedRecord.title}" (${focusedRecord.date || 'date unspecified'}): ${focusedRecord.summary || 'No summary extracted.'}`);
  }
  if ((category === 'Medication' || category === 'Prescription') && ctx?.medicines?.length > 0) {
    const medLines = ctx.medicines.map(
      m => `${m.title}${m.strength ? ` (${m.strength})` : ''} — Dosage: ${m.dosage || 'Not documented'}, Frequency: ${m.frequency || 'Not documented'}${m.startDate ? ` [Date: ${m.startDate}]` : ''}`
    );
    recordedFacts.push(`Documented medications on file:\n• ${medLines.join('\n• ')}`);
  }
  if (category === 'Lab Reports' && ctx?.reports?.length > 0) {
    const reportTitles = ctx.reports.slice(0, 5).map(r => `${r.title} (${r.date || 'date unspecified'})`);
    recordedFacts.push(`Uploaded reports on file: ${reportTitles.join('; ')}`);
  }

  const factSection = recordedFacts.length > 0
    ? `\n\nHere is what is explicitly recorded in your files:\n${recordedFacts.join('\n')}`
    : '';

  return {
    answer: `Answer:\nAI reasoning is currently unavailable, so I cannot generate a full explanation for "${userQuery}".${factSection}\n\nWhy?\n${errorReason ? `AI service notice: ${errorReason}` : 'Gemini AI service is not reachable right now.'} Virexa will not guess or invent medical information when the AI service is unavailable.\n\nSafety Note:\nPlease retry once the Gemini API connection is active, or consult your doctor or pharmacist for assistance.`,
    prioritizedHistoryUsed: recordedFacts.length > 0,
    generalKnowledgeUsed: false,
    refusedUnsafeRecommendation: false,
    citations,
    disclaimer: 'AI reasoning unavailable. No information was invented or inferred.'
  };
}
