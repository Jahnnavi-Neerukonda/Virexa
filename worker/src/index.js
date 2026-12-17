import { verifyFirebaseIdToken } from './auth.js';
import { createRateLimiterFromEnv } from './rateLimiter.js';
import {
  defaultModelRunnerFactory,
  extractDocumentWithFilesApi,
  DEFAULT_THINKING_LEVEL
} from './gemini.js';
import { fetchUsdaFoodData, selectClinicalGuidelines } from './nutritionEvidence.js';
import {
  buildB2EndpointConfig,
  uploadOwnedDocumentToB2,
  getOwnedDocumentFromB2,
  deleteOwnedDocumentFromB2
} from './b2Storage.js';
import { createFirestoreStore } from './firestoreStore.js';
import { runDurableReconciliation } from './reconcile.js';
import {
  MAX_BODY_BYTES,
  MAX_STORAGE_FILE_BYTES,
  REQUIRED_MODEL,
  formatSafeContentDisposition,
  isOwnedStoragePath,
  sanitizeRecordId,
  sanitizeStorageFileName,
  validateGeminiRequestBody,
  validateUploadMetadata
} from './validation.js';

export function parseAllowedOrigins(rawOrigins) {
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

function buildCorsHeaders(request, allowedOrigins) {
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    Vary: 'Origin'
  });

  if (origin && allowedOrigins.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Record-Id, X-File-Name'
    );
    headers.set('Access-Control-Max-Age', '3600');
    return { allowed: true, headers };
  }

  return { allowed: !origin, headers };
}

