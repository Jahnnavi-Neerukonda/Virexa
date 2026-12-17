const dns = require('node:dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

const { GoogleGenAI, ThinkingLevel } = require('@google/genai');
const { MAX_BODY_BYTES, REQUIRED_MODEL, validateGeminiRequestBody } = require('./validation');
const { readOwnedStorageFile } = require('./storageAccess');
const { fetchUsdaFoodData, selectClinicalGuidelines } = require('./nutritionEvidence');

const DEFAULT_MODEL = REQUIRED_MODEL;
const DEFAULT_THINKING_LEVEL = ThinkingLevel.HIGH;

function parseAllowedOrigins(rawOrigins) {
  if (Array.isArray(rawOrigins)) return rawOrigins;
  if (typeof rawOrigins === 'string' && rawOrigins.trim()) {
    return rawOrigins.split(',').map(s => s.trim()).filter(Boolean);
  }
  return [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
    'https://virexa-health.web.app',
    'https://virexa-health.firebaseapp.com'
  ];
}

function applyCorsHeaders(req, res, allowedOrigins) {
  const origin = req.headers?.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '3600');
    return true;
  }
  // Requests without Origin (e.g., server-to-server / curl / same-origin rewrite)
  return !origin;
}

function toGenAIParts(promptParts) {
  return promptParts.map(part => {
    if (typeof part === 'string') {
      return { text: part };
    }
    if (part && typeof part === 'object' && part.inlineData) {
      return { inlineData: part.inlineData };
    }
    return part;
  });
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function defaultModelRunnerFactory(apiKey) {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 35000 } });

  return async ({ model, promptParts, jsonMode }) => {
    const config = {
      thinkingConfig: { thinkingLevel: DEFAULT_THINKING_LEVEL }
    };
    if (jsonMode) {
      config.responseMimeType = 'application/json';
    }

    const contents = [{ role: 'user', parts: toGenAIParts(promptParts) }];
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config
        });
        if (typeof response?.text !== 'string' || !response.text.trim()) {
          const emptyErr = new Error('AI model returned an empty response.');
          emptyErr.status = 502;
          throw emptyErr;
        }
        return response.text;
      } catch (err) {
        const status = Number(err?.status || err?.code || 0);
        if (attempt < maxAttempts && (status === 429 || status === 503 || status === 504)) {
          await delay(status === 429 ? 2000 : 900);
          continue;
        }
        const wrapped = new Error(
          status === 429
            ? 'Gemini API rate limit reached. Please wait a moment and retry.'
            : status === 503 || status === 504
            ? 'Gemini 4 Hydrogen is temporarily busy. Please retry shortly.'
            : status === 404
            ? 'Configured Gemini model is unavailable.'
            : status === 400
            ? 'Gemini rejected the request payload.'
            : 'Gemini request failed.'
        );
        wrapped.status =
          status === 429
            ? 429
            : status === 503
            ? 503
            : status === 504
            ? 504
            : status === 400
            ? 400
            : 502;
        wrapped.code = status || 'GEMINI_ERROR';
        throw wrapped;
      }
    }
  };
}

/**
 * Creates the HTTP request handler for Virexa's authenticated Gemini proxy.
 */
