const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGeminiHandler } = require('../geminiHandler');

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    headers,
    body: null,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    send(payload) {
      res.body = payload;
      return res;
    }
  };
  return res;
}

test('live @google/genai gemini-4-hydrogen integration: prompt, image intake JSON parsing, HealthPilot reasoning, and report comparison', async (t) => {
  let serverKey = process.env.GEMINI_API_KEY || '';
  if (!serverKey) {
    const localEnvPath = path.resolve(__dirname, '../.env');
    if (fs.existsSync(localEnvPath)) {
      const m = fs.readFileSync(localEnvPath, 'utf8').match(/^GEMINI_API_KEY=(.+)$/m);
      if (m) serverKey = m[1].trim();
    }
  }
  if (!serverKey || serverKey === 'your_gemini_api_key_here') {
    t.skip('GEMINI_API_KEY not provided in functions/.env or environment');
    return;
  }

  const samplePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  const handler = createGeminiHandler({
    auth: {
      async verifyIdToken(token) {
        if (token === 'valid-token-uid1') return { uid: 'uid_alice' };
        throw new Error('Invalid token');
      }
    },
    bucket: {
      file(storagePath) {
        return {
          async exists() {
            return [storagePath === 'users/uid_alice/records/cbc_sample.png'];
          },
          async getMetadata() {
            const buf = Buffer.from(samplePngBase64, 'base64');
            return [{ size: buf.length, contentType: 'image/png' }];
          },
          async download() {
            return [Buffer.from(samplePngBase64, 'base64')];
          }
        };
      }
    },
    getApiKey: () => serverKey
  });

  // 1. Normal Gemini prompt
  const promptReq = {
    method: 'POST',
    headers: { origin: 'http://localhost:3000', authorization: 'Bearer valid-token-uid1' },
    body: { action: 'prompt', prompt: 'Reply with exactly the word OK.', jsonMode: false }
  };
  const promptRes = createMockRes();
  await handler(promptReq, promptRes);
  assert.equal(promptRes.statusCode, 200, `Prompt failed: ${JSON.stringify(promptRes.body)}`);
  assert.equal(promptRes.body.model, 'gemini-4-hydrogen');
  assert.match(promptRes.body.text, /OK/i);

  // 2. Medical image intake + structured JSON parsing
  const intakeReq = {
    method: 'POST',
    headers: { origin: 'http://localhost:3000', authorization: 'Bearer valid-token-uid1' },
    body: {
      action: 'intake',
      fileName: 'cbc_sample.png',
      storagePath: 'users/uid_alice/records/cbc_sample.png',
      prompt:
        'Extract medical details from this image into JSON with keys: {"documentTitle": string, "extractedVitals": array, "unreadableOrUncertain": array}. If no text is readable, return empty extractedVitals and note it in unreadableOrUncertain.'
    }
  };
  const intakeRes = createMockRes();
  await handler(intakeReq, intakeRes);
  assert.equal(intakeRes.statusCode, 200, `Intake failed: ${JSON.stringify(intakeRes.body)}`);
  const parsedIntake = JSON.parse(intakeRes.body.text.replace(/```json|```/g, '').trim());
  assert.equal(typeof parsedIntake.documentTitle, 'string');
  assert.ok(Array.isArray(parsedIntake.extractedVitals));
  assert.ok(Array.isArray(parsedIntake.unreadableOrUncertain));

  // 3. HealthPilot grounded reasoning
  const reasonReq = {
    method: 'POST',
    headers: { origin: 'http://localhost:3000', authorization: 'Bearer valid-token-uid1' },
    body: {
      action: 'prompt',
      jsonMode: false,
      prompt:
        'You are Virexa HealthPilot. Grounded Record: Total Cholesterol 185 mg/dL (Normal, ref <200 mg/dL) on 2026-06-01 (Standard Lipid Profile). User Question: What was my total cholesterol result? Answer in plain language citing the document and date.'
    }
  };
  const reasonRes = createMockRes();
  await handler(reasonReq, reasonRes);
  assert.equal(reasonRes.statusCode, 200, `Reasoning failed: ${JSON.stringify(reasonRes.body)}`);
  assert.match(reasonRes.body.text, /185/);

  // 4. Report comparison JSON parsing
  const compareReq = {
    method: 'POST',
    headers: { origin: 'http://localhost:3000', authorization: 'Bearer valid-token-uid1' },
    body: {
      action: 'prompt',
      jsonMode: true,
      prompt:
        'Compare Record A (2026-01-01: Total Cholesterol 210 mg/dL) and Record B (2026-06-01: Total Cholesterol 185 mg/dL). Return JSON {"newFindings": [], "removedMedications": [], "addedMedications": [], "trends": ["..."], "summary": "..."}.'
    }
  };
  const compareRes = createMockRes();
  await handler(compareReq, compareRes);
  assert.equal(compareRes.statusCode, 200, `Report comparison failed: ${JSON.stringify(compareRes.body)}`);
  const parsedCompare = JSON.parse(compareRes.body.text.replace(/```json|```/g, '').trim());
  assert.ok(Array.isArray(parsedCompare.trends) && parsedCompare.trends.length > 0);
  assert.equal(typeof parsedCompare.summary, 'string');
});
