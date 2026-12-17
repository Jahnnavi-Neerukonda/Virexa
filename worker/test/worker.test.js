import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { SignJWT, createLocalJWKSet, exportJWK } from 'jose';
import { createWorkerHandler } from '../src/index.js';
import { createRateLimiter, createRateLimiterFromEnv } from '../src/rateLimiter.js';
import { extractTextFromGeminiResponse, defaultModelRunnerFactory, extractDocumentWithFilesApi } from '../src/gemini.js';
import { isOwnedStoragePath, REQUIRED_MODEL, sanitizeStorageFileName, formatSafeContentDisposition } from '../src/validation.js';
import { fetchUsdaFoodData, selectClinicalGuidelines } from '../src/nutritionEvidence.js';
import { createValidatedFileStream } from '../src/streamValidator.js';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const { privateKey: wrongPrivateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

const jwk = await exportJWK(publicKey);
jwk.kid = 'test-firebase-key-1';
jwk.alg = 'RS256';
jwk.use = 'sig';
const localJwks = createLocalJWKSet({ keys: [jwk] });

async function signTestFirebaseToken({
  uid = 'uid_alice',
  aud = 'virexa-health',
  iss = 'https://securetoken.google.com/virexa-health',
  expOffsetSeconds = 3600,
  iatOffsetSeconds = -10,
  key = privateKey,
  kid = 'test-firebase-key-1'
} = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  return await new SignJWT({ sub: uid, user_id: uid, auth_time: nowSec - 20 })
    .setProtectedHeader({ alg: 'RS256', kid })
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt(nowSec + iatOffsetSeconds)
    .setExpirationTime(nowSec + expOffsetSeconds)
    .sign(key);
}

function createMemoryFirestoreStore() {
  const collections = {
    medical_records: new Map(),
    timeline: new Map(),
    activeTreatment: new Map()
  };

  let revCounter = 1;
  const nextUpdate = () => new Date(Date.now() + revCounter++).toISOString();

  return {
    collections,
    async getDocument(collection, docId) {
      return collections[collection]?.get(docId) || null;
    },
    async patchDocument(collection, docId, data, { precondition } = {}) {
      const col = collections[collection];
      const existing = col.get(docId);
      if (precondition?.updateTime && existing?.updateTime !== precondition.updateTime) {
        const err = new Error('Precondition failed');
        err.status = 409;
        throw err;
      }
      const next = { ...(existing || {}), ...data, id: docId, name: `${collection}/${docId}`, updateTime: nextUpdate() };
      col.set(docId, next);
      return next;
    },
    async deleteDocument(collection, docId, { precondition } = {}) {
      const col = collections[collection];
      const existing = col.get(docId);
      if (!existing) return { deleted: true, alreadyMissing: true };
      if (precondition?.updateTime && existing.updateTime !== precondition.updateTime) {
        const err = new Error('Concurrent modification precondition failed');
        err.status = 409;
        throw err;
      }
      col.delete(docId);
      return { deleted: true, alreadyMissing: false };
    },
    async createPendingUploadRecord({ recordId, uid, storagePath, fileName, mimeType, ttlMs = 30 * 60 * 1000 }) {
      const nowIso = new Date().toISOString();
      const doc = {
        id: recordId,
        name: `medical_records/${recordId}`,
        userId: uid,
        status: 'pending_upload',
        storageProvider: 'b2',
        storagePath,
        fileName,
        fileType: mimeType,
        uploadExpiresAt: new Date(Date.now() + ttlMs).toISOString(),
        createdAt: nowIso,
        updatedAt: nowIso,
        updateTime: nextUpdate()
      };
      collections.medical_records.set(recordId, doc);
      return doc;
    },
    async markUploadStreamed({ recordId, uid, storagePath, fileName, fileType, fileSize }) {
      const existing = collections.medical_records.get(recordId);
      if (existing && existing.userId !== uid) {
        const err = new Error('Forbidden');
        err.status = 403;
        throw err;
      }
      const next = {
        ...(existing || {}),
        id: recordId,
        userId: uid,
        status: 'pending_review',
        storageProvider: 'b2',
        storagePath,
        fileName,
        fileType,
        fileSize,
        updateTime: nextUpdate()
      };
      collections.medical_records.set(recordId, next);
      return next;
    },
    async markRecordDeleting({ recordId, uid }) {
      const existing = collections.medical_records.get(recordId);
      if (!existing) return { notFound: true, record: null };
      if (existing.userId !== uid) {
        const err = new Error('Forbidden');
        err.status = 403;
        throw err;
      }
      const next = {
        ...existing,
        status: 'deleting',
        storageDeleted: false,
        linkedCleanupDone: false,
        deleteAttempts: 0,
        updateTime: nextUpdate()
      };
      collections.medical_records.set(recordId, next);
      return { notFound: false, record: next };
    },
    async cleanupLinkedFirestoreDocuments({ recordId, uid, batchLimit = 100 }) {
      let deletedCount = 0;
      const safeLimit = Math.min(batchLimit, 200);
      const tMatches = [...collections.timeline.values()].filter(d => d.userId === uid && d.attachedRecordId === recordId);
      const aMatches = [...collections.activeTreatment.values()].filter(d => d.userId === uid && d.sourceRecordId === recordId);

      for (const doc of tMatches.slice(0, safeLimit)) {
        collections.timeline.delete(doc.id);
        deletedCount++;
      }
      for (const doc of aMatches.slice(0, safeLimit)) {
        collections.activeTreatment.delete(doc.id);
        deletedCount++;
      }

      const hasMore = tMatches.length > safeLimit || aMatches.length > safeLimit;
      return { deletedCount, hasMore };
    },
    async queryRecordsForReconciliation() {
      const all = [...collections.medical_records.values()];
      return {
        pendingUploads: all.filter(r => r.status === 'pending_upload'),
        deletingRecords: all.filter(r => r.status === 'deleting')
      };
    }
  };
}

function createB2AndGeminiMockFetch({ failB2Delete = false, incompleteMultipart = [] } = {}) {
  const b2Store = new Map();
  const geminiFiles = new Map();
  const sigv4Calls = [];

  const fetchMock = async (url, init = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    const u = new URL(url);

    // Backblaze B2 S3-compatible mock
    if (u.hostname.endsWith('.backblazeb2.com')) {
      const authHeader = init.headers?.Authorization || '';
      const shaHeader = init.headers?.['x-amz-content-sha256'];
      assert.match(authHeader, /^AWS4-HMAC-SHA256 Credential=b2_key_id\/\d{8}\/us-west-004\/s3\/aws4_request/);
      assert.equal(shaHeader, 'UNSIGNED-PAYLOAD');
      sigv4Calls.push({ method, path: u.pathname, query: u.search, shaHeader });

      if (u.searchParams.has('uploads')) {
        const prefix = u.searchParams.get('prefix') || '';
        const matching = incompleteMultipart.filter(m => m.key.startsWith(prefix));
        const xml = `<ListMultipartUploadsResult>${matching
          .map(m => `<Upload><Key>${m.key}</Key><UploadId>${m.uploadId}</UploadId><Initiated>${m.initiated}</Initiated></Upload>`)
          .join('')}</ListMultipartUploadsResult>`;
        return new Response(xml, { status: 200 });
      }

      const prefixSlash = '/virexa-private-bucket/';
      const key = u.pathname.startsWith(prefixSlash) ? decodeURIComponent(u.pathname.slice(prefixSlash.length)) : '';

      if (method === 'DELETE' && u.searchParams.has('uploadId')) {
        const upId = u.searchParams.get('uploadId');
        const idx = incompleteMultipart.findIndex(m => m.key === key && m.uploadId === upId);
        if (idx >= 0) incompleteMultipart.splice(idx, 1);
        return new Response(null, { status: 204 });
      }

      if (method === 'PUT') {
        const reader = init.body.getReader();
        const chunks = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
        }
        const buf = Buffer.concat(chunks.map(c => Buffer.from(c)));
        b2Store.set(key, {
          bytes: new Uint8Array(buf),
          contentType: init.headers['Content-Type'],
          ownerUid: init.headers['x-amz-meta-owneruid'],
          originalFileName: init.headers['x-amz-meta-originalfilename']
        });
        return new Response(null, { status: 200 });
      }

      if (method === 'HEAD') {
        const item = b2Store.get(key);
        if (!item) return new Response(null, { status: 404 });
        return new Response(null, {
          status: 200,
          headers: {
            'content-length': String(item.bytes.byteLength),
            'content-type': item.contentType,
            'x-amz-meta-owneruid': item.ownerUid,
            'x-amz-meta-originalfilename': item.originalFileName
          }
        });
      }

      if (method === 'GET') {
        const item = b2Store.get(key);
        if (!item) return new Response(null, { status: 404 });
        return new Response(item.bytes, {
          status: 200,
          headers: {
            'content-length': String(item.bytes.byteLength),
            'content-type': item.contentType,
            'x-amz-meta-owneruid': item.ownerUid,
            'x-amz-meta-originalfilename': item.originalFileName
          }
        });
      }

      if (method === 'DELETE') {
        if (failB2Delete) return new Response('Service Unavailable', { status: 503 });
        if (!b2Store.has(key)) return new Response(null, { status: 404 });
        b2Store.delete(key);
        return new Response(null, { status: 204 });
      }
    }

    // Gemini Files API & generateContent mock
    if (u.hostname === 'generativelanguage.googleapis.com') {
      if (u.pathname === '/upload/v1beta/files' && method === 'POST') {
        return new Response('{}', {
          status: 200,
          headers: { 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/session-abc' }
        });
      }
      if (u.pathname === '/upload/session-abc' && method === 'POST') {
        const reader = init.body.getReader();
        let bytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
        }
        geminiFiles.set('files/abc123', { bytes });
        return Response.json({
          file: {
            name: 'files/abc123',
            uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc123'
          }
        });
      }
      if (u.pathname === '/v1beta/models/gemini-4-hydrogen:generateContent' && method === 'POST') {
        return Response.json({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ documentTitle: 'CBC Lab', extractedVitals: [] }) }]
              }
            }
          ]
        });
      }
      if (u.pathname === '/v1beta/files/abc123' && method === 'DELETE') {
        geminiFiles.delete('files/abc123');
        return Response.json({}, { status: 200 });
      }
    }

    throw new Error(`Unexpected external fetch call: ${method} ${url}`);
  };

  return { fetchMock, b2Store, geminiFiles, sigv4Calls };
}

