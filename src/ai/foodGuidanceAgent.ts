import {
  DietaryInstruction,
  FoodGuidanceResult,
  FoodGuidanceVerdict,
  NutritionReferenceSource,
  PatientContext
} from './types';
import {
  executeGeminiPrompt,
  executeNutritionLookupProxy,
  isGeminiAvailable
} from './geminiClient';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /\b(meal\s*plan|diet\s*chart|diet\s*plan|weekly\s+menu|eating\s+schedule|food\s+schedule)\b/i,
  /\b(breakfast|lunch|dinner)\s+(and|or|,)\s+(lunch|dinner|snacks?)\b/i,
  /\b(full\s+day\s+of\s+eating|7[\s-]day|30[\s-]day|daily\s+menu)\b/i,
  /\b(calculate|count|track|log)\s+(my\s+)?(daily\s+|total\s+)?(calories|macros|macronutrients|carbs|protein|food\s+intake)\b/i,
  /\b(calorie\s+target|macro\s+split|weight[\s-]loss\s+program|for\s+weight[\s-]loss|lose\s+\d+\s*(kg|lbs?|pounds))\b/i,
  /\b(prescribe\s+(a\s+)?diet|therapeutic\s+diet\s+prescription|ketogenic\s+therapy)\b/i
];

// Confirmed direct food allergens & verified derived ingredients (word-boundary matched only)
const CONFIRMED_ALLERGY_INGREDIENTS: Record<string, string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'peanut butter', 'peanut oil'],
  'tree nut': ['almond', 'almonds', 'walnut', 'walnuts', 'cashew', 'cashews', 'pistachio', 'pistachios', 'pecan', 'pecans', 'hazelnut', 'hazelnuts', 'macadamia', 'brazil nut', 'pine nut'],
  shellfish: ['shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'clam', 'clams', 'oyster', 'oysters', 'mussel', 'mussels', 'scallop', 'scallops', 'shellfish'],
  fish: ['salmon', 'tuna', 'cod', 'tilapia', 'sardine', 'sardines', 'mackerel', 'trout', 'fish'],
  dairy: ['milk', 'cheese', 'yogurt', 'butter', 'cream', 'whey', 'casein', 'dairy', 'lactose', 'ice cream', 'ghee'],
  milk: ['milk', 'cheese', 'yogurt', 'butter', 'cream', 'whey', 'casein', 'dairy', 'lactose', 'ice cream', 'ghee'],
  egg: ['egg', 'eggs', 'omelette', 'mayonnaise'],
  wheat: ['wheat', 'bread', 'pasta', 'noodles', 'roti', 'chapati', 'naan', 'flour', 'couscous', 'semolina'],
  gluten: ['wheat', 'bread', 'pasta', 'noodles', 'roti', 'chapati', 'barley', 'rye', 'gluten', 'couscous'],
  soy: ['soy', 'soya', 'tofu', 'edamame', 'soybean', 'soybeans', 'soy sauce', 'tempeh', 'miso'],
  sesame: ['sesame', 'tahini', 'halva'],
  mango: ['mango', 'mangoes']
};

// Cross-reactive allergen groups (require NEEDS_REVIEW, never assumed as confirmed food allergy)
const CROSS_REACTIVITY_GROUPS: Array<{
  allergyPattern: RegExp;
  foodTerms: string[];
  reason: string;
}> = [
  {
    allergyPattern: /\blatex\b/i,
    foodTerms: ['banana', 'avocado', 'kiwi', 'chestnut', 'papaya', 'mango', 'tomato'],
    reason: 'Latex allergy can have latex-fruit cross-reactivity with banana, avocado, kiwi, chestnut, or papaya.'
  },
  {
    allergyPattern: /\b(pollen|birch|ragweed|grass|mugwort|hay\s*fever|allergic\s+rhinitis)\b/i,
    foodTerms: ['apple', 'peach', 'pear', 'cherry', 'plum', 'carrot', 'celery', 'almond', 'melon', 'watermelon', 'banana'],
    reason: 'Pollen sensitization can cause oral allergy cross-reactivity with certain raw fruits, vegetables, or nuts.'
  },
  {
    allergyPattern: /\b(cashew|pistachio)\b/i,
    foodTerms: ['mango', 'pink peppercorn'],
    reason: 'Cashew/pistachio and mango share the Anacardiaceae plant family and occasionally cross-react.'
  },
  {
    allergyPattern: /\bmango\b/i,
    foodTerms: ['cashew', 'pistachio'],
    reason: 'Mango and cashew/pistachio share the Anacardiaceae plant family and occasionally cross-react.'
  }
];

// Broad or ambiguous allergy categories (cannot confirm or rule out a specific food safely -> NEEDS_REVIEW)
const AMBIGUOUS_ALLERGY_CATEGORIES: Array<{
  allergyPattern: RegExp;
  foodTerms: string[];
  label: string;
}> = [
  {
    allergyPattern: /^(nut|nuts|nut allergy)$/i,
    foodTerms: ['peanut', 'peanuts', 'almond', 'almonds', 'walnut', 'walnuts', 'cashew', 'cashews', 'pistachio', 'pecan', 'hazelnut', 'macadamia', 'coconut', 'nut', 'nuts'],
    label: 'Broad "Nut" allergy (unspecified whether peanut, tree nut, or both)'
  },
  {
    allergyPattern: /\bseafood\b/i,
    foodTerms: ['fish', 'salmon', 'tuna', 'cod', 'tilapia', 'shrimp', 'prawn', 'crab', 'lobster', 'clam', 'oyster', 'mussel', 'scallop', 'seafood'],
    label: 'Broad "Seafood" allergy (unspecified whether finfish, shellfish, or both)'
  },
  {
    allergyPattern: /\b(tree\s*nut|nuts)\b/i,
    foodTerms: ['coconut', 'nutmeg', 'shea'],
    label: 'Uncertain nut classification (coconut/nutmeg vs true tree nuts)'
  },
  {
    allergyPattern: /^(food|fruits?|multiple food allergies|unspecified food allergy)$/i,
    foodTerms: ['mango', 'banana', 'apple', 'orange', 'rice', 'bread', 'milk', 'egg', 'peanut', 'fish', 'shrimp'],
    label: 'Broad/unspecified food or fruit allergy on file'
  }
];