function createGeminiHandler({
  auth,
  db = null,
  bucket = null,
  getApiKey,
  getDefaultModel = () => DEFAULT_MODEL,
  getAllowedOrigins = () => parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
  rateLimiter,
  createModelRunner = defaultModelRunnerFactory,
  fetchUsdaLookup = fetchUsdaFoodData
}) {
  return async function handleGeminiRequest(req, res) {
    const allowedOrigins = getAllowedOrigins();
    const originAllowed = applyCorsHeaders(req, res, allowedOrigins);

    if (req.method === 'OPTIONS') {
      return res.status(originAllowed ? 204 : 403).send('');
    }

    if (!originAllowed) {
      return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed. Use POST.' });
    }

    // Enforce payload byte-size limit before processing
    const rawSizeHeader = Number(req.headers?.['content-length'] || 0);
    if (rawSizeHeader > MAX_BODY_BYTES) {
      return res.status(413).json({ error: 'Request payload exceeds maximum 14 MB limit.' });
    }
    if (req.rawBody && Buffer.byteLength(req.rawBody) > MAX_BODY_BYTES) {
      return res.status(413).json({ error: 'Request payload exceeds maximum 14 MB limit.' });
    }

    // Verify Firebase Auth Bearer token on every request
    const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
    const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
    if (!match || !match[1]) {
      return res.status(401).json({ error: 'Authentication required. Missing Bearer ID token.' });
    }

    let verifiedUid;
    try {
      const decodedToken = await auth.verifyIdToken(match[1].trim(), true);
      verifiedUid = decodedToken?.uid;
      if (!verifiedUid) {
        return res.status(401).json({ error: 'Invalid authentication token.' });
      }
    } catch (authErr) {
      console.warn('[virexaGeminiProxy] Token verification failed:', authErr?.code || 'AUTH_INVALID');
      return res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
    }

    // Enforce per-user rate limit & daily quota
    if (rateLimiter) {
      const limitResult = await rateLimiter.checkAndConsume(verifiedUid);
      if (!limitResult.allowed) {
        if (limitResult.retryAfterSeconds) {
          res.setHeader('Retry-After', String(limitResult.retryAfterSeconds));
        }
        return res.status(limitResult.status || 429).json({ error: limitResult.reason });
      }
    }

    // Parse & validate request schema
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: 'Invalid JSON request body.' });
      }
    }

    const serverModel = getDefaultModel();
    const validation = validateGeminiRequestBody(body, verifiedUid, serverModel);
    if (!validation.valid) {
      return res.status(validation.status || 400).json({ error: validation.error });
    }

    if (validation.payload.action === 'nutritionLookup') {
      try {
        const { foodQuery, conditions, allergies } = validation.payload;
        const [usda, guidelines] = await Promise.all([
          foodQuery ? fetchUsdaLookup(foodQuery) : Promise.resolve(null),
          Promise.resolve(selectClinicalGuidelines(conditions, allergies))
        ]);
        return res.status(200).json({
          usda,
          guidelines
        });
      } catch (lookupErr) {
        console.warn('[virexaGeminiProxy] Nutrition lookup notice:', lookupErr?.message || 'LOOKUP_ERROR');
        return res.status(200).json({
          usda: null,
          guidelines: selectClinicalGuidelines(validation.payload.conditions, validation.payload.allergies)
        });
      }
    }

    const apiKey = typeof getApiKey === 'function' ? getApiKey() : '';
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return res.status(503).json({ error: 'Server Gemini secret is not configured.' });
    }

    try {
      const { payload } = validation;
      let promptParts;

      if (payload.action === 'prompt') {
        promptParts = payload.promptParts;
      } else {
        // action === 'intake'
        if (payload.storagePath) {
          const fileData = await readOwnedStorageFile(bucket, payload.storagePath, verifiedUid, payload.mimeType);
          if (fileData.mimeType === 'text/plain') {
            promptParts = [
              `${payload.prompt}\n\nDocument Filename: ${payload.fileName}\n\nDocument Text:\n${fileData.buffer.toString('utf8')}`
            ];
          } else {
            promptParts = [
              `${payload.prompt}\n\nDocument Filename: ${payload.fileName}`,
              {
                inlineData: {
                  data: fileData.buffer.toString('base64'),
                  mimeType: fileData.mimeType
                }
              }
            ];
          }
        } else if (payload.textContent) {
          promptParts = [
            `${payload.prompt}\n\nDocument Filename: ${payload.fileName}\n\nDocument Text:\n${payload.textContent}`
          ];
        } else {
          promptParts = [
            `${payload.prompt}\n\nDocument Filename: ${payload.fileName}`,
            { inlineData: payload.inlineData }
          ];
        }
      }

      const runModel = createModelRunner(apiKey);
      const text = await runModel({
        model: payload.model,
        promptParts,
        jsonMode: payload.jsonMode
      });

      if (db) {
        db.collection('usage_logs')
          .add({
            userId: verifiedUid,
            action: payload.action,
            model: payload.model,
            createdAt: new Date().toISOString()
          })
          .catch(() => {});
      }

      return res.status(200).json({
        text,
        model: payload.model
      });
    } catch (err) {
      const status = err?.status || 502;
      // Log only safe error code/status; never log medical content, prompts, or secrets
      console.error('[virexaGeminiProxy] Execution error:', err?.code || status);
      return res.status(status).json({
        error:
          status === 429 || status === 503 || status === 504
            ? err.message
            : status >= 500
            ? 'AI service request failed. Please try again shortly.'
            : err.message
      });
    }
  };
}

module.exports = {
  createGeminiHandler,
  parseAllowedOrigins,
  DEFAULT_MODEL,
  DEFAULT_THINKING_LEVEL,
  toGenAIParts
};