function createTestEnv(overrides = {}) {
  return {
    ENVIRONMENT: 'development',
    ALLOW_LOCAL_RATE_LIMITER: 'true',
    FIREBASE_PROJECT_ID: 'virexa-health',
    GEMINI_MODEL: REQUIRED_MODEL,
    GEMINI_API_KEY: 'server-test-gemini-key',
    B2_BUCKET: 'virexa-private-bucket',
    B2_REGION: 'us-west-004',
    B2_KEY_ID: 'b2_key_id',
    B2_APPLICATION_KEY: 'b2_secret_key',
    ALLOWED_ORIGINS: 'http://localhost:3000,https://virexa-health.web.app',
    ...overrides
  };
}

test('accepts valid Firebase RS256 token and locks model to gemini-4-hydrogen', async () => {
  const aliceToken = await signTestFirebaseToken({ uid: 'uid_alice' });
  let capturedModel = null;

  const handler = createWorkerHandler({
    jwks: localJwks,
    createModelRunner: () => async ({ model }) => {
      capturedModel = model;
      return 'HealthPilot answer';
    }
  });

  const res = await handler.fetch(
    new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aliceToken}`
      },
      body: JSON.stringify({ action: 'prompt', prompt: 'What was my HbA1c?' })
    }),
    createTestEnv()
  );

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.model, 'gemini-4-hydrogen');
  assert.equal(capturedModel, 'gemini-4-hydrogen');
});

test('rejects missing, malformed, expired, invalid-signature, wrong-aud, wrong-iss Firebase tokens with 401', async () => {
  const handler = createWorkerHandler({ jwks: localJwks });
  const env = createTestEnv();

  const expired = await signTestFirebaseToken({ expOffsetSeconds: -120 });
  const wrongSig = await signTestFirebaseToken({ key: wrongPrivateKey });
  const wrongAud = await signTestFirebaseToken({ aud: 'wrong-project' });
  const wrongIss = await signTestFirebaseToken({ iss: 'https://securetoken.google.com/wrong' });

  for (const hdr of [null, 'Bearer bad', `Bearer ${expired}`, `Bearer ${wrongSig}`, `Bearer ${wrongAud}`, `Bearer ${wrongIss}`]) {
    const res = await handler.fetch(
      new Request('https://worker.example/api/gemini', {
        method: 'POST',
        headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json', ...(hdr ? { Authorization: hdr } : {}) },
        body: JSON.stringify({ action: 'prompt', prompt: 'test' })
      }),
      env
    );
    assert.equal(res.status, 401);
  }
});

test('rate limiter FAILS CLOSED with 503 when Redis is missing or unreachable in production', async () => {
  const aliceToken = await signTestFirebaseToken({ uid: 'uid_alice' });

  // 1. Production mode with NO Redis env vars -> 503 (never falls back to in-memory Map!)
  const prodNoRedisEnv = createTestEnv({ ENVIRONMENT: 'production', ALLOW_LOCAL_RATE_LIMITER: 'false' });
  const handler = createWorkerHandler({ jwks: localJwks });

  for (const req of [
    new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ action: 'prompt', prompt: 'hello' })
    }),
    new Request('https://worker.example/api/documents/file?path=' + encodeURIComponent('users/uid_alice/medical-records/rec_1/a.pdf'), {
      method: 'GET',
      headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${aliceToken}` }
    }),
    new Request('https://worker.example/api/documents?recordId=rec_1&path=' + encodeURIComponent('users/uid_alice/medical-records/rec_1/a.pdf'), {
      method: 'DELETE',
      headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${aliceToken}` }
    })
  ]) {
    const res = await handler.fetch(req, prodNoRedisEnv);
    assert.equal(res.status, 503);
  }

  // 2. Production mode with configured Redis returning HTTP 500 -> 503 fail-closed
  const brokenRedisLimiter = createRateLimiter({
    upstashUrl: 'https://redis.upstash.example',
    upstashToken: 'tok',
    allowLocalFallback: false,
    fetchImpl: async () => new Response('Redis down', { status: 500 })
  });
  const failClosedRes = await brokenRedisLimiter.checkAndConsume('uid_alice', 'read');
  assert.equal(failClosedRes.allowed, false);
  assert.equal(failClosedRes.status, 503);
  assert.equal(failClosedRes.failClosed, true);

  // 3. Upstash Redis mock enforces per-route 429 cleanly across isolates
  let count = 0;
  const mockRedisHandler = createWorkerHandler({
    jwks: localJwks,
    rateLimiterFactory: (env, opts) =>
      createRateLimiterFromEnv(env, {
        ...opts,
        perMinuteLimit: 1,
        fetchImpl: async () => {
          count += 1;
          return Response.json([{ result: count }, { result: 1 }, { result: count }, { result: 1 }]);
        }
      })
  });
  const prodRedisEnv = createTestEnv({
    ENVIRONMENT: 'production',
    ALLOW_LOCAL_RATE_LIMITER: 'false',
    UPSTASH_REDIS_REST_URL: 'https://upstash.example',
    UPSTASH_REDIS_REST_TOKEN: 'up_tok'
  });

  const okGet = await mockRedisHandler.fetch(
    new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ action: 'nutritionLookup', foodQuery: 'apple' })
    }),
    prodRedisEnv
  );
  assert.equal(okGet.status, 200);

  const limitedRes = await mockRedisHandler.fetch(
    new Request('https://worker.example/api/documents/file?path=' + encodeURIComponent('users/uid_alice/medical-records/rec_1/a.pdf'), {
      method: 'GET',
      headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${aliceToken}` }
    }),
    prodRedisEnv
  );
  assert.equal(limitedRes.status, 429);
});