const CLINICAL_FALLBACK_GUIDELINES: Record<string, NutritionReferenceSource> = {
  diabetes: {
    sourceName: 'American Diabetes Association (ADA) — Standards of Care & Food Consensus',
    sourceUrl: 'https://diabetes.org/food-nutrition',
    category: 'CLINICAL_GUIDELINE',
    provenance: 'Curated Clinical Guideline Summary (Offline/Local Reference)',
    detail: 'No whole fruit or carbohydrate food is automatically prohibited; focus on moderate portions, fiber pairing, and monitoring blood glucose.'
  },
  hypertension: {
    sourceName: 'American Heart Association (AHA) — Dietary & Sodium Guidance',
    sourceUrl: 'https://www.heart.org/en/healthy-living/healthy-eating',
    category: 'CLINICAL_GUIDELINE',
    provenance: 'Curated Clinical Guideline Summary (Offline/Local Reference)',
    detail: 'USDA lists nutrients per 100g, so focus on the actual serving eaten and overall daily sodium intake (AHA suggests aiming toward <2,300 mg/day, or ~1,500 mg/day when clinically advised) rather than any single-food cutoff.'
  },
  cholesterol: {
    sourceName: 'American Heart Association (AHA) — Cholesterol & Saturated Fat Guidance',
    sourceUrl: 'https://www.heart.org/en/health-topics/cholesterol',
    category: 'CLINICAL_GUIDELINE',
    provenance: 'Curated Clinical Guideline Summary (Offline/Local Reference)',
    detail: 'Emphasize soluble fiber and unsaturated fats; limit saturated and trans fats.'
  },
  kidney: {
    sourceName: 'National Kidney Foundation (NKF) / KDIGO — CKD Nutrition Guidance',
    sourceUrl: 'https://www.kidney.org/nutrition',
    category: 'CLINICAL_GUIDELINE',
    provenance: 'Curated Clinical Guideline Summary (Offline/Local Reference)',
    detail: 'Per KDIGO CKD guidance, potassium limits are not automatic for all CKD patients; they depend on CKD stage, serum potassium labs, medications, and clinician advice.'
  },
  allergy: {
    sourceName: 'NIAID / AAAAI — Food Allergy Clinical Guidelines',
    sourceUrl: 'https://www.niaid.nih.gov/diseases-conditions/food-allergy',
    category: 'CLINICAL_GUIDELINE',
    provenance: 'Curated Clinical Guideline Summary (Offline/Local Reference)',
    detail: 'Strictly avoid confirmed food allergens; evaluate possible cross-reactivity or broad allergy categories with an allergist.'
  },
  general: {
    sourceName: 'NIH MedlinePlus & USDA Dietary Guidelines',
    sourceUrl: 'https://medlineplus.gov/nutrition.html',
    category: 'CLINICAL_GUIDELINE',
    provenance: 'Curated Clinical Guideline Summary (Offline/Local Reference)',
    detail: 'Nutritional composition alone does not establish individual medical suitability; consult a healthcare professional when specific health conditions apply.'
  }
};

export interface CkdClinicalContext {
  hasCkd: boolean;
  ckdStage: string | null;
  isEarlyStage: boolean;
  isAdvancedStage: boolean;
  documentedHyperkalemia: boolean;
  recentPotassiumLab: { value: string; unit: string; status: string; date: string; isOutdated: boolean } | null;
  potassiumAffectingMeds: string[];
}

export interface FoodMedicalContextAnalysis {
  recordsAvailable: boolean;
  foodItem: string | null;
  conditions: string[];
  allergies: string[];
  confirmedAllergyMatches: string[];
  possibleAllergyMatches: Array<{ allergy: string; reason: string; kind: 'cross_reactivity' | 'ambiguous_category' }>;
  dietaryRestrictions: Array<DietaryInstruction & { isOutdated: boolean }>;
  matchedRestrictions: Array<DietaryInstruction & { isOutdated: boolean; stance: 'avoid' | 'allow' | 'caution' }>;
  relevantLabs: Array<{ label: string; value: string; unit: string; status: string; date: string; sourceTitle: string; isOutdated: boolean }>;
  ckdContext: CkdClinicalContext;
  hasConflictingRecords: boolean;
  conflictSummary: string | null;
  hasOutdatedRecords: boolean;
  outdatedNote: string | null;
  patientRecordsUsed: string[];
}

export function isOutOfScopeDietPlanRequest(query: string): boolean {
  const text = (query || '').trim();
  if (!text) return false;
  return OUT_OF_SCOPE_PATTERNS.some(pattern => pattern.test(text));
}

export function extractFoodTopic(query: string, plannerHint?: string): string | null {
  if (plannerHint && typeof plannerHint === 'string' && plannerHint.trim()) {
    return plannerHint.trim();
  }
  const text = (query || '').trim();
  if (!text) return null;

  const patterns = [
    /\b(?:can|should|may|could)\s+i\s+(?:eat|drink|have|consume)\s+([a-zA-Z0-9\s-]{2,40}?)(?:\?|$|\bwith\b|\bif\b|\bfor\b|\bduring\b|\bbased\b)/i,
    /\bis\s+([a-zA-Z0-9\s-]{2,40}?)\s+(?:safe|ok|okay|good|bad|suitable|allowed|recommended)\b/i,
    /\babout\s+eating\s+([a-zA-Z0-9\s-]{2,40}?)(?:\?|$)/i
  ];

  for (const re of patterns) {
    const match = text.match(re);
    if (match && match[1]) {
      const cleaned = match[1]
        .replace(/^(a|an|the|some|any)\s+/i, '')
        .trim();
      if (cleaned && !/^(food|foods|this|that|it|anything)$/i.test(cleaned)) {
        return cleaned;
      }
    }
  }
  return null;
}

function isRecordOutdated(dateStr?: string, referenceNowMs = Date.now()): boolean {
  if (!dateStr) return false;
  const ts = Date.parse(dateStr);
  if (isNaN(ts)) return false;
  return referenceNowMs - ts > ONE_YEAR_MS;
}

function matchesWordBoundary(target: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(target);
}

