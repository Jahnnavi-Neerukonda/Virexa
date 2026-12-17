const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { createRateLimiter } = require('./rateLimiter');
const { createGeminiHandler } = require('./geminiHandler');

if (!admin.apps.length) {
  admin.initializeApp();
}

const geminiApiKey = defineSecret('GEMINI_API_KEY');
const db = admin.firestore();
const auth = admin.auth();
const bucket = admin.storage().bucket();

const rateLimiter = createRateLimiter({ db });

const handler = createGeminiHandler({
  auth,
  db,
  bucket,
  getApiKey: () => geminiApiKey.value() || process.env.GEMINI_API_KEY || ''
  ,
  rateLimiter
});

exports.virexaGeminiProxy = onRequest(
  {
    region: 'us-central1',
    secrets: [geminiApiKey],
    maxInstances: 10,
    timeoutSeconds: 60,
    memory: '512MiB'
  },
  handler
);
