import { executeGeminiPrompt, isGeminiAvailable } from './geminiClient';
import {
  MedicationEntrySnapshot,
  MedicationReconciliationIssue,
  MedicationReconciliationResult,
  PatientContext
} from './types';

interface IngredientRule {
  canonical: string;
  drugClass: string;
  aliases: string[];
}

/**
 * Curated active-ingredient dictionary separating brand names from generic active ingredients.
 * Comparisons group by resolved active ingredient rather than superficial string similarity.
 */
const ACTIVE_INGREDIENT_RULES: IngredientRule[] = [
  { canonical: 'acetaminophen', drugClass: 'analgesic', aliases: ['acetaminophen', 'paracetamol', 'tylenol', 'panadol', 'crocin', 'dolo'] },
  { canonical: 'ibuprofen', drugClass: 'nsaid', aliases: ['ibuprofen', 'advil', 'motrin', 'brufen'] },
  { canonical: 'naproxen', drugClass: 'nsaid', aliases: ['naproxen', 'aleve', 'naprosyn'] },
  { canonical: 'diclofenac', drugClass: 'nsaid', aliases: ['diclofenac', 'voltaren', 'voveran'] },
  { canonical: 'aspirin', drugClass: 'antiplatelet_nsaid', aliases: ['aspirin', 'ecosprin', 'bayer'] },
  { canonical: 'metformin', drugClass: 'biguanide', aliases: ['metformin', 'glucophage', 'glycomet'] },
  { canonical: 'atorvastatin', drugClass: 'statin', aliases: ['atorvastatin', 'lipitor', 'atorva'] },
  { canonical: 'rosuvastatin', drugClass: 'statin', aliases: ['rosuvastatin', 'crestor', 'rosuvas'] },
  { canonical: 'simvastatin', drugClass: 'statin', aliases: ['simvastatin', 'zocor'] },
  { canonical: 'amlodipine', drugClass: 'ccb', aliases: ['amlodipine', 'norvasc', 'amlogard'] },
  { canonical: 'lisinopril', drugClass: 'ace_inhibitor', aliases: ['lisinopril', 'prinivil', 'zestril'] },
  { canonical: 'enalapril', drugClass: 'ace_inhibitor', aliases: ['enalapril', 'vasotec'] },
  { canonical: 'ramipril', drugClass: 'ace_inhibitor', aliases: ['ramipril', 'altace', 'cardace'] },
  { canonical: 'losartan', drugClass: 'arb', aliases: ['losartan', 'cozaar', 'losar'] },
  { canonical: 'telmisartan', drugClass: 'arb', aliases: ['telmisartan', 'micardis', 'telma'] },
  { canonical: 'spironolactone', drugClass: 'potassium_sparing_diuretic', aliases: ['spironolactone', 'aldactone'] },
  { canonical: 'furosemide', drugClass: 'loop_diuretic', aliases: ['furosemide', 'lasix'] },
  { canonical: 'warfarin', drugClass: 'anticoagulant', aliases: ['warfarin', 'coumadin'] },
  { canonical: 'apixaban', drugClass: 'anticoagulant', aliases: ['apixaban', 'eliquis'] },
  { canonical: 'rivaroxaban', drugClass: 'anticoagulant', aliases: ['rivaroxaban', 'xarelto'] },
  { canonical: 'clopidogrel', drugClass: 'antiplatelet', aliases: ['clopidogrel', 'plavix', 'clopilet'] },
  { canonical: 'omeprazole', drugClass: 'ppi', aliases: ['omeprazole', 'prilosec', 'omez'] },
  { canonical: 'esomeprazole', drugClass: 'ppi', aliases: ['esomeprazole', 'nexium'] },
  { canonical: 'pantoprazole', drugClass: 'ppi', aliases: ['pantoprazole', 'protonix', 'pan', 'pantocid'] },
  { canonical: 'albuterol', drugClass: 'beta2_agonist', aliases: ['albuterol', 'salbutamol', 'ventolin', 'proair', 'asthalin'] },
  { canonical: 'cetirizine', drugClass: 'antihistamine', aliases: ['cetirizine', 'zyrtec', 'cetzine'] },
  { canonical: 'levothyroxine', drugClass: 'thyroid', aliases: ['levothyroxine', 'synthroid', 'eltroxin', 'thyronorm'] },
  { canonical: 'amoxicillin', drugClass: 'penicillin_antibiotic', aliases: ['amoxicillin', 'amoxil', 'mox'] }
];

interface InteractionRule {
  id: string;
  severity: 'high' | 'moderate';
  match: (a: MedicationEntrySnapshot, b: MedicationEntrySnapshot) => boolean;
  title: string;
  summary: string;
}