export function evaluateAllergySafety(
  allergies: string[],
  foodItem: string | null,
  query: string
): {
  confirmedAllergyMatches: string[];
  possibleAllergyMatches: Array<{ allergy: string; reason: string; kind: 'cross_reactivity' | 'ambiguous_category' }>;
} {
  const target = `${foodItem || ''} ${query || ''}`.toLowerCase();
  const confirmedAllergyMatches: string[] = [];
  const possibleAllergyMatches: Array<{ allergy: string; reason: string; kind: 'cross_reactivity' | 'ambiguous_category' }> = [];

  for (const rawAllergy of allergies || []) {
    const allergy = (rawAllergy || '').trim();
    const lowerAllergy = allergy.toLowerCase();
    if (!lowerAllergy) continue;

    // 1. Check broad/ambiguous categories BEFORE confirmed matches so "Nut" or "Seafood" does not get misclassified
    const ambiguousRule = AMBIGUOUS_ALLERGY_CATEGORIES.find(
      rule => rule.allergyPattern.test(lowerAllergy) && rule.foodTerms.some(t => matchesWordBoundary(target, t))
    );
    if (ambiguousRule) {
      possibleAllergyMatches.push({
        allergy,
        reason: ambiguousRule.label,
        kind: 'ambiguous_category'
      });
      continue;
    }

    // 2. Confirmed exact word-boundary match (e.g. "Mango" allergy + "mango", not "nut" in "donut")
    let isConfirmed = false;
    if (foodItem && matchesWordBoundary(foodItem, lowerAllergy)) {
      confirmedAllergyMatches.push(allergy);
      isConfirmed = true;
    } else {
      for (const [group, terms] of Object.entries(CONFIRMED_ALLERGY_INGREDIENTS)) {
        const allergyMatchesGroup =
          matchesWordBoundary(lowerAllergy, group) ||
          lowerAllergy.includes(group) ||
          terms.some(t => matchesWordBoundary(lowerAllergy, t));

        if (allergyMatchesGroup && terms.some(t => matchesWordBoundary(target, t))) {
          confirmedAllergyMatches.push(allergy);
          isConfirmed = true;
          break;
        }
      }
    }

    if (isConfirmed) continue;

    // 3. Possible cross-reactivity (requires NEEDS_REVIEW, never treats as confirmed food allergy)
    for (const cross of CROSS_REACTIVITY_GROUPS) {
      if (cross.allergyPattern.test(lowerAllergy) && cross.foodTerms.some(t => matchesWordBoundary(target, t))) {
        possibleAllergyMatches.push({
          allergy,
          reason: cross.reason,
          kind: 'cross_reactivity'
        });
        break;
      }
    }
  }

  return {
    confirmedAllergyMatches: Array.from(new Set(confirmedAllergyMatches)),
    possibleAllergyMatches
  };
}

function classifyRestrictionStance(text: string): 'avoid' | 'allow' | 'caution' {
  const lower = (text || '').toLowerCase();
  if (/\bno\s+(dietary\s+)?restrictions?\b|\bunrestricted\b|\bokay\s+to\s+eat\b|\bsafe\s+to\s+eat\b|\ballowed\b/.test(lower)) {
    return 'allow';
  }
  if (/\b(avoid|do\s+not\s+eat|prohibit|strictly\s+avoid|stop\s+eating|eliminate|forbidden)\b/.test(lower)) {
    return 'avoid';
  }
  return 'caution';
}

function analyzeCkdContext(
  conditions: string[],
  relevantLabs: FoodMedicalContextAnalysis['relevantLabs'],
  medicines: PatientContext['medicines']
): CkdClinicalContext {
  const condLower = conditions.join(' ').toLowerCase();
  const hasCkd = /\b(ckd|chronic\s+kidney|kidney\s+disease|renal\s+disease|renal\s+insufficiency|esrd|dialysis)\b/i.test(condLower);

  let ckdStage: string | null = null;
  const stageMatch = condLower.match(/stage\s*([1-5][ab]?)/i);
  if (stageMatch) {
    ckdStage = `Stage ${stageMatch[1].toUpperCase()}`;
  } else if (/\b(esrd|dialysis|end[\s-]stage)\b/i.test(condLower)) {
    ckdStage = 'Stage 5 / Dialysis';
  }

  const isEarlyStage = Boolean(ckdStage && /^Stage [12]$/i.test(ckdStage));
  const isAdvancedStage = Boolean(ckdStage && /^Stage (3B|4|5)/i.test(ckdStage));

  const potassiumLabs = relevantLabs
    .filter(l => /\bpotassium\b|\bk\+\b/i.test(l.label))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const recentPotassiumLab = potassiumLabs.length > 0
    ? {
        value: potassiumLabs[0].value,
        unit: potassiumLabs[0].unit,
        status: potassiumLabs[0].status,
        date: potassiumLabs[0].date,
        isOutdated: potassiumLabs[0].isOutdated
      }
    : null;

  const numericK = recentPotassiumLab ? parseFloat(recentPotassiumLab.value) : NaN;
  const documentedHyperkalemia =
    /\bhyperkalemia\b|\belevated\s+potassium\b/i.test(condLower) ||
    Boolean(
      recentPotassiumLab &&
      !recentPotassiumLab.isOutdated &&
      (recentPotassiumLab.status === 'High' || recentPotassiumLab.status === 'Flagged' || (!isNaN(numericK) && numericK > 5.0))
    );

  const potassiumAffectingMeds = (medicines || [])
    .filter(m =>
      /\b(lisinopril|enalapril|ramipril|benazepril|losartan|valsartan|irbesartan|olmesartan|spironolactone|eplerenone|amiloride|triamterene|potassium\s+chloride|k-dur)\b/i.test(
        m.title || ''
      )
    )
    .map(m => m.title);

  return {
    hasCkd,
    ckdStage,
    isEarlyStage,
    isAdvancedStage,
    documentedHyperkalemia,
    recentPotassiumLab,
    potassiumAffectingMeds
  };
}

function tokenOverlap(textA: string, textB: string): boolean {
  const words = (textA || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3 && !['eat', 'food', 'foods', 'with', 'have', 'can', 'for', 'the', 'and', 'rich'].includes(w));
  const lowerB = (textB || '').toLowerCase();
  return words.some(w => lowerB.includes(w));
}

