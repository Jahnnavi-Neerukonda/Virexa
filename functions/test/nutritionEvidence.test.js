const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchUsdaFoodData, selectClinicalGuidelines } = require('../nutritionEvidence');
const { createGeminiHandler } = require('../geminiHandler');

test('selectClinicalGuidelines matches conditions and allergies accurately', () => {
  const diabetes = selectClinicalGuidelines(['Type 2 Diabetes'], []);
  assert.ok(diabetes.some(g => g.sourceName.includes('American Diabetes Association')));

  const allergy = selectClinicalGuidelines([], ['Peanut']);
  assert.ok(allergy.some(g => g.sourceName.includes('NIAID / AAAAI')));

  const general = selectClinicalGuidelines([], []);
  assert.ok(general.some(g => g.sourceName.includes('NIH MedlinePlus')));

  const htnAndCkd = selectClinicalGuidelines(['Hypertension', 'Chronic Kidney Disease'], []);
  const htnRef = htnAndCkd.find(g => g.sourceName.includes('American Heart Association'));
  const ckdRef = htnAndCkd.find(g => g.sourceName.includes('KDIGO'));
  assert.ok(htnRef && /100g|serving|overall\s+daily/i.test(htnRef.guidance));
  assert.ok(ckdRef && /individualized|stage|serum\s+potassium|not\s+automatic/i.test(ckdRef.guidance));
});

test('fetchUsdaFoodData parses Foundation food entry and returns factual composition', async () => {
  const mockFetch = async () => ({
    ok: true,
    async json() {
      return {
        foods: [
          {
            fdcId: 169910,
            description: 'Mangos, raw',
            dataType: 'SR Legacy',
            foodNutrients: [
              { nutrientId: 1008, value: 60, unitName: 'KCAL' },
              { nutrientId: 1005, value: 15, unitName: 'G' },
              { nutrientId: 2000, value: 13.7, unitName: 'G' },
              { nutrientId: 1079, value: 1.6, unitName: 'G' }
            ]
          }
        ]
      };
    }
  });

  const res = await fetchUsdaFoodData('mango', { apiKey: 'TEST_KEY', fetchImpl: mockFetch });
  assert.equal(res.sourceName, 'USDA FoodData Central');
  assert.equal(res.fdcId, 169910);
  assert.equal(res.nutrients.sugarsG.value, 13.7);
  assert.equal(res.nutrients.fiberG.value, 1.6);
});

test('virexaGeminiProxy nutritionLookup enforces authentication and returns server nutrition evidence', async () => {
  const handler = createGeminiHandler({
    auth: {
      async verifyIdToken(token) {
        if (token === 'valid-uid1') return { uid: 'uid_alice' };
        throw new Error('Invalid token');
      }
    },
    getApiKey: () => 'test-key',
    fetchUsdaLookup: async (foodQuery) => ({
      sourceName: 'USDA FoodData Central',
      sourceUrl: 'https://fdc.nal.usda.gov/fdc-app.html#/food-details/169910/nutrients',
      fdcId: 169910,
      description: `Mocked ${foodQuery}`,
      perServingBasis: '100g',
      nutrients: { carbohydratesG: { value: 15, unit: 'G' }, sugarsG: { value: 13.7, unit: 'G' } }
    })
  });

  const unauthRes = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
    send(p) { this.body = p; return this; }
  };
  await handler({ method: 'POST', headers: { origin: 'http://localhost:3000' }, body: { action: 'nutritionLookup', foodQuery: 'mango' } }, unauthRes);
  assert.equal(unauthRes.statusCode, 401);

  const authRes = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
    send(p) { this.body = p; return this; }
  };
  await handler(
    {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', authorization: 'Bearer valid-uid1' },
      body: { action: 'nutritionLookup', foodQuery: 'mango', conditions: ['Type 2 Diabetes'] }
    },
    authRes
  );
  assert.equal(authRes.statusCode, 200);
  assert.equal(authRes.body.usda.fdcId, 169910);
  assert.ok(authRes.body.guidelines.some(g => g.sourceName.includes('American Diabetes Association')));

  // Reject cross-user nutritionLookup userId assertion with 403
  const crossUserRes = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
    send(p) { this.body = p; return this; }
  };
  await handler(
    {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', authorization: 'Bearer valid-uid1' },
      body: { action: 'nutritionLookup', userId: 'uid_bob', foodQuery: 'mango' }
    },
    crossUserRes
  );
  assert.equal(crossUserRes.statusCode, 403);
});