const INTERACTION_RULES: InteractionRule[] = [
  {
    id: 'anticoagulant_nsaid',
    severity: 'high',
    match: (a, b) =>
      (a.drugClass === 'anticoagulant' && (b.drugClass === 'nsaid' || b.drugClass === 'antiplatelet_nsaid')) ||
      ((a.drugClass === 'nsaid' || a.drugClass === 'antiplatelet_nsaid') && b.drugClass === 'anticoagulant'),
    title: 'Possible Bleeding-Risk Combination (Anticoagulant + NSAID/Aspirin)',
    summary: 'Combining an anticoagulant with an NSAID or aspirin can increase bleeding risk. Confirm with your doctor or pharmacist whether both are intended.'
  },
  {
    id: 'raas_k_sparing',
    severity: 'high',
    match: (a, b) =>
      ((a.drugClass === 'ace_inhibitor' || a.drugClass === 'arb') && b.drugClass === 'potassium_sparing_diuretic') ||
      (a.drugClass === 'potassium_sparing_diuretic' && (b.drugClass === 'ace_inhibitor' || b.drugClass === 'arb')),
    title: 'Potassium-Monitoring Combination (ACE Inhibitor/ARB + Spironolactone)',
    summary: 'Taking an ACE inhibitor or ARB together with spironolactone can raise serum potassium levels and requires clinician monitoring.'
  },
  {
    id: 'clopidogrel_ppi',
    severity: 'moderate',
    match: (a, b) =>
      (a.canonicalIngredient === 'clopidogrel' &&
        (b.canonicalIngredient === 'omeprazole' || b.canonicalIngredient === 'esomeprazole')) ||
      ((a.canonicalIngredient === 'omeprazole' || a.canonicalIngredient === 'esomeprazole') &&
        b.canonicalIngredient === 'clopidogrel'),
    title: 'Possible PPI Interaction With Clopidogrel',
    summary: 'Omeprazole or esomeprazole may reduce the antiplatelet activation of clopidogrel. Ask your cardiologist or pharmacist if this pairing is intended.'
  },
  {
    id: 'dual_raas',
    severity: 'high',
    match: (a, b) =>
      a.canonicalIngredient !== b.canonicalIngredient &&
      ((a.drugClass === 'ace_inhibitor' && b.drugClass === 'arb') ||
        (a.drugClass === 'arb' && b.drugClass === 'ace_inhibitor')),
    title: 'Combined ACE Inhibitor and ARB Therapy Flagged',
    summary: 'An ACE inhibitor and an ARB appear together across records. Dual RAAS blockade is rarely intended and should be confirmed by your prescribing doctor.'
  },
  {
    id: 'duplicate_nsaid_class',
    severity: 'moderate',
    match: (a, b) =>
      a.canonicalIngredient !== b.canonicalIngredient &&
      a.drugClass === 'nsaid' &&
      b.drugClass === 'nsaid',
    title: 'Two Different NSAID Pain Medicines Listed',
    summary: 'Taking multiple NSAIDs together can raise stomach and kidney side-effect risks without extra benefit. Confirm with your pharmacist or doctor.'
  }
];

function stripDoseAndNoise(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%|units?|puffs?|tablets?|tabs?|caps?)\b/gi, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveActiveIngredient(medicineName: string): {
  canonical: string;
  drugClass: string;
} {
  const cleaned = stripDoseAndNoise(medicineName);
  if (!cleaned) return { canonical: 'unknown', drugClass: 'unknown' };

  const tokens = cleaned.split(' ');
  for (const rule of ACTIVE_INGREDIENT_RULES) {
    if (rule.aliases.some(alias => cleaned === alias || tokens.includes(alias))) {
      return { canonical: rule.canonical, drugClass: rule.drugClass };
    }
  }

  return { canonical: cleaned, drugClass: 'unclassified' };
}

function normalizeText(val?: string | null): string {
  const trimmed = (val || '').trim();
  if (!trimmed || /^not\s+documented$/i.test(trimmed) || /^unclear$/i.test(trimmed)) return '';
  return trimmed.toLowerCase().replace(/\s+/g, ' ');
}

function extractInlineStrength(title: string): string {
  const m = (title || '').match(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b/i);
  return m ? m[0].toLowerCase().replace(/\s+/g, '') : '';
}

function isPrescriptionOlderThanDays(dateStr: string, days = 180, nowMs = Date.now()): boolean {
  if (!dateStr) return false;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return false;
  return nowMs - parsed > days * 24 * 60 * 60 * 1000;
}

