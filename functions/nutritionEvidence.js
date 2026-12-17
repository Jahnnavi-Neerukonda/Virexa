const CLINICAL_GUIDELINE_REFERENCES = {
  diabetes: {
    sourceName: 'American Diabetes Association (ADA) — Standards of Care in Diabetes & Nutrition Consensus',
    url: 'https://diabetes.org/food-nutrition',
    guidance:
      'No single fruit or carbohydrate food is automatically prohibited for diabetes. Focus on portion size, total carbohydrate load, fiber pairing, and individual blood glucose response.'
  },
  hypertension: {
    sourceName: 'American Heart Association (AHA) — Dietary Guidance & Sodium Recommendations',
    url: 'https://www.heart.org/en/healthy-living/healthy-eating',
    guidance:
      'Overall daily dietary sodium intake and actual serving size matter more than a per-100g value alone. Emphasize whole fruits and vegetables and follow any clinician-documented sodium limits.'
  },
  cholesterol: {
    sourceName: 'American Heart Association (AHA) — Cholesterol & Saturated Fat Guidance',
    url: 'https://www.heart.org/en/health-topics/cholesterol',
    guidance:
      'Favor soluble fiber (oats, beans, fruits, vegetables) and unsaturated fats while moderating saturated and trans fats.'
  },
  kidney: {
    sourceName: 'National Kidney Foundation (NKF) / KDIGO — Nutrition in Chronic Kidney Disease',
    url: 'https://www.kidney.org/nutrition',
    guidance:
      'KDIGO recommends individualized nutrition: dietary potassium restriction is not automatically needed for every CKD patient (especially early-stage CKD without hyperkalemia) and depends on CKD stage, recent serum potassium labs, medications, and clinician guidance.'
  },
  asthma: {
    sourceName: 'AAAAI / NIH NHLBI — Asthma & Food Trigger Guidance',
    url: 'https://www.aaaai.org/conditions-treatments/allergies/food-allergies',
    guidance:
      'Most foods do not trigger asthma unless a true food allergy or sulfite sensitivity is documented.'
  },
  allergy: {
    sourceName: 'NIAID / AAAAI — Food Allergy Clinical Guidelines',
    url: 'https://www.niaid.nih.gov/diseases-conditions/food-allergy',
    guidance:
      'Strict avoidance of documented food allergens and cross-reactive ingredients is required; confirm hidden ingredients and cross-reactivity with an allergist.'
  },
  general: {
    sourceName: 'USDA / HHS Dietary Guidelines & NIH MedlinePlus Nutrition',
    url: 'https://medlineplus.gov/nutrition.html',
    guidance:
      'Balanced whole-food choices with moderation of added sugars and sodium are generally recommended unless specific medical restrictions apply.'
  }
};

const NUTRIENT_IDS = {
  energy: 1008,
  protein: 1003,
  fat: 1004,
  carbs: 1005,
  fiber: 1079,
  sugars: 2000,
  sodium: 1093,
  potassium: 1092,
  satFat: 1258
};

function extractNutrient(foodNutrients, nutrientId) {
  if (!Array.isArray(foodNutrients)) return null;
  const match = foodNutrients.find(n => n?.nutrientId === nutrientId);
  if (!match || typeof match.value !== 'number') return null;
  return {
    value: Math.round(match.value * 10) / 10,
    unit: match.unitName || ''
  };
}

/**
 * Fetches factual nutritional composition from USDA FoodData Central on the server.
 * Never exposes API keys to the frontend.
 */
async function fetchUsdaFoodData(foodQuery, { apiKey = process.env.USDA_API_KEY || 'DEMO_KEY', fetchImpl = globalThis.fetch } = {}) {
  const cleaned = typeof foodQuery === 'string' ? foodQuery.trim() : '';
  if (!cleaned || typeof fetchImpl !== 'function') {
    return null;
  }

  const wholeFoodUrl = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(cleaned)}&dataType=${encodeURIComponent('Foundation,SR Legacy,Survey (FNDDS)')}&pageSize=5`;
  const fallbackUrl = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(cleaned)}&pageSize=5`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    let foods = [];
    const primaryRes = await fetchImpl(wholeFoodUrl, { method: 'GET', signal: controller.signal });
    if (primaryRes.ok) {
      const json = await primaryRes.json();
      foods = Array.isArray(json?.foods) ? json.foods : [];
    }

    if (foods.length === 0) {
      const fallbackRes = await fetchImpl(fallbackUrl, { method: 'GET', signal: controller.signal });
      if (fallbackRes.ok) {
        const json = await fallbackRes.json();
        foods = Array.isArray(json?.foods) ? json.foods : [];
      }
    }

    if (foods.length === 0) return null;

    // Prefer Foundation / SR Legacy / Survey (FNDDS) entries and raw/plain whole food matches
    const preferred =
      foods.find(f => ['Foundation', 'SR Legacy', 'Survey (FNDDS)'].includes(f?.dataType) && /\braw\b/i.test(f?.description || '')) ||
      foods.find(f => ['Foundation', 'SR Legacy', 'Survey (FNDDS)'].includes(f?.dataType)) ||
      foods[0];

    const nutrients = {
      caloriesKcal: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.energy),
      carbohydratesG: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.carbs),
      sugarsG: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.sugars),
      fiberG: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.fiber),
      proteinG: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.protein),
      sodiumMg: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.sodium),
      potassiumMg: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.potassium),
      saturatedFatG: extractNutrient(preferred.foodNutrients, NUTRIENT_IDS.satFat)
    };

    return {
      sourceName: 'USDA FoodData Central',
      sourceUrl: `https://fdc.nal.usda.gov/fdc-app.html#/food-details/${preferred.fdcId}/nutrients`,
      fdcId: preferred.fdcId,
      description: preferred.description || cleaned,
      dataType: preferred.dataType || 'USDA',
      perServingBasis: '100g',
      nutrients
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function selectClinicalGuidelines(conditions = [], allergies = []) {
  const text = [...(conditions || []), ...(allergies || [])].join(' ').toLowerCase();
  const selected = [];
  const pushUnique = (key) => {
    const entry = CLINICAL_GUIDELINE_REFERENCES[key];
    if (entry && !selected.some(s => s.sourceName === entry.sourceName)) {
      selected.push(entry);
    }
  };

  if (/diabet|glucose|a1c|hba1c|insulin|prediabet|glycem/.test(text)) pushUnique('diabetes');
  if (/hypertens|blood\s*pressure|bp/.test(text)) pushUnique('hypertension');
  if (/cholesterol|lipid|ldl|triglyceride|hyperlipid/.test(text)) pushUnique('cholesterol');
  if (/kidney|renal|ckd|creatinine|egfr/.test(text)) pushUnique('kidney');
  if (/asthma|respiratory/.test(text)) pushUnique('asthma');
  if (Array.isArray(allergies) && allergies.length > 0) pushUnique('allergy');

  if (selected.length === 0) {
    pushUnique('general');
  }
  return selected;
}

module.exports = {
  CLINICAL_GUIDELINE_REFERENCES,
  fetchUsdaFoodData,
  selectClinicalGuidelines
};