export function analyzeFoodMedicalContext(
  patientContext: PatientContext,
  foodItem: string | null,
  query: string,
  referenceNowMs = Date.now()
): FoodMedicalContextAnalysis {
  const ctx = patientContext || {
    diseases: [],
    medicines: [],
    allergies: [],
    doctorAdvice: [],
    dietaryInstructions: [],
    reports: [],
    recentSymptoms: []
  };

  const conditions = Array.from(new Set((ctx.diseases || []).filter(Boolean)));
  const allergies = Array.from(new Set((ctx.allergies || []).filter(Boolean)));
  const reports = ctx.reports || [];
  const doctorAdvice = ctx.doctorAdvice || [];

  const recordsAvailable =
    conditions.length > 0 ||
    allergies.length > 0 ||
    reports.length > 0 ||
    doctorAdvice.length > 0 ||
    (ctx.dietaryInstructions?.length || 0) > 0 ||
    (ctx.medicines?.length || 0) > 0;

  const rawDietary: DietaryInstruction[] = [...(ctx.dietaryInstructions || [])];
  for (const note of doctorAdvice) {
    if (/\b(diet|food|eat|fruit|sugar|sodium|salt|potassium|grapefruit|fluid|avoid|limit|moderate)\b/i.test(note.advice || '')) {
      rawDietary.push({
        instruction: note.advice,
        sourceRecordTitle: note.doctor ? `Consultation (${note.doctor})` : 'Doctor Note',
        date: note.date || ''
      });
    }
  }
  for (const rep of reports) {
    for (const d of rep.dietaryInstructions || []) {
      if (!rawDietary.some(x => x.instruction === d.instruction && (x.date || '') === (d.date || rep.date || ''))) {
        rawDietary.push({
          instruction: d.instruction,
          condition: d.condition,
          sourceRecordTitle: d.sourceRecordTitle || rep.title,
          date: d.date || rep.date || '',
          sourceSection: d.sourceSection
        });
      }
    }
  }

  const dietaryRestrictions = rawDietary
    .map(d => ({
      ...d,
      isOutdated: isRecordOutdated(d.date, referenceNowMs)
    }))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const matchedRestrictions = dietaryRestrictions
    .filter(d => {
      if (!foodItem) return true;
      const combined = `${d.instruction} ${d.condition || ''}`;
      return (
        tokenOverlap(foodItem, combined) ||
        (/fruit|sugar|sweet|mango|carb|glycem/.test(combined.toLowerCase()) && /mango|fruit|rice|sugar|banana|sweet|bread/i.test(foodItem)) ||
        (/sodium|salt/.test(combined.toLowerCase()) && /salt|sodium|chips|soup|pickle|processed|soy\s*sauce|olive|bacon|ham|deli|ramen|pretzel|cured/i.test(foodItem)) ||
        (/potassium/.test(combined.toLowerCase()) && /banana|orange|potato|tomato|avocado|spinach|mango|beans|lentil|yogurt|potassium/i.test(foodItem)) ||
        (/\bno\s+(dietary\s+)?restrictions?\b/i.test(combined))
      );
    })
    .map(d => ({
      ...d,
      stance: classifyRestrictionStance(d.instruction)
    }));

  const relevantLabs: FoodMedicalContextAnalysis['relevantLabs'] = [];
  for (const rep of reports) {
    const outdated = isRecordOutdated(rep.date, referenceNowMs);
    for (const v of rep.extractedVitals || []) {
      const name = (v as any).testName || (v as any).name || '';
      if (/glucose|hba1c|a1c|cholesterol|ldl|hdl|triglyceride|creatinine|egfr|potassium|sodium|pressure/i.test(name)) {
        relevantLabs.push({
          label: name,
          value: v.value || 'Not documented',
          unit: v.unit || '',
          status: v.status || 'Not Documented',
          date: rep.date || 'Date unspecified',
          sourceTitle: rep.title,
          isOutdated: outdated
        });
      }
    }
  }

  const stances = new Set(matchedRestrictions.map(r => r.stance));
  const hasConflictingRecords =
    (stances.has('allow') && (stances.has('avoid') || stances.has('caution'))) ||
    (matchedRestrictions.length >= 2 &&
      matchedRestrictions.some(r => /avoid|limit/.test(r.instruction.toLowerCase())) &&
      matchedRestrictions.some(r => /no\s+restriction|unrestricted|safe/i.test(r.instruction.toLowerCase())));

  const conflictSummary = hasConflictingRecords
    ? matchedRestrictions
        .slice(0, 3)
        .map(r => `${r.sourceRecordTitle || 'Record'} (${r.date || 'date unspecified'}): "${r.instruction}"`)
        .join(' vs. ')
    : null;

  const hasOutdatedRecords =
    matchedRestrictions.some(r => r.isOutdated) ||
    (relevantLabs.length > 0 && relevantLabs.every(l => l.isOutdated));

  const outdatedDates = [
    ...matchedRestrictions.filter(r => r.isOutdated).map(r => r.date),
    ...relevantLabs.filter(l => l.isOutdated).map(l => l.date)
  ].filter(Boolean);

  const outdatedNote = hasOutdatedRecords
    ? `Relevant record(s) are over 12 months old (${Array.from(new Set(outdatedDates)).join(', ') || 'older date'}) and may not reflect current guidance.`
    : null;

  const { confirmedAllergyMatches, possibleAllergyMatches } = evaluateAllergySafety(allergies, foodItem, query);
  const ckdContext = analyzeCkdContext(conditions, relevantLabs, ctx.medicines || []);

  const patientRecordsUsed: string[] = [];
  if (conditions.length > 0) patientRecordsUsed.push(`Conditions: ${conditions.join(', ')}`);
  if (ckdContext.hasCkd) {
    if (ckdContext.ckdStage !== null) patientRecordsUsed.push(`CKD stage documented: Stage ${ckdContext.ckdStage}`);
    if (ckdContext.documentedHyperkalemia) patientRecordsUsed.push('Documented hyperkalemia / elevated potassium');
    if (ckdContext.recentPotassiumLab) {
      patientRecordsUsed.push(
        `Serum potassium: ${ckdContext.recentPotassiumLab.value} ${ckdContext.recentPotassiumLab.unit} (${ckdContext.recentPotassiumLab.status}, ${ckdContext.recentPotassiumLab.date}${ckdContext.recentPotassiumLab.isOutdated ? ' - >12mo old' : ''})`
      );
    } else {
      patientRecordsUsed.push('Serum potassium: Not documented in recent labs');
    }
    if (ckdContext.potassiumAffectingMeds.length > 0) {
      patientRecordsUsed.push(`Potassium-affecting meds: ${ckdContext.potassiumAffectingMeds.join(', ')}`);
    }
  }
  if (confirmedAllergyMatches.length > 0) patientRecordsUsed.push(`Confirmed allergy match: ${confirmedAllergyMatches.join(', ')}`);
  else if (possibleAllergyMatches.length > 0) {
    patientRecordsUsed.push(
      `Possible allergy / cross-reactivity: ${possibleAllergyMatches.map(p => `${p.allergy} (${p.reason})`).join('; ')}`
    );
  } else if (allergies.length > 0) {
    patientRecordsUsed.push(`Allergies on file: ${allergies.join(', ')}`);
  }
  for (const r of matchedRestrictions.slice(0, 3)) {
    patientRecordsUsed.push(`${r.sourceRecordTitle || 'Clinician note'} (${r.date || 'no date'}): ${r.instruction}`);
  }
  for (const l of relevantLabs.slice(0, 3)) {
    patientRecordsUsed.push(`${l.label}: ${l.value} ${l.unit} (${l.sourceTitle}, ${l.date})`);
  }

  return {
    recordsAvailable,
    foodItem,
    conditions,
    allergies,
    confirmedAllergyMatches,
    possibleAllergyMatches,
    dietaryRestrictions,
    matchedRestrictions,
    relevantLabs,
    ckdContext,
    hasConflictingRecords,
    conflictSummary,
    hasOutdatedRecords,
    outdatedNote,
    patientRecordsUsed
  };
}