export function collectMedicationSnapshots(ctx: PatientContext): MedicationEntrySnapshot[] {
  const items: MedicationEntrySnapshot[] = [];
  const seenKey = new Set<string>();

  for (let idx = 0; idx < (ctx.medicines || []).length; idx++) {
    const m = ctx.medicines[idx];
    if (!m?.title) continue;
    const { canonical, drugClass } = resolveActiveIngredient(m.title);
    const strength = normalizeText(m.strength) || extractInlineStrength(m.title);
    const dosage = normalizeText(m.dosage);
    const frequency = normalizeText(m.frequency);
    const prescribedBy = (m.prescribedBy || '').trim();
    const prescriptionDate = (m.startDate || '').trim();
    const sourceRecordTitle = (m.sourceRecordTitle || 'Medication List').trim();

    const missingFields = Array.isArray(m.missingFields) ? [...m.missingFields] : [];
    if (!dosage && !missingFields.includes('dosage')) missingFields.push('dosage');
    if (!frequency && !missingFields.includes('frequency')) missingFields.push('frequency');

    const dedupeSig = `${canonical}::${strength}::${dosage}::${frequency}::${prescribedBy.toLowerCase()}::${prescriptionDate}`;
    seenKey.add(dedupeSig);

    items.push({
      id: m.id || `med_${idx}`,
      rawName: m.title,
      canonicalIngredient: canonical,
      drugClass,
      strength: m.strength || extractInlineStrength(m.title) || 'Not documented',
      dosage: m.dosage || 'Not documented',
      frequency: m.frequency || 'Not documented',
      duration: m.duration || 'Not documented',
      prescribedBy: prescribedBy || 'Prescriber not documented',
      prescriptionDate: prescriptionDate || 'Date not documented',
      sourceRecordTitle,
      isActive: m.isActive !== false,
      missingFields: Array.from(new Set(missingFields)),
      uncertaintyNote: m.uncertaintyNote || null
    });
  }

  // Also include prescriptions inside uploaded reports that were not duplicated into activeTreatment
  for (const rep of ctx.reports || []) {
    for (let j = 0; j < (rep.extractedMedications || []).length; j++) {
      const em = rep.extractedMedications![j];
      if (!em?.medicineName) continue;
      const { canonical, drugClass } = resolveActiveIngredient(em.medicineName);
      const strength = normalizeText(em.strength) || extractInlineStrength(em.medicineName);
      const dosage = normalizeText(em.dosageInstructions);
      const frequency = normalizeText(em.frequency);
      const prescribedBy = (rep.doctor || '').trim();
      const prescriptionDate = (rep.date || '').trim();

      const dedupeSig = `${canonical}::${strength}::${dosage}::${frequency}::${prescribedBy.toLowerCase()}::${prescriptionDate}`;
      if (seenKey.has(dedupeSig)) continue;
      seenKey.add(dedupeSig);

      const missing = Array.isArray(em.missingFields) ? [...em.missingFields] : [];
      if (!dosage && !missing.includes('dosage')) missing.push('dosage');
      if (!frequency && !missing.includes('frequency')) missing.push('frequency');

      items.push({
        id: `${rep.id || 'rep'}_rx_${j}`,
        rawName: em.medicineName,
        canonicalIngredient: canonical,
        drugClass,
        strength: em.strength || extractInlineStrength(em.medicineName) || 'Not documented',
        dosage: em.dosageInstructions || 'Not documented',
        frequency: em.frequency || 'Not documented',
        duration: em.duration || 'Not documented',
        prescribedBy: prescribedBy || 'Prescriber not documented',
        prescriptionDate: prescriptionDate || 'Date not documented',
        sourceRecordTitle: rep.title,
        isActive: false, // Older standalone report prescriptions require confirmation
        missingFields: Array.from(new Set(missing)),
        uncertaintyNote: em.uncertaintyNote || null
      });
    }
  }

  return items;
}

