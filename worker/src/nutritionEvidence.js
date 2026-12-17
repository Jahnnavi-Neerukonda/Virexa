export const CLINICAL_GUIDELINE_REFERENCES = {
  diabetes: {
    sourceName: 'American Diabetes Association (ADA) — Standards of Care in Diabetes',
    url: 'https://diabetes.org/food-nutrition',
    guidance:
      'Focus on overall carbohydrate intake, dietary fiber, and minimally processed whole foods; whole fruits in moderate portions can fit individualized diabetes meal patterns.'
  },
  hypertension: {
    sourceName: 'American Heart Association (AHA) — Dietary & Sodium Guidance',
    url: 'https://www.heart.org/en/healthy-living/healthy-eating',
    guidance:
      'USDA reports sodium per 100g, so evaluate the actual serving eaten and overall daily sodium intake (AHA suggests aiming toward <2,300 mg/day, or ~1,500 mg/day if clinically advised) rather than using a fixed single-food cutoff.'
  },
  cholesterol: {
    sourceName: 'American Heart Association (AHA) — Cholesterol & Saturated Fat Guidance',
    url: 'https://www.heart.org/en/health-topics/cholesterol',
    guidance:
      'Favor soluble fiber and unsaturated fats while limiting saturated and trans fats to support healthy LDL cholesterol.'
  },
  kidney: {
    sourceName: 'National Kidney Foundation (NKF) / KDIGO — CKD Nutrition Guidance',
    url: 'https://www.kidney.org/nutrition',
    guidance:
      'Per KDIGO CKD guidance, potassium limits are individualized rather than automatic for all CKD patients; suitability depends on CKD stage, latest serum potassium labs, medications, and clinician guidance.'
  },
  allergy: {
    sourceName: 'NIAID / AAAAI Food Allergy Clinical Guidelines',
    url: 'https://www.aaaai.org/conditions-treatments/allergies/food-allergy',
    guidance:
      'Strictly avoid confirmed food allergens; verify potential cross-reactivity or broad allergy categories with a physician or allergist.'
  },
  general: {
    sourceName: 'NIH MedlinePlus — Healthy Eating & Nutrition',
    url: 'https://medlineplus.gov/nutrition.html',
    guidance:
      'A balanced eating pattern emphasizes whole vegetables, fruits, whole grains, lean proteins, and moderation of added sugars and sodium.'
  }
};

export function selectClinicalGuidelines(conditions = [], allergies = []) {
  const combined = [...(conditions || []), ...(allergies || [])].join(' ').toLowerCase();
  const refs = [];

  if (/diabet|glucose|a1c|prediabet/.test(combined)) refs.push(CLINICAL_GUIDELINE_REFERENCES.diabetes);
  if (/hypertens|blood\s*pressure/.test(combined)) refs.push(CLINICAL_GUIDELINE_REFERENCES.hypertension);
  if (/cholesterol|lipid|ldl|triglyceride/.test(combined)) refs.push(CLINICAL_GUIDELINE_REFERENCES.cholesterol);
  if (/kidney|renal|ckd/.test(combined)) refs.push(CLINICAL_GUIDELINE_REFERENCES.kidney);
  if (Array.isArray(allergies) && allergies.length > 0) refs.push(CLINICAL_GUIDELINE_REFERENCES.allergy);
  if (refs.length === 0) refs.push(CLINICAL_GUIDELINE_REFERENCES.general);

  return refs;
}

export async function fetchUsdaFoodData(foodQuery, { apiKey, fetchImpl = fetch } = {}) {
  const cleaned = typeof foodQuery === 'string' ? foodQuery.trim().slice(0, 80) : '';
  if (!cleaned || typeof fetchImpl !== 'function') return null;

  const key = apiKey || 'DEMO_KEY';
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(cleaned)}&pageSize=3&dataType=Foundation,SR%20Legacy,Survey%20(FNDDS)&api_key=${encodeURIComponent(key)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetchImpl(url, { method: 'GET', signal: controller.signal });
    if (!resp.ok) return null;
    const json = await resp.json();
    const first = Array.isArray(json?.foods) && json.foods.length > 0 ? json.foods[0] : null;
    if (!first) return null;

    const nutrients = {};
    for (const n of first.foodNutrients || []) {
      const id = n.nutrientId;
      const val = typeof n.value === 'number' ? Math.round(n.value * 10) / 10 : null;
      if (val === null) continue;
      if (id === 1008) nutrients.caloriesKcal = { value: val, unit: n.unitName || 'kcal' };
      if (id === 1003) nutrients.proteinG = { value: val, unit: n.unitName || 'g' };
      if (id === 1004) nutrients.fatG = { value: val, unit: n.unitName || 'g' };
      if (id === 1005) nutrients.carbohydratesG = { value: val, unit: n.unitName || 'g' };
      if (id === 2000) nutrients.sugarsG = { value: val, unit: n.unitName || 'g' };
      if (id === 1079) nutrients.fiberG = { value: val, unit: n.unitName || 'g' };
      if (id === 1093) nutrients.sodiumMg = { value: val, unit: n.unitName || 'mg' };
      if (id === 1092) nutrients.potassiumMg = { value: val, unit: n.unitName || 'mg' };
    }

    return {
      sourceName: 'USDA FoodData Central',
      sourceUrl: first.fdcId ? `https://fdc.nal.usda.gov/fdc-app.html#/food-details/${first.fdcId}/nutrients` : 'https://fdc.nal.usda.gov/',
      fdcId: first.fdcId || null,
      description: first.description || cleaned,
      dataType: first.dataType || 'USDA',
      perServingBasis: '100g',
      nutrients
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