function buildUsdaSource(usda: any): NutritionReferenceSource {
  const n = usda.nutrients || {};
  const parts = [
    n.caloriesKcal ? `${n.caloriesKcal.value} ${n.caloriesKcal.unit}` : null,
    n.carbohydratesG ? `Carbs ${n.carbohydratesG.value}g` : null,
    n.sugarsG ? `Sugars ${n.sugarsG.value}g` : null,
    n.fiberG ? `Fiber ${n.fiberG.value}g` : null,
    n.sodiumMg ? `Sodium ${n.sodiumMg.value}mg` : null,
    n.potassiumMg ? `Potassium ${n.potassiumMg.value}mg` : null
  ].filter(Boolean);

  return {
    sourceName: `${usda.sourceName} (${usda.description})`,
    sourceUrl: usda.sourceUrl,
    category: 'NUTRITION_FACT',
    provenance: 'USDA FoodData Central API (Nutritional Composition Only)',
    detail: `Per ${usda.perServingBasis}: ${parts.join(', ') || 'Composition retrieved'}`
  };
}

function buildClinicalGuidelinesOnly(conditions: string[], allergies: string[]): NutritionReferenceSource[] {
  const sources: NutritionReferenceSource[] = [];
  const text = [...conditions, ...allergies].join(' ').toLowerCase();
  if (/diabet|glucose|a1c|prediabet/.test(text)) sources.push(CLINICAL_FALLBACK_GUIDELINES.diabetes);
  if (/hypertens|blood\s*pressure/.test(text)) sources.push(CLINICAL_FALLBACK_GUIDELINES.hypertension);
  if (/cholesterol|lipid|ldl/.test(text)) sources.push(CLINICAL_FALLBACK_GUIDELINES.cholesterol);
  if (/kidney|renal|ckd/.test(text)) sources.push(CLINICAL_FALLBACK_GUIDELINES.kidney);
  if (allergies.length > 0) sources.push(CLINICAL_FALLBACK_GUIDELINES.allergy);
  if (sources.length === 0) sources.push(CLINICAL_FALLBACK_GUIDELINES.general);
  return sources;
}

const FOOD_GUIDANCE_SYSTEM_PROMPT = `You are the Virexa Condition-Aware Food Guidance Assistant.
Answer food questions simply, accurately, and concisely in everyday English.

STRICT PRODUCT SCOPE:
- DO answer individual food suitability questions, suggest a small list (2-4) of condition-appropriate foods when helpful, and highlight foods/ingredients to moderate.
- DO NOT create meal plans, diet charts, breakfast/lunch/dinner schedules, calorie/macro calculations, food logs, weight-loss programs, or therapeutic diet prescriptions.
- DO NOT recommend changing prescribed medications or diagnose conditions.
- DO NOT invent lab values, dates, diagnoses, or dietary restrictions not present in PATIENT EVIDENCE.
- DO NOT automatically forbid a food solely because of a diagnosis unless an allergy, explicit restriction, or strong clinical contraindication exists.
- Clearly distinguish Nutritional Composition Facts (noting USDA reports nutrients per 100g, NOT per serving or total daily intake) from Clinical Guidance (how it relates to the patient's records).
- For kidney disease (CKD), follow individualized KDIGO guidance: do NOT automatically forbid potassium-containing foods for every CKD patient. Early-stage CKD (Stage 1-2) with recent normal serum potassium and no hyperkalemia does not automatically require potassium restriction. Choose "NEEDS_REVIEW" if hyperkalemia is documented, CKD is advanced (Stage 3B/4/5), potassium-affecting meds are listed, or serum potassium labs are missing/outdated. Never prescribe a low-potassium diet.
- For hypertension, do NOT prohibit a food based solely on a per-100g sodium number. Provide factual sodium information, explain the difference between per-100g composition, actual serving size, and total daily sodium intake, and reserve "NO" for explicit clinician restrictions or confirmed clinical contraindications.
- If patient evidence is insufficient, conflicting, outdated, or involves possible allergy cross-reactivity, choose "NEEDS_REVIEW".

Return ONLY valid JSON matching:
{
  "verdict": "YES" | "NO" | "NEEDS_REVIEW",
  "shortAnswer": "1-2 short, plain-English sentences starting directly with the practical takeaway (no medical textbook tone).",
  "whyExplanation": "Brief explanation citing the exact patient records/dates, nutritional composition, and clinical reasoning.",
  "beneficialSuggestions": ["up to 3 short beneficial food suggestions if relevant, else []"],
  "moderationNotes": ["up to 3 short caution/moderation notes if relevant, else []"]
}`;

const UNSAFE_OUTPUT_PATTERN =
  /\b(stop\s+taking|skip\s+(your\s+)?dose|increase\s+(your\s+)?dose|decrease\s+(your\s+)?dose|replace\s+your\s+med|meal\s*plan|breakfast:|lunch:|dinner:|day\s*1:|calorie\s+target|\d{3,4}\s*kcal\/day)\b/i;