export function reconcileMedicationsDeterministic(
  ctx: PatientContext,
  nowMs = Date.now()
): MedicationReconciliationResult {
  const medicationsInspected = collectMedicationSnapshots(ctx);
  const issues: MedicationReconciliationIssue[] = [];

  if (medicationsInspected.length === 0) {
    return {
      overallStatus: 'INSUFFICIENT_RECORDS',
      shortSummary: 'No documented prescriptions or medications were found on file to compare.',
      medicationsInspected: [],
      issues: [],
      doctorReviewChecklist: ['Upload prescriptions or confirm active medicines with your doctor or pharmacist.'],
      aiSummaryUsed: false,
      disclaimer:
        'Medication safety review checks documented records only and never alters or prescribes medicines.'
    };
  }

  // 1. Group by canonical active ingredient (excludes unknown/unclear names from false dupes)
  const byIngredient = new Map<string, MedicationEntrySnapshot[]>();
  for (const med of medicationsInspected) {
    if (med.canonicalIngredient === 'unknown' || med.canonicalIngredient === 'unclear') continue;
    const list = byIngredient.get(med.canonicalIngredient) || [];
    list.push(med);
    byIngredient.set(med.canonicalIngredient, list);
  }

  for (const [ingredient, group] of byIngredient.entries()) {
    if (group.length < 2) continue;
    const labels = group.map(
      g => `${g.rawName} (${g.prescribedBy}, ${g.prescriptionDate}, from ${g.sourceRecordTitle})`
    );
    const prescribers = new Set(group.map(g => g.prescribedBy.toLowerCase()));
    const differentBrands = new Set(group.map(g => stripDoseAndNoise(g.rawName))).size > 1;

    issues.push({
      kind: 'duplicate_active_ingredient',
      severity: 'high',
      title: `Possible Duplicate Active Ingredient: ${ingredient}`,
      summary: `${differentBrands ? 'Different brand/product names share' : 'Multiple prescription entries contain'} the active ingredient "${ingredient}"${prescribers.size > 1 ? ' across multiple prescribers/records' : ''}.`,
      medicationsInvolved: labels,
      actionForClinician: `Confirm with your doctor or pharmacist whether these ${ingredient} entries are intended together, or if a newer prescription replaces an older one.`
    });

    // Check dosage/strength conflicts among same active ingredient
    const strengths = new Set(
      group.map(g => normalizeText(g.strength)).filter(Boolean)
    );
    const dosages = new Set(
      group.map(g => normalizeText(g.dosage)).filter(Boolean)
    );
    if (strengths.size > 1 || dosages.size > 1) {
      issues.push({
        kind: 'conflicting_dosage',
        severity: 'high',
        title: `Conflicting Strength or Dosage for ${ingredient}`,
        summary: `Records list differing strengths or dosage instructions for ${ingredient} (${group.map(g => `${g.strength} / ${g.dosage}`).join(' vs. ')}).`,
        medicationsInvolved: labels,
        actionForClinician: `Ask your doctor or pharmacist which exact strength and dose of ${ingredient} you should follow.`
      });
    }

    // Check frequency conflicts
    const freqs = new Set(
      group.map(g => normalizeText(g.frequency)).filter(Boolean)
    );
    if (freqs.size > 1) {
      issues.push({
        kind: 'conflicting_frequency',
        severity: 'moderate',
        title: `Conflicting Schedule Frequency for ${ingredient}`,
        summary: `Records show different frequencies for ${ingredient} (${Array.from(freqs).join(' vs. ')}).`,
        medicationsInvolved: labels,
        actionForClinician: `Verify the intended daily timing and frequency of ${ingredient} with your pharmacist or doctor.`
      });
    }
  }

  // 2. Curated pairwise drug-drug / class interaction checks
  const seenInteractions = new Set<string>();
  for (let i = 0; i < medicationsInspected.length; i++) {
    for (let j = i + 1; j < medicationsInspected.length; j++) {
      const a = medicationsInspected[i];
      const b = medicationsInspected[j];
      for (const rule of INTERACTION_RULES) {
        if (rule.match(a, b)) {
          const pairKey = [rule.id, a.canonicalIngredient, b.canonicalIngredient].sort().join('::');
          if (seenInteractions.has(pairKey)) continue;
          seenInteractions.add(pairKey);
          issues.push({
            kind: 'potential_interaction',
            severity: rule.severity,
            title: rule.title,
            summary: rule.summary,
            medicationsInvolved: [
              `${a.rawName} (${a.sourceRecordTitle}, ${a.prescriptionDate})`,
              `${b.rawName} (${b.sourceRecordTitle}, ${b.prescriptionDate})`
            ],
            actionForClinician: 'Confirm with your doctor or pharmacist before continuing both medicines together.'
          });
        }
      }
    }
  }

  // 3. Missing, unclear, or older prescription details
  for (const med of medicationsInspected) {
    if (med.missingFields.length > 0 || med.uncertaintyNote || med.canonicalIngredient === 'unclear') {
      issues.push({
        kind: 'missing_or_unclear_details',
        severity: med.uncertaintyNote || med.canonicalIngredient === 'unclear' ? 'high' : 'moderate',
        title: `Missing or Unclear Details: ${med.rawName}`,
        summary: `Missing fields: ${med.missingFields.join(', ') || 'none'}.${med.uncertaintyNote ? ` Note: ${med.uncertaintyNote}` : ''}`,
        medicationsInvolved: [`${med.rawName} (${med.sourceRecordTitle}, ${med.prescriptionDate})`],
        actionForClinician: `Verify the unclear or missing prescription instructions for ${med.rawName} with your pharmacist or doctor.`
      });
    }

    if (med.prescriptionDate !== 'Date not documented' && isPrescriptionOlderThanDays(med.prescriptionDate, 180, nowMs)) {
      issues.push({
        kind: 'dated_or_unconfirmed_prescription',
        severity: 'info',
        title: `Older Prescription Record: ${med.rawName}`,
        summary: `Dated ${med.prescriptionDate} (>6 months old). An older prescription is not proof that a medicine is still active.`,
        medicationsInvolved: [`${med.rawName} (${med.sourceRecordTitle}, ${med.prescriptionDate})`],
        actionForClinician: `Confirm whether ${med.rawName} is still part of your current active treatment.`
      });
    }
  }

  const highCount = issues.filter(i => i.severity === 'high').length;
  const overallStatus = issues.length > 0 ? 'REVIEW_RECOMMENDED' : 'NO_ISSUES_FOUND';

  const shortSummary =
    issues.length === 0
      ? `Checked ${medicationsInspected.length} documented medicine record(s). No duplicate active ingredients, dosage conflicts, or flagged interactions were detected.`
      : `Found ${issues.length} item(s) to verify with your doctor or pharmacist (${highCount} priority safety check${highCount === 1 ? '' : 's'}) across ${medicationsInspected.length} medication record(s). Do not stop or change any medicine without professional guidance.`;

  const doctorReviewChecklist = Array.from(
    new Set(issues.map(i => i.actionForClinician))
  ).slice(0, 6);

  if (doctorReviewChecklist.length === 0) {
    doctorReviewChecklist.push('Share this medication list at your next medical or pharmacy visit.');
  }

  return {
    overallStatus,
    shortSummary,
    medicationsInspected,
    issues,
    doctorReviewChecklist,
    aiSummaryUsed: false,
    disclaimer:
      'Virexa flags potential duplicates, conflicts, and unclear records for professional review only. Never stop, skip, or change a prescribed dose on your own.'
  };
}