function jsonResponse(body, status, corsHeaders, extraHeaders = {}) {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json');
  for (const [k, v] of Object.entries(extraHeaders)) {
    headers.set(k, v);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function resolveRouteRateLimitType(method, pathname) {
  if (method === 'GET' && pathname === '/api/documents/file') return 'read';
  if (method === 'DELETE' && pathname === '/api/documents') return 'delete';
  if (pathname === '/api/documents/init-upload' || pathname === '/api/documents/upload') return 'upload';
  if (pathname === '/api/documents/reconcile') return 'reconcile';
  return 'ai';
}

function extractRecordIdFromStoragePath(storagePath) {
  const parts = String(storagePath || '').split('/');
  // users/{uid}/medical-records/{recordId}/{filename}
  if (parts.length === 5 && parts[0] === 'users' && parts[2] === 'medical-records') {
    return sanitizeRecordId(parts[3]);
  }
  return null;
}

export function createWorkerHandler({
  verifyToken = verifyFirebaseIdToken,
  rateLimiter = null,
  rateLimiterFactory = createRateLimiterFromEnv,
  createModelRunner = defaultModelRunnerFactory,
  extractWithFilesApi = extractDocumentWithFilesApi,
  firestoreStoreFactory = null,
  b2ConfigResolver = buildB2EndpointConfig,
  fetchUsdaLookup = fetchUsdaFoodData,
  fetchImpl = fetch,
  jwks = undefined,
  now = () => Date.now()
} = {}) {
  function resolveFirestoreStore(env) {
    if (firestoreStoreFactory) return firestoreStoreFactory(env);
    return createFirestoreStore({
      projectId: env.FIREBASE_PROJECT_ID || 'virexa-health',
      env,
      fetchImpl,
      now
    });
  }

  async function handleRequest(request, env = {}) {
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
    const { allowed: originAllowed, headers: corsHeaders } = buildCorsHeaders(request, allowedOrigins);
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();

    if (method === 'OPTIONS') {
      return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
    }

    if (!originAllowed) {
      return jsonResponse({ error: 'Origin not allowed by CORS policy.' }, 403, corsHeaders);
    }

    if (method === 'GET' && pathname === '/health') {
      const redisConfigured = Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
      const localDevLimiter = env.ENVIRONMENT === 'development' && env.ALLOW_LOCAL_RATE_LIMITER === 'true';
      return jsonResponse(
        {
          ok: true,
          runtime: 'cloudflare-worker',
          model: REQUIRED_MODEL,
          thinkingLevel: DEFAULT_THINKING_LEVEL,
          storage: 'backblaze-b2-private',
          rateLimiterMode: redisConfigured ? 'upstash_redis' : localDevLimiter ? 'local_dev_only' : 'fail_closed_unconfigured'
        },
        200,
        corsHeaders
      );
    }

    // 1. Authenticate every operational route via cryptographic Firebase RS256 ID token
    const projectId = env.FIREBASE_PROJECT_ID || 'virexa-health';
    let verifiedUser;
    try {
      verifiedUser = await verifyToken(request.headers.get('Authorization') || '', {
        projectId,
        ...(jwks ? { jwks } : {}),
        now
      });
    } catch (authErr) {
      console.warn('[virexaWorker] Auth rejected:', authErr?.code || 'AUTH_INVALID');
      return jsonResponse({ error: authErr?.message || 'Unauthorized.' }, authErr?.status || 401, corsHeaders);
    }
    const verifiedUid = verifiedUser.uid;
    const userIdToken = verifiedUser.idToken || '';

    // 2. Enforce distributed rate limiter on ALL operational routes (GET, PUT, POST, DELETE)
    const activeLimiter = rateLimiter || rateLimiterFactory(env, { fetchImpl, now });
    const routeType = resolveRouteRateLimitType(method, pathname);
    const limitRes = await activeLimiter.checkAndConsume(verifiedUid, routeType);
    if (!limitRes.allowed) {
      const extra = limitRes.retryAfterSeconds ? { 'Retry-After': String(limitRes.retryAfterSeconds) } : {};
      return jsonResponse({ error: limitRes.reason }, limitRes.status || 429, corsHeaders, extra);
    }

    const b2Config = b2ConfigResolver(env);
    const firestoreStore = resolveFirestoreStore(env);

    // 3. Stream owned medical document download/preview (GET /api/documents/file?path=...)
    if (method === 'GET' && pathname === '/api/documents/file') {
      try {
        const storagePath = url.searchParams.get('path') || '';
        const { bodyStream, contentLength, mimeType, fileName } = await getOwnedDocumentFromB2(
          b2Config,
          storagePath,
          verifiedUid,
          '',
          { fetchImpl }
        );
        const downloadMode = url.searchParams.get('download') === '1' ? 'attachment' : 'inline';
        const headers = new Headers(corsHeaders);
        headers.set('Content-Type', mimeType);
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('Cache-Control', 'private, no-store');
        headers.set('Content-Disposition', formatSafeContentDisposition(downloadMode, fileName));
        if (contentLength) {
          headers.set('Content-Length', String(contentLength));
        }
        return new Response(bodyStream, { status: 200, headers });
      } catch (docErr) {
        return jsonResponse(
          { error: docErr?.message || 'Unable to retrieve document.' },
          docErr?.status || 500,
          corsHeaders
        );
      }
    }

    // 4. Durable cross-service deletion (DELETE /api/documents?recordId=...&path=...)
    if (method === 'DELETE' && pathname === '/api/documents') {
      try {
        const storagePath = url.searchParams.get('path') || '';
        const paramRecordId = url.searchParams.get('recordId') || '';
        const recordId = sanitizeRecordId(paramRecordId) || extractRecordIdFromStoragePath(storagePath);

        if (storagePath && !isOwnedStoragePath(storagePath, verifiedUid)) {
          return jsonResponse({ error: 'Forbidden: document path does not belong to authenticated user.' }, 403, corsHeaders);
        }

        if (!recordId) {
          return jsonResponse({ error: 'Valid recordId or owned storagePath is required.' }, 400, corsHeaders);
        }

        // Write durable tombstone BEFORE removing linked docs or external storage object
        const markRes = await firestoreStore.markRecordDeleting(
          { recordId, uid: verifiedUid },
          { authToken: userIdToken }
        );

        // If record already purged from Firestore, still ensure B2 object is idempotently gone
        if (markRes.notFound) {
          if (storagePath) {
            await deleteOwnedDocumentFromB2(b2Config, storagePath, verifiedUid, { fetchImpl });
          }
          return jsonResponse({ success: true, recordId, alreadyDeleted: true }, 200, corsHeaders);
        }

        // Run an immediate bounded reconciliation pass for this user's deleting record
        const reconcileReport = await runDurableReconciliation({
          firestoreStore,
          b2Config,
          scopedUid: verifiedUid,
          authToken: userIdToken,
          fetchImpl,
          now
        });

        const completed = reconcileReport.tombstonesCompleted > 0 && reconcileReport.deferredRetries === 0;
        return jsonResponse(
          {
            success: true,
            recordId,
            status: completed ? 'deleted' : 'deleting_queued_for_retry',
            reconcileReport
          },
          completed ? 200 : 202,
          corsHeaders
        );
      } catch (delErr) {
        return jsonResponse(
          { error: delErr?.message || 'Unable to delete document.' },
          delErr?.status || 500,
          corsHeaders
        );
      }
    }

    // 5. Streaming raw medical document upload (PUT /api/documents/upload)
    if (method === 'PUT' && pathname === '/api/documents/upload') {
      const contentLenHeader = request.headers.get('Content-Length');
      const contentLength = contentLenHeader ? Number(contentLenHeader) : null;
      if (contentLength !== null && contentLength > MAX_STORAGE_FILE_BYTES) {
        return jsonResponse({ error: 'Upload payload exceeds maximum 15 MiB limit.' }, 413, corsHeaders);
      }

      const rawRecordId = url.searchParams.get('recordId') || request.headers.get('X-Record-Id') || '';
      const recordId = sanitizeRecordId(rawRecordId);
      if (!recordId) {
        return jsonResponse({ error: 'Valid recordId is required (run init-upload first).' }, 400, corsHeaders);
      }

      const rawFileName = url.searchParams.get('fileName') || request.headers.get('X-File-Name') || 'document';
      const fileName = sanitizeStorageFileName(rawFileName);
      const mimeType = (request.headers.get('Content-Type') || '').split(';')[0].trim();

      let uploadedMeta = null;
      try {
        // Verify durable pending_upload state exists and belongs to verifiedUid
        const existingDoc = await firestoreStore.getDocument('medical_records', recordId, {
          authToken: userIdToken
        });
        if (!existingDoc) {
          return jsonResponse({ error: 'Pending upload session not found. Call init-upload first.' }, 404, corsHeaders);
        }
        if (existingDoc.userId !== verifiedUid) {
          return jsonResponse({ error: 'Forbidden: record does not belong to authenticated user.' }, 403, corsHeaders);
        }
        if (existingDoc.status === 'deleting') {
          return jsonResponse({ error: 'Conflict: record is being deleted.' }, 409, corsHeaders);
        }

        uploadedMeta = await uploadOwnedDocumentToB2(b2Config, {
          uid: verifiedUid,
          recordId,
          fileName,
          mimeType,
          bodyStream: request.body,
          contentLength,
          fetchImpl
        });

        await firestoreStore.markUploadStreamed(
          {
            recordId,
            uid: verifiedUid,
            storagePath: uploadedMeta.storagePath,
            fileName: uploadedMeta.fileName,
            fileType: uploadedMeta.fileType,
            fileSize: uploadedMeta.fileSize
          },
          { authToken: userIdToken }
        );

        return jsonResponse(uploadedMeta, 200, corsHeaders);
      } catch (uploadErr) {
        if (uploadedMeta?.storagePath) {
          try {
            await deleteOwnedDocumentFromB2(b2Config, uploadedMeta.storagePath, verifiedUid, { fetchImpl });
          } catch {
            // Left to durable pending_upload reconciliation sweep
          }
        }
        return jsonResponse(
          { error: uploadErr?.message || 'Document upload failed.' },
          uploadErr?.status || 500,
          corsHeaders
        );
      }
    }

    if (method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, corsHeaders);
    }

    // 6. Initialize server-managed pending upload in Firestore BEFORE streaming bytes (POST /api/documents/init-upload)
    if (pathname === '/api/documents/init-upload') {
      try {
        const body = await request.json();
        if (body?.userId !== undefined && body.userId !== verifiedUid) {
          return jsonResponse({ error: 'Forbidden: userId mismatch.' }, 403, corsHeaders);
        }

        const recordId =
          sanitizeRecordId(body?.recordId) ||
          `rec_${now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
        const safeFileName = sanitizeStorageFileName(body?.fileName || 'medical-document');
        const mimeType = String(body?.mimeType || '').trim();
        const expectedSize = body?.expectedSize !== undefined ? Number(body.expectedSize) : null;

        const metaCheck = validateUploadMetadata({
          fileName: safeFileName,
          mimeType,
          expectedLength: expectedSize
        });
        if (!metaCheck.valid) {
          return jsonResponse({ error: metaCheck.error }, metaCheck.status || 400, corsHeaders);
        }

        const storagePath = `users/${verifiedUid}/medical-records/${recordId}/${safeFileName}`;
        const created = await firestoreStore.createPendingUploadRecord(
          {
            recordId,
            uid: verifiedUid,
            storagePath,
            fileName: safeFileName,
            mimeType
          },
          { authToken: userIdToken }
        );

        return jsonResponse(
          {
            recordId: created.id,
            storagePath,
            fileName: safeFileName,
            uploadExpiresAt: created.uploadExpiresAt,
            status: 'pending_upload'
          },
          200,
          corsHeaders
        );
      } catch (initErr) {
        return jsonResponse(
          { error: initErr?.message || 'Failed to initialize upload session.' },
          initErr?.status || 500,
          corsHeaders
        );
      }
    }

    // 7. Reconcile user's durable pending uploads / deletes (POST /api/documents/reconcile)
    if (pathname === '/api/documents/reconcile') {
      try {
        const report = await runDurableReconciliation({
          firestoreStore,
          b2Config,
          scopedUid: verifiedUid,
          authToken: userIdToken,
          fetchImpl,
          now
        });
        return jsonResponse({ ok: true, report }, 200, corsHeaders);
      } catch (recErr) {
        return jsonResponse(
          { error: recErr?.message || 'Reconciliation failed.' },
          recErr?.status || 500,
          corsHeaders
        );
      }
    }

    // 8. Gemini 4 Hydrogen Proxy & Nutrition Lookup (POST /api/gemini or POST /)
    if (pathname !== '/api/gemini' && pathname !== '/') {
      return jsonResponse({ error: 'Endpoint not found.' }, 404, corsHeaders);
    }

    const rawLength = Number(request.headers.get('Content-Length') || 0);
    if (rawLength > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'Request payload exceeds maximum 14 MB limit.' }, 413, corsHeaders);
    }

    let rawText;
    try {
      rawText = await request.text();
    } catch {
      return jsonResponse({ error: 'Unable to read request body.' }, 400, corsHeaders);
    }

    if (new Blob([rawText]).size > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'Request payload exceeds maximum 14 MB limit.' }, 413, corsHeaders);
    }

    let body;
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
    }

    const serverModel = env.GEMINI_MODEL || REQUIRED_MODEL;
    const validation = validateGeminiRequestBody(body, verifiedUid, serverModel);
    if (!validation.valid) {
      return jsonResponse({ error: validation.error }, validation.status || 400, corsHeaders);
    }

    if (validation.payload.action === 'nutritionLookup') {
      try {
        const { foodQuery, conditions, allergies } = validation.payload;
        const [usda, guidelines] = await Promise.all([
          foodQuery ? fetchUsdaLookup(foodQuery, { apiKey: env.USDA_API_KEY }) : Promise.resolve(null),
          Promise.resolve(selectClinicalGuidelines(conditions, allergies))
        ]);
        return jsonResponse({ usda, guidelines }, 200, corsHeaders);
      } catch {
        return jsonResponse(
          {
            usda: null,
            guidelines: selectClinicalGuidelines(validation.payload.conditions, validation.payload.allergies)
          },
          200,
          corsHeaders
        );
      }
    }

    const apiKey = env.GEMINI_API_KEY || '';
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return jsonResponse({ error: 'Server Gemini secret is not configured.' }, 503, corsHeaders);
    }

    try {
      const { payload } = validation;

      // Streamed storagePath intake via Gemini Files API Resumable Upload (zero Base64 buffering!)
      if (payload.action === 'intake' && payload.storagePath) {
        const { bodyStream, contentLength, mimeType } = await getOwnedDocumentFromB2(
          b2Config,
          payload.storagePath,
          verifiedUid,
          payload.mimeType,
          { fetchImpl }
        );

        const extracted = await extractWithFilesApi({
          apiKey,
          fileStream: bodyStream,
          contentLength,
          mimeType,
          fileName: payload.fileName,
          prompt: payload.prompt,
          jsonMode: true,
          fetchImpl,
          modelRunner: createModelRunner(apiKey, { fetchImpl })
        });

        return jsonResponse({ text: extracted.text, model: extracted.model }, 200, corsHeaders);
      }

      let promptParts;
      if (payload.action === 'prompt') {
        promptParts = payload.promptParts;
      } else if (payload.textContent) {
        promptParts = [`${payload.prompt}\n\nDocument Filename: ${payload.fileName}\n\nDocument Text:\n${payload.textContent}`];
      } else {
        promptParts = [
          `${payload.prompt}\n\nDocument Filename: ${payload.fileName}`,
          { inlineData: payload.inlineData }
        ];
      }

      const runModel = createModelRunner(apiKey, { fetchImpl });
      const text = await runModel({
        model: payload.model,
        promptParts,
        jsonMode: payload.jsonMode
      });

      return jsonResponse({ text, model: payload.model }, 200, corsHeaders);
    } catch (err) {
      const status = err?.status || 502;
      // Safe telemetry: log only status/code — never medical prompts, filenames, or secrets
      console.error('[virexaWorker] Execution error:', err?.code || status);
      return jsonResponse(
        {
          error:
            status === 429 || status === 503 || status === 504
              ? err.message
              : status >= 500
              ? 'AI service request failed. Please try again shortly.'
              : err.message
        },
        status,
        corsHeaders
      );
    }
  }

  async function handleScheduled(event, env = {}) {
    const b2Config = b2ConfigResolver(env);
    if (!b2Config) return { skipped: true, reason: 'B2 config missing' };
    const firestoreStore = resolveFirestoreStore(env);
    return await runDurableReconciliation({
      firestoreStore,
      b2Config,
      scopedUid: null,
      fetchImpl,
      now
    });
  }

  return {
    fetch: handleRequest,
    scheduled: handleScheduled
  };
}

const defaultApp = createWorkerHandler();

export default {
  fetch: defaultApp.fetch,
  scheduled(event, env, ctx) {
    ctx.waitUntil(defaultApp.scheduled(event, env));
  }
};