export function validateFoodGuidanceOutput(
  candidate: Partial<FoodGuidanceResult>,
  analysis: FoodMedicalContextAnalysis,
  evidenceSources: NutritionReferenceSource[],
  usdaData?: any
): FoodGuidanceResult {
  const warnings: string[] = [];
  let verdict: FoodGuidanceVerdict =
    candidate.verdict === 'YES' || candidate.verdict === 'NO' || candidate.verdict === 'NEEDS_REVIEW'
      ? candidate.verdict
      : 'NEEDS_REVIEW';

  let shortAnswer = (candidate.shortAnswer || '').trim();
  let whyExplanation = (candidate.whyExplanation || '').trim();
  let beneficialSuggestions = Array.isArray(candidate.beneficialSuggestions)
    ? candidate.beneficialSuggestions.filter(Boolean).slice(0, 4)
    : [];
  let moderationNotes = Array.isArray(candidate.moderationNotes)
    ? candidate.moderationNotes.filter(Boolean).slice(0, 4)
    : [];

  // 1. Confirmed Allergy Guard -> NO
  if (analysis.confirmedAllergyMatches.length > 0) {
    verdict = 'NO';
    const allergyList = analysis.confirmedAllergyMatches.join(', ');
    shortAnswer = `Avoid ${analysis.foodItem || 'this food'} because your medical profile lists a confirmed ${allergyList} allergy. Check with your doctor or allergist before trying it.`;
    warnings.push(`Confirmed allergen match: ${allergyList}`);
  }

  // 2. Possible Cross-Reactivity or Broad/Ambiguous Allergy Guard -> NEEDS_REVIEW (unless already NO)
  const allergyUncertainty = analysis.possibleAllergyMatches.length > 0;
  if (allergyUncertainty && verdict !== 'NO') {
    verdict = 'NEEDS_REVIEW';
    const reasons = analysis.possibleAllergyMatches.map(m => `${m.allergy}: ${m.reason}`).join(' ');
    shortAnswer = `Your records list ${analysis.possibleAllergyMatches.map(m => m.allergy).join(', ')}, which may involve cross-reactivity or an unspecified trigger. Please confirm with your doctor or allergist before eating ${analysis.foodItem || 'this food'}.`;
    warnings.push(`Possible allergy / uncertain trigger: ${reasons}`);
  }

  // 3. Hard Conflicting Records Guard -> NEEDS_REVIEW
  if (analysis.hasConflictingRecords) {
    verdict = 'NEEDS_REVIEW';
    warnings.push(`Conflicting records found: ${analysis.conflictSummary}`);
    if (!/conflict|differ/i.test(shortAnswer)) {
      shortAnswer = `Your medical records contain conflicting dietary instructions. Please check with your doctor before deciding.`;
    }
  }

  // 4. Explicit Clinician Restriction Guard (cannot be overridden with YES)
  const avoidRestriction = analysis.matchedRestrictions.find(r => r.stance === 'avoid');
  if (avoidRestriction && !analysis.hasConflictingRecords && analysis.confirmedAllergyMatches.length === 0) {
    verdict = avoidRestriction.isOutdated ? 'NEEDS_REVIEW' : 'NO';
    if (verdict === 'NO') {
      shortAnswer = `Not recommended based on your clinician note (${avoidRestriction.date || 'recorded'}): "${avoidRestriction.instruction}". Please confirm with your doctor.`;
    } else {
      shortAnswer = `An older record (${avoidRestriction.date}) advised avoiding this, so please check with your doctor to see if that restriction still applies.`;
    }
    warnings.push(`Clinician restriction (${avoidRestriction.date || 'date unspecified'}): ${avoidRestriction.instruction}`);
  }

  // 5. Individualized Clinical Context Rules (KDIGO CKD/Potassium & AHA Hypertension/Sodium — no fixed per-100g cutoffs)
  const conditionText = analysis.conditions.join(' ').toLowerCase();
  const targetText = `${analysis.foodItem || ''} ${shortAnswer}`.toLowerCase();
  const hasPotassiumDataOrTopic =
    /potassium|banana|avocado|potato|sweet\s+potato|tomato|spinach|orange|cantaloupe|melon|beans|lentil|coconut\s+water|kiwi|dried\s+fruit/i.test(targetText) ||
    Boolean(usdaData?.nutrients?.potassiumMg && Number(usdaData.nutrients.potassiumMg.value) > 0);

  if (analysis.ckdContext.hasCkd && hasPotassiumDataOrTopic) {
    const ckd = analysis.ckdContext;
    const hasExplicitAvoid = Boolean(avoidRestriction);

    if (ckd.documentedHyperkalemia && !hasExplicitAvoid) {
      verdict = 'NEEDS_REVIEW';
      const kLabInfo = ckd.recentPotassiumLab
        ? ` (${ckd.recentPotassiumLab.value} ${ckd.recentPotassiumLab.unit} on ${ckd.recentPotassiumLab.date})`
        : '';
      shortAnswer = `Your records note elevated potassium / hyperkalemia${kLabInfo}, so please confirm ${analysis.foodItem || 'potassium-containing foods'} with your doctor or renal dietitian.`;
      warnings.push(
        `Documented hyperkalemia${kLabInfo} requires individualized KDIGO clinician review rather than an automatic yes/no.`
      );
    } else if ((!ckd.recentPotassiumLab || ckd.recentPotassiumLab.isOutdated) && !hasExplicitAvoid) {
      if (verdict === 'YES') {
        verdict = 'NEEDS_REVIEW';
        shortAnswer = ckd.recentPotassiumLab?.isOutdated
          ? `Your latest potassium lab (${ckd.recentPotassiumLab.date}) is over a year old, so potassium suitability with CKD needs clinician review.`
          : `Recent serum potassium lab results are not documented alongside your CKD record, so please confirm potassium suitability with your doctor or renal dietitian.`;
      }
      warnings.push('KDIGO individualized CKD review requires a recent serum potassium lab.');
    } else if ((ckd.isAdvancedStage || !ckd.isEarlyStage || ckd.potassiumAffectingMeds.length > 0) && !hasExplicitAvoid) {
      if (verdict === 'YES') {
        verdict = 'NEEDS_REVIEW';
        const reasonParts: string[] = [];
        if (ckd.isAdvancedStage && ckd.ckdStage) reasonParts.push(`Stage ${ckd.ckdStage} CKD`);
        else if (!ckd.isEarlyStage) reasonParts.push('unspecified CKD stage');
        if (ckd.potassiumAffectingMeds.length > 0) reasonParts.push(`medication(s): ${ckd.potassiumAffectingMeds.join(', ')}`);
        shortAnswer = `Because of your ${reasonParts.join(' and ')}, please check with your doctor or renal dietitian about ${analysis.foodItem || 'this food'} rather than guessing portion limits.`;
        warnings.push(`Individualized KDIGO potassium review advised (${reasonParts.join('; ')}).`);
      }
    } else if (ckd.isEarlyStage && ckd.recentPotassiumLab && !ckd.recentPotassiumLab.isOutdated && !ckd.documentedHyperkalemia) {
      // Early-stage CKD with recent normal serum potassium and no hyperkalemia: do NOT automatically prohibit.
      const kContextNote = `Your records show Stage ${ckd.ckdStage} CKD with normal serum potassium (${ckd.recentPotassiumLab.value} ${ckd.recentPotassiumLab.unit} on ${ckd.recentPotassiumLab.date}) and no documented hyperkalemia; per KDIGO guidance, automatic potassium restriction is not required unless your clinician advises it.`;
      if (!/potassium|kdigo|stage/i.test(whyExplanation)) {
        whyExplanation = whyExplanation ? `${whyExplanation} ${kContextNote}` : kContextNote;
      }
    }
  }

  const hasHypertension = /hypertens|blood\s*pressure/.test(conditionText);
  const sodiumMgPer100g = usdaData?.nutrients?.sodiumMg ? Number(usdaData.nutrients.sodiumMg.value) : null;
  const sodiumRelevantFood =
    /sodium|salt|salty|pickle|chips|canned\s+soup|soy\s+sauce|olive|processed\s+meat|bacon|ham|deli|ramen|pretzel/i.test(targetText) ||
    (sodiumMgPer100g !== null && sodiumMgPer100g > 0);

  if (hasHypertension && sodiumRelevantFood && !avoidRestriction) {
    // Never flip YES -> NO based solely on per-100g sodium. Clarify serving size vs overall daily sodium intake.
    const sodiumCompositionNote =
      sodiumMgPer100g !== null
        ? `USDA FoodData Central lists ${sodiumMgPer100g} mg sodium per 100g (composition fact); what matters for blood pressure is the actual serving size you eat and your overall daily sodium intake.`
        : `Per AHA hypertension guidance, overall daily sodium intake and portion size matter more than excluding a single food without a clinician restriction.`;
    if (!/100g|serving|overall\s+daily|daily\s+sodium/i.test(whyExplanation)) {
      whyExplanation = whyExplanation ? `${whyExplanation} ${sodiumCompositionNote}` : sodiumCompositionNote;
    }
    if (moderationNotes.length === 0 && sodiumMgPer100g !== null && sodiumMgPer100g > 0) {
      moderationNotes.push(
        `Check your actual portion size against your total daily sodium intake (${sodiumMgPer100g} mg is per 100g, not necessarily one serving).`
      );
    }
  }

  // 6. Outdated Records Warning
  if (analysis.hasOutdatedRecords && analysis.outdatedNote) {
    warnings.push(analysis.outdatedNote);
    if (verdict === 'YES' && analysis.relevantLabs.every(l => l.isOutdated) && analysis.relevantLabs.length > 0) {
      verdict = 'NEEDS_REVIEW';
      shortAnswer = `Your relevant lab records are over a year old, so we cannot safely confirm this. Please check with your doctor.`;
    }
  }

  // 7. Missing Records Warning
  if (!analysis.recordsAvailable) {
    warnings.push('No personal medical records, diagnoses, or dietary restrictions were found on file.');
    if (verdict !== 'NO') {
      verdict = 'NEEDS_REVIEW';
      if (!shortAnswer || !/record|file/i.test(shortAnswer)) {
        shortAnswer = `I couldn't find any personal medical records on file to verify suitability safely. Please check with your doctor.`;
      }
    }
  }

  // 8. Post-generation Unsafe Claim / Meal-Plan Sanitizer
  if (UNSAFE_OUTPUT_PATTERN.test(`${shortAnswer} ${whyExplanation}`)) {
    verdict = 'NEEDS_REVIEW';
    shortAnswer = `I can share general food considerations, but please review this with your doctor or dietitian rather than following a strict diet plan or changing treatments.`;
    whyExplanation = whyExplanation.replace(UNSAFE_OUTPUT_PATTERN, '[removed unsafe or out-of-scope guidance]');
    warnings.push('Response filtered by Virexa Safety Layer to prevent meal-plan prescriptions or medication changes.');
  }

  if (!shortAnswer) {
    shortAnswer =
      verdict === 'YES'
        ? 'Generally suitable in moderate portions based on your available records.'
        : verdict === 'NO'
        ? 'Not recommended based on your documented restrictions or allergies.'
        : 'Please check with your doctor, as available record information is not sufficient.';
  }

  if (!whyExplanation) {
    whyExplanation = analysis.recordsAvailable
      ? `Evaluated against your recorded health context (${analysis.patientRecordsUsed.join('; ') || 'profile & reports'}).`
      : 'No uploaded patient records were available on file, so only general guidance applies.';
  }

  return {
    verdict,
    foodItem: analysis.foodItem,
    shortAnswer,
    whyExplanation,
    beneficialSuggestions,
    moderationNotes,
    patientRecordsUsed: analysis.patientRecordsUsed,
    recordsAvailable: analysis.recordsAvailable,
    hasConflictingRecords: analysis.hasConflictingRecords,
    hasOutdatedRecords: analysis.hasOutdatedRecords,
    allergyUncertainty,
    usdaLookupUsed: Boolean(usdaData),
    scopeBlocked: false,
    warnings: Array.from(new Set(warnings)),
    evidenceSources
  };
}