/**
 * Medication Reconciliation workflow: deterministic active-ingredient & conflict audit first,
 * with optional Gemini 4 Hydrogen plain-language summary (never overriding safety rules).
 */
export async function executeMedicationReconciliation(
  ctx: PatientContext,
  options: { nowMs?: number; runPrompt?: (prompt: string, jsonMode: boolean) => Promise<string> } = {}
): Promise<MedicationReconciliationResult> {
  const base = reconcileMedicationsDeterministic(ctx, options.nowMs);
  if (base.medicationsInspected.length === 0) {
    return base;
  }

  const promptRunner = options.runPrompt || (isGeminiAvailable() ? executeGeminiPrompt : null);
  if (!promptRunner || base.issues.length === 0) {
    return base;
  }

  try {
    const prompt = `You are Virexa Medication Safety Reviewer.
Rewrite the following verified deterministic medication findings into 1-2 short, plain-English sentences that someone with limited medical knowledge can understand quickly.
RULES:
- NEVER advise stopping, skipping, reducing, or increasing any medicine.
- NEVER invent new drugs, dosages, or interactions not in the verified findings below.
- Direct the patient to confirm with their doctor or pharmacist.
Return ONLY valid JSON: { "plainSummary": "1-2 short sentences" }

VERIFIED MEDICATIONS (${base.medicationsInspected.length}):
${base.medicationsInspected.map(m => `- ${m.rawName} (${m.canonicalIngredient}), ${m.strength}, ${m.dosage}, ${m.frequency} [${m.sourceRecordTitle}, ${m.prescriptionDate}]`).join('\n')}

VERIFIED FLAGS:
${base.issues.map(i => `- [${i.severity.toUpperCase()}] ${i.title}: ${i.summary}`).join('\n')}`;

    const raw = await promptRunner(prompt, true);
    const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
    const text = typeof parsed?.plainSummary === 'string' ? parsed.plainSummary.trim() : '';

    const unsafeCommand = /\b(stop\s+taking|discontinue|skip\s+your|change\s+your\s+dose|take\s+instead)\b/i;
    if (text && !unsafeCommand.test(text)) {
      return {
        ...base,
        shortSummary: text,
        aiSummaryUsed: true
      };
    }
  } catch (err) {
    console.warn('[medicationReconciler] Gemini summary skipped:', err);
  }

  return base;
}