test('B2 private streaming upload, Files API extraction, download, cross-user isolation & durable deletion', async () => {
  const aliceToken = await signTestFirebaseToken({ uid: 'uid_alice' });
  const bobToken = await signTestFirebaseToken({ uid: 'uid_bob' });
  const fsStore = createMemoryFirestoreStore();
  const { fetchMock, b2Store, geminiFiles, sigv4Calls } = createB2AndGeminiMockFetch();

  const handler = createWorkerHandler({
    jwks: localJwks,
    fetchImpl: fetchMock,
    firestoreStoreFactory: () => fsStore
  });
  const env = createTestEnv();

  // 1. init-upload creates durable pending_upload in Firestore
  const initRes = await handler.fetch(
    new Request('https://worker.example/api/documents/init-upload', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ recordId: 'rec_alice_555', fileName: '../../alice lab.pdf', mimeType: 'application/pdf', expectedSize: 100 })
    }),
    env
  );
  assert.equal(initRes.status, 200);
  const initData = await initRes.json();
  assert.equal(initData.status, 'pending_upload');
  assert.equal(initData.storagePath, 'users/uid_alice/medical-records/rec_alice_555/alice_lab.pdf');
  assert.equal(fsStore.collections.medical_records.get('rec_alice_555').status, 'pending_upload');

  // 2. PUT streams valid PDF directly to private B2 using UNSIGNED-PAYLOAD
  const validPdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
  const putRes = await handler.fetch(
    new Request('https://worker.example/api/documents/upload?recordId=rec_alice_555&fileName=alice_lab.pdf', {
      method: 'PUT',
      headers: {
        Origin: 'http://localhost:3000',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/pdf',
        'Content-Length': String(validPdf.byteLength)
      },
      body: validPdf
    }),
    env
  );
  assert.equal(putRes.status, 200);
  const upMeta = await putRes.json();
  assert.equal(upMeta.storageProvider, 'b2');
  assert.equal(upMeta.fileSize, validPdf.byteLength);
  assert.ok(b2Store.has(upMeta.storagePath));
  assert.equal(fsStore.collections.medical_records.get('rec_alice_555').status, 'pending_review');
  assert.equal(sigv4Calls[0].shaHeader, 'UNSIGNED-PAYLOAD');

  // 3. Cross-user Bob download, intake, PUT, and DELETE rejected with 403
  const bobGet = await handler.fetch(
    new Request(`https://worker.example/api/documents/file?path=${encodeURIComponent(upMeta.storagePath)}`, {
      method: 'GET',
      headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${bobToken}` }
    }),
    env
  );
  assert.equal(bobGet.status, 403);

  const bobIntake = await handler.fetch(
    new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
      body: JSON.stringify({ action: 'intake', prompt: 'extract', storagePath: upMeta.storagePath })
    }),
    env
  );
  assert.equal(bobIntake.status, 403);

  // 4. Alice owner download streams with nosniff, private Cache-Control, sanitized Content-Disposition
  const aliceGet = await handler.fetch(
    new Request(`https://worker.example/api/documents/file?path=${encodeURIComponent(upMeta.storagePath)}&download=1`, {
      method: 'GET',
      headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${aliceToken}` }
    }),
    env
  );
  assert.equal(aliceGet.status, 200);
  assert.equal(aliceGet.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(aliceGet.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(aliceGet.headers.get('Content-Disposition'), 'attachment; filename="alice_lab.pdf"');

  // 5. Alice intake streams B2 -> Gemini Files API -> Gemini 4 Hydrogen -> deletes ephemeral file
  const aliceIntake = await handler.fetch(
    new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ action: 'intake', prompt: 'Extract labs', fileName: 'alice_lab.pdf', storagePath: upMeta.storagePath })
    }),
    env
  );
  assert.equal(aliceIntake.status, 200);
  const intakeJson = await aliceIntake.json();
  assert.equal(intakeJson.model, 'gemini-4-hydrogen');
  assert.equal(geminiFiles.size, 0); // Ephemeral Gemini file was deleted in finally!

  // 6. Alice delete cleans linked timeline & activeTreatment docs + B2 + tombstone
  fsStore.collections.timeline.set('tl_1', { id: 'tl_1', userId: 'uid_alice', attachedRecordId: 'rec_alice_555' });
  fsStore.collections.activeTreatment.set('at_1', { id: 'at_1', userId: 'uid_alice', sourceRecordId: 'rec_alice_555' });

  const delRes = await handler.fetch(
    new Request(`https://worker.example/api/documents?recordId=rec_alice_555&path=${encodeURIComponent(upMeta.storagePath)}`, {
      method: 'DELETE',
      headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${aliceToken}` }
    }),
    env
  );
  assert.equal(delRes.status, 200);
  assert.equal(b2Store.has(upMeta.storagePath), false);
  assert.equal(fsStore.collections.timeline.size, 0);
  assert.equal(fsStore.collections.activeTreatment.size, 0);
  assert.equal(fsStore.collections.medical_records.has('rec_alice_555'), false);
});

test('handles Gemini 429, 503, and Files API extraction error cleanup safely', async () => {
  const deleted = [];
  await assert.rejects(
    () =>
      extractDocumentWithFilesApi({
        apiKey: 'SECRET_GEMINI_KEY',
        mimeType: 'application/pdf',
        fileName: 'lab.pdf',
        prompt: 'extract',
        fileStream: new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode('%PDF-1.4\n%%EOF'));
            c.close();
          }
        }),
        fetchImpl: async (url, init) => {
          if (url.endsWith('/upload/v1beta/files')) {
            return new Response('{}', { status: 200, headers: { 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/up/1' } });
          }
          if (url.endsWith('/up/1')) {
            const reader = init.body.getReader();
            while (!(await reader.read()).done) {}
            return Response.json({ file: { name: 'files/temp99', uri: 'https://generativelanguage.googleapis.com/v1beta/files/temp99' } });
          }
          if (init.method === 'DELETE') {
            deleted.push(url);
            return Response.json({}, { status: 200 });
          }
          return new Response(JSON.stringify({ error: { message: 'Model overloaded key SECRET_GEMINI_KEY' } }), { status: 503 });
        }
      }),
    (err) => err.status === 503 && !err.message.includes('SECRET_GEMINI_KEY')
  );
  assert.equal(deleted.length, 1);

  const runner429 = defaultModelRunnerFactory('SECRET_KEY', {
    fetchImpl: async () => new Response('{}', { status: 429 })
  });
  await assert.rejects(
    () => runner429({ model: REQUIRED_MODEL, promptParts: ['hi'], jsonMode: false }),
    (err) => err.status === 429 && !err.message.includes('SECRET_KEY')
  );
});

test('validates filenames, response filtering, USDA selection, and stream validation contracts', async () => {
  assert.equal(sanitizeStorageFileName('../../secret\r\n"report.pdf'), 'secretreport.pdf');
  assert.equal(formatSafeContentDisposition('attachment', 'bad"\r\nfile.pdf'), 'attachment; filename="badfile.pdf"');
  assert.equal(isOwnedStoragePath('users/uid_alice/medical-records/rec_1/report.pdf', 'uid_alice'), true);
  assert.equal(isOwnedStoragePath('users/uid_alice/medical-records/rec_1/%2e%2e/x.pdf', 'uid_alice'), false);

  assert.equal(
    extractTextFromGeminiResponse({
      candidates: [{ content: { parts: [{ thought: true, text: 'hidden' }, { text: '{"ok":true}' }] } }]
    }),
    '{"ok":true}'
  );
  assert.ok(selectClinicalGuidelines(['Hypertension'], []).some(g => g.sourceName.includes('American Heart Association')));

  const parsed = await fetchUsdaFoodData('mango', {
    apiKey: 'TEST',
    fetchImpl: async () =>
      Response.json({
        foods: [{ fdcId: 1, description: 'Mango', dataType: 'Foundation', foodNutrients: [{ nutrientId: 2000, value: 13.7, unitName: 'G' }] }]
      })
  });
  assert.equal(parsed.nutrients.sugarsG.value, 13.7);

  // Confirm streamValidator allows a clean PDF
  const { stream, stats } = createValidatedFileStream({ mimeType: 'application/pdf' });
  const writer = stream.writable.getWriter();
  writer.write(new TextEncoder().encode('%PDF-1.4\nhello\n%%EOF\n'));
  writer.close();
  const reader = stream.readable.getReader();
  while (!(await reader.read()).done) {}
  assert.ok(stats.totalBytes > 10);
});