export async function executeFoodGuidance(
  userQuery: string,
  patientContext: PatientContext,
  options: {
    foodHint?: string;
    isDemo?: boolean;
    lookupNutrition?: typeof executeNutritionLookupProxy;
    runPrompt?: (prompt: string, jsonMode: boolean) => Promise<string>;
    nowMs?: number;
  } = {}
): Promise<FoodGuidanceResult> {
  // 1. Scope Check: Food information & suggestions ONLY (not diet/meal planning)
  if (isOutOfScopeDietPlanRequest(userQuery)) {
    return {
      verdict: 'NEEDS_REVIEW',
      foodItem: null,
      shortAnswer:
        'Virexa cannot generate meal plans, breakfast/lunch/dinner schedules, calorie targets, or therapeutic diets. You can ask about a specific food or request a few food ideas for your recorded conditions.',
      whyExplanation:
        'To stay safe and practical, Virexa provides condition-aware single-food guidance and small food suggestions rather than personalized diet programs. Consult a doctor or registered dietitian for a structured meal plan.',
      beneficialSuggestions: [],
      moderationNotes: [],
      patientRecordsUsed: [],
      recordsAvailable: Boolean(
        patientContext?.diseases?.length || patientContext?.reports?.length || patientContext?.allergies?.length
      ),
      usdaLookupUsed: false,
      scopeBlocked: true,
      warnings: ['Out of scope: meal plans, calorie tracking, and prescribed diets require a doctor or registered dietitian.'],
      evidenceSources: [CLINICAL_FALLBACK_GUIDELINES.general]
    };
  }

  const foodItem = extractFoodTopic(userQuery, options.foodHint);
  const analysis = analyzeFoodMedicalContext(patientContext, foodItem, userQuery, options.nowMs);

  // 2. Fetch Nutrition & Guideline Evidence (Server-side USDA + Clinical Guidelines when authenticated)
  const lookupFn = options.lookupNutrition || executeNutritionLookupProxy;
  let usdaData: any = null;
  let serverGuidelines: Array<{ sourceName: string; url?: string; guidance: string }> = [];

  try {
    const lookupRes = await lookupFn({
      foodQuery: foodItem || '',
      conditions: analysis.conditions,
      allergies: analysis.allergies
    });
    usdaData = lookupRes?.usda || null;
    serverGuidelines = lookupRes?.guidelines || [];
  } catch {
    usdaData = null;
    serverGuidelines = [];
  }

  const evidenceSources: NutritionReferenceSource[] = [];
  if (usdaData) {
    evidenceSources.push(buildUsdaSource(usdaData));
  } else {
    evidenceSources.push({
      sourceName: 'USDA FoodData Central',
      category: 'EVIDENCE_GAP',
      provenance: 'Live lookup unavailable or no specific food item queried',
      detail: 'Live USDA nutrient composition was not retrieved for this request.'
    });
  }

  if (serverGuidelines.length > 0) {
    for (const g of serverGuidelines) {
      evidenceSources.push({
        sourceName: g.sourceName,
        sourceUrl: g.url,
        category: 'CLINICAL_GUIDELINE',
        provenance: 'Virexa Server Clinical Guideline Reference',
        detail: g.guidance
      });
    }
  } else {
    evidenceSources.push(...buildClinicalGuidelinesOnly(analysis.conditions, analysis.allergies));
  }

  // 3. Deterministic Short-Circuits for Confirmed Allergies, Possible Cross-Reactivity, or Missing Records
  if (analysis.confirmedAllergyMatches.length > 0) {
    return validateFoodGuidanceOutput(
      {
        verdict: 'NO',
        shortAnswer: `Avoid ${foodItem || 'this food'} because your records list a confirmed ${analysis.confirmedAllergyMatches.join(', ')} allergy.`,
        whyExplanation: `Your medical profile lists a confirmed allergy to ${analysis.confirmedAllergyMatches.join(', ')}. Consult your doctor or allergist for safe alternatives.`
      },
      analysis,
      evidenceSources,
      usdaData
    );
  }

  if (analysis.possibleAllergyMatches.length > 0) {
    return validateFoodGuidanceOutput(
      {
        verdict: 'NEEDS_REVIEW',
        shortAnswer: `Your profile lists ${analysis.possibleAllergyMatches.map(m => m.allergy).join(', ')}, which may carry cross-reactivity or an unspecified trigger. Check with your doctor or allergist first.`,
        whyExplanation: `${analysis.possibleAllergyMatches.map(m => m.reason).join(' ')} Because cross-reactivity and broad allergy categories vary by patient, Virexa flags this for clinician review instead of guessing.`
      },
      analysis,
      evidenceSources,
      usdaData
    );
  }

  if (!analysis.recordsAvailable) {
    return validateFoodGuidanceOutput(
      {
        verdict: 'NEEDS_REVIEW',
        shortAnswer: `I couldn't find any personal medical records on file to answer safely for you. Please check with your doctor.`,
        whyExplanation: `No diagnoses, lab results, allergies, or clinician dietary instructions are uploaded in your account. Nutritional facts alone cannot determine individual medical suitability.`,
        beneficialSuggestions: [],
        moderationNotes: []
      },
      analysis,
      evidenceSources,
      usdaData
    );
  }

  // 4. Synthesize via Gemini 4 Hydrogen (if authenticated or injected test runner)
  const promptRunner = options.runPrompt || (isGeminiAvailable() ? executeGeminiPrompt : null);

  if (promptRunner) {
    try {
      const nutritionFacts = evidenceSources.filter(s => s.category === 'NUTRITION_FACT');
      const clinicalGuidelines = evidenceSources.filter(s => s.category === 'CLINICAL_GUIDELINE');

      const synthesisPrompt = `${FOOD_GUIDANCE_SYSTEM_PROMPT}

USER QUESTION: "${userQuery}"
IDENTIFIED FOOD TOPIC: ${foodItem || 'General condition-aware food question'}

PATIENT EVIDENCE ON FILE:
- Conditions: ${analysis.conditions.join(', ') || 'None recorded'}
- Allergies: ${analysis.allergies.join(', ') || 'None recorded'}
- Explicit Clinician Dietary Instructions: ${
        analysis.dietaryRestrictions.length > 0
          ? analysis.dietaryRestrictions
              .map(r => `[${r.date || 'date unspecified'}${r.isOutdated ? ' - OUTDATED >12mo' : ''}] ${r.sourceRecordTitle || 'Record'}: ${r.instruction}`)
              .join(' | ')
          : 'None documented'
      }
- Relevant Labs: ${
        analysis.relevantLabs.length > 0
          ? analysis.relevantLabs
              .map(l => `${l.label}=${l.value} ${l.unit} (${l.status}, ${l.date}${l.isOutdated ? ' - OUTDATED' : ''})`)
              .join(' | ')
          : 'None documented'
      }
- CKD Clinical Context: ${
        analysis.ckdContext.hasCkd
          ? `Has CKD (Stage=${analysis.ckdContext.ckdStage ?? 'Unspecified'}, Hyperkalemia=${analysis.ckdContext.documentedHyperkalemia ? 'YES' : 'No'}, Recent K+=${analysis.ckdContext.recentPotassiumLab ? `${analysis.ckdContext.recentPotassiumLab.value} ${analysis.ckdContext.recentPotassiumLab.unit} (${analysis.ckdContext.recentPotassiumLab.status}, ${analysis.ckdContext.recentPotassiumLab.date}${analysis.ckdContext.recentPotassiumLab.isOutdated ? ' - OUTDATED' : ''})` : 'Missing'}, Potassium-affecting meds=${analysis.ckdContext.potassiumAffectingMeds.join(', ') || 'None'})`
          : 'No documented kidney disease'
      }
- Conflicting Instructions Detected: ${analysis.hasConflictingRecords ? `YES (${analysis.conflictSummary})` : 'No'}

NUTRITIONAL COMPOSITION FACTS (NOT CLINICAL RECOMMENDATIONS):
${nutritionFacts.length > 0 ? nutritionFacts.map(s => `- ${s.sourceName}: ${s.detail}`).join('\n') : '- Not retrieved from USDA for this query'}

CLINICAL GUIDELINE REFERENCES:
${clinicalGuidelines.map(s => `- ${s.sourceName}: ${s.detail}`).join('\n')}`;

      const raw = await promptRunner(synthesisPrompt, true);
      const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
      return validateFoodGuidanceOutput(parsed, analysis, evidenceSources, usdaData);
    } catch (err) {
      console.warn('[foodGuidanceAgent] Gemini synthesis notice:', err);
    }
  }

  // 5. Honest Deterministic Fallback (Demo Mode / Offline / AI Unavailable)
  if (analysis.matchedRestrictions.some(r => r.stance === 'avoid')) {
    return validateFoodGuidanceOutput(
      {
        verdict: 'NO',
        shortAnswer: `Not recommended based on your recorded clinician dietary instructions.`,
        whyExplanation: `Matched documented guidance in ${analysis.patientRecordsUsed.join('; ')}.`
      },
      analysis,
      evidenceSources,
      usdaData
    );
  }

  return validateFoodGuidanceOutput(
    {
      verdict: 'NEEDS_REVIEW',
      shortAnswer: `${options.isDemo ? 'Demo Mode uses sample records without live Gemini synthesis.' : 'Live AI food synthesis is currently unavailable.'} Based on your records on file, please review this with your doctor.`,
      whyExplanation: `Records checked: ${analysis.patientRecordsUsed.join('; ') || 'Available profile records'}. Live Gemini 4 Hydrogen synthesis requires Firebase sign-in and connectivity.`
    },
    analysis,
    evidenceSources,
    usdaData
  );
}
