import { SignJWT, importPKCS8 } from 'jose';

const FIRESTORE_API_BASE = 'https://firestore.googleapis.com/v1';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FIRESTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';

let cachedAccessToken = null;
let cachedTokenExpiresAtMs = 0;

export function encodeFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const obj = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      obj[k] = decodeFirestoreValue(v);
    }
    return obj;
  }
  return null;
}

export function decodeFirestoreDoc(docJson) {
  if (!docJson?.name) return null;
  const id = docJson.name.split('/').pop();
  const data = {};
  for (const [k, v] of Object.entries(docJson.fields || {})) {
    data[k] = decodeFirestoreValue(v);
  }
  return {
    id,
    name: docJson.name,
    updateTime: docJson.updateTime || null,
    ...data
  };
}

export function encodeFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    fields[k] = encodeFirestoreValue(v);
  }
  return fields;
}

/**
 * Mints a short-lived Google OAuth2 access token from Firebase Service Account credentials
 * using WebCrypto/jose without requiring Node-only firebase-admin packages.
 */
export async function getServiceAccountAccessToken(
  env = {},
  { fetchImpl = fetch, now = () => Date.now() } = {}
) {
  const clientEmail = (env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyPem = (env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  if (!clientEmail || !privateKeyPem) {
    return null;
  }

  const nowMs = now();
  if (cachedAccessToken && nowMs < cachedTokenExpiresAtMs - 60_000) {
    return cachedAccessToken;
  }

  const privateKey = await importPKCS8(privateKeyPem, 'RS256');
  const nowSec = Math.floor(nowMs / 1000);
  const assertion = await new SignJWT({ scope: FIRESTORE_SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(clientEmail)
    .setSubject(clientEmail)
    .setAudience(OAUTH_TOKEN_URL)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3600)
    .sign(privateKey);

  const resp = await fetchImpl(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }).toString()
  });

  const payload = await resp.json().catch(() => null);
  if (!resp.ok || !payload?.access_token) {
    const err = new Error('Unable to obtain Firebase Service Account Firestore access token.');
    err.status = 503;
    throw err;
  }

  cachedAccessToken = payload.access_token;
  cachedTokenExpiresAtMs = nowMs + Number(payload.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

export function clearServiceAccountTokenCache() {
  cachedAccessToken = null;
  cachedTokenExpiresAtMs = 0;
}

/**
 * Durable Firestore REST API client for Spark-compatible Worker lifecycle state:
 * - pending_upload tracking & expiry
 * - deleting tombstones & linked-document bounded cleanup
 * - reconciliation queries without relying on expired Redis keys
 */
export function createFirestoreStore({
  projectId = 'virexa-health',
  env = {},
  fetchImpl = fetch,
  now = () => Date.now()
} = {}) {
  const docsBase = `${FIRESTORE_API_BASE}/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const docPathPrefix = `projects/${projectId}/databases/(default)/documents`;

  async function resolveAuthHeader(userIdToken = '') {
    const saToken = await getServiceAccountAccessToken(env, { fetchImpl, now });
    if (saToken) return `Bearer ${saToken}`;
    if (userIdToken) return `Bearer ${userIdToken}`;
    const err = new Error('Firestore durable store credentials are not configured on the server.');
    err.status = 503;
    throw err;
  }

  async function getDocument(collection, docId, { authToken = '' } = {}) {
    const authorization = await resolveAuthHeader(authToken);
    const resp = await fetchImpl(`${docsBase}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`, {
      method: 'GET',
      headers: { Authorization: authorization }
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      const err = new Error(`Firestore read failed (HTTP ${resp.status}).`);
      err.status = resp.status === 403 ? 403 : 502;
      throw err;
    }
    return decodeFirestoreDoc(await resp.json());
  }

  async function patchDocument(
    collection,
    docId,
    data,
    { updateMaskFields = null, precondition = null, authToken = '' } = {}
  ) {
    const authorization = await resolveAuthHeader(authToken);
    const params = new URLSearchParams();
    for (const field of updateMaskFields || Object.keys(data)) {
      params.append('updateMask.fieldPaths', field);
    }
    if (precondition?.exists !== undefined) {
      params.set('currentDocument.exists', String(Boolean(precondition.exists)));
    }
    if (precondition?.updateTime) {
      params.set('currentDocument.updateTime', precondition.updateTime);
    }

    const url = `${docsBase}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}?${params.toString()}`;
    const resp = await fetchImpl(url, {
      method: 'PATCH',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(data) })
    });

    if (!resp.ok) {
      const err = new Error(`Firestore write failed (HTTP ${resp.status}).`);
      err.status = resp.status === 403 ? 403 : resp.status === 409 || resp.status === 412 ? 409 : 502;
      throw err;
    }
    return decodeFirestoreDoc(await resp.json());
  }

  async function deleteDocument(collection, docId, { precondition = null, authToken = '' } = {}) {
    const authorization = await resolveAuthHeader(authToken);
    const params = new URLSearchParams();
    if (precondition?.updateTime) {
      params.set('currentDocument.updateTime', precondition.updateTime);
    } else if (precondition?.exists !== undefined) {
      params.set('currentDocument.exists', String(Boolean(precondition.exists)));
    }
    const qs = params.toString();
    const url = `${docsBase}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}${qs ? `?${qs}` : ''}`;

    const resp = await fetchImpl(url, {
      method: 'DELETE',
      headers: { Authorization: authorization }
    });
    if (resp.status === 404) return { deleted: true, alreadyMissing: true };
    if (!resp.ok) {
      const err = new Error(`Firestore delete failed (HTTP ${resp.status}).`);
      err.status = resp.status === 403 ? 403 : resp.status === 409 || resp.status === 412 ? 409 : 502;
      throw err;
    }
    return { deleted: true, alreadyMissing: false };
  }

  async function runFieldEqualsQuery(collection, filters, { limit = 50, authToken = '' } = {}) {
    const authorization = await resolveAuthHeader(authToken);
    const where =
      filters.length === 1
        ? {
            fieldFilter: {
              field: { fieldPath: filters[0].field },
              op: 'EQUAL',
              value: encodeFirestoreValue(filters[0].value)
            }
          }
        : {
            compositeFilter: {
              op: 'AND',
              filters: filters.map(f => ({
                fieldFilter: {
                  field: { fieldPath: f.field },
                  op: 'EQUAL',
                  value: encodeFirestoreValue(f.value)
                }
              }))
            }
          };

    const resp = await fetchImpl(`${docsBase}:runQuery`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collection }],
          where,
          limit
        }
      })
    });

    if (!resp.ok) {
      const err = new Error(`Firestore query failed (HTTP ${resp.status}).`);
      err.status = resp.status === 403 ? 403 : 502;
      throw err;
    }

    const rows = await resp.json().catch(() => []);
    const docs = [];
    for (const row of rows || []) {
      if (row?.document) {
        const decoded = decodeFirestoreDoc(row.document);
        if (decoded) docs.push(decoded);
      }
    }
    return docs;
  }

  async function commitDeletes(docNames, { authToken = '' } = {}) {
    if (!Array.isArray(docNames) || docNames.length === 0) return { committed: 0 };
    const authorization = await resolveAuthHeader(authToken);
    const bounded = docNames.slice(0, 400); // Strictly below Firestore 500-write batch limit
    const writes = bounded.map(name => ({
      delete: name.startsWith('projects/') ? name : `${docPathPrefix}/${name}`
    }));

    const resp = await fetchImpl(`${docsBase}:commit`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ writes })
    });

    if (!resp.ok) {
      const err = new Error(`Firestore batch delete failed (HTTP ${resp.status}).`);
      err.status = resp.status === 403 ? 403 : 502;
      throw err;
    }
    return { committed: bounded.length };
  }

  async function createPendingUploadRecord(
    { recordId, uid, storagePath, fileName, mimeType, ttlMs = 30 * 60 * 1000 },
    { authToken = '' } = {}
  ) {
    const currentMs = now();
    const createdAt = new Date(currentMs).toISOString();
    const uploadExpiresAt = new Date(currentMs + ttlMs).toISOString();

    return await patchDocument(
      'medical_records',
      recordId,
      {
        userId: uid,
        status: 'pending_upload',
        storageProvider: 'b2',
        storagePath,
        fileName,
        fileType: mimeType,
        uploadExpiresAt,
        createdAt,
        updatedAt: createdAt
      },
      { authToken }
    );
  }

  async function markUploadStreamed(
    { recordId, uid, storagePath, fileName, fileType, fileSize },
    { authToken = '' } = {}
  ) {
    const existing = await getDocument('medical_records', recordId, { authToken });
    if (existing && existing.userId !== uid) {
      const err = new Error('Forbidden: medical record does not belong to authenticated user.');
      err.status = 403;
      throw err;
    }
    if (existing && existing.status === 'deleting') {
      const err = new Error('Conflict: medical record is marked for deletion.');
      err.status = 409;
      throw err;
    }

    const updatedAt = new Date(now()).toISOString();
    return await patchDocument(
      'medical_records',
      recordId,
      {
        userId: uid,
        status: 'pending_review',
        storageProvider: 'b2',
        storagePath,
        fileName,
        fileType,
        fileSize,
        updatedAt
      },
      {
        precondition: existing?.updateTime ? { updateTime: existing.updateTime } : undefined,
        authToken
      }
    );
  }

  async function markRecordDeleting({ recordId, uid }, { authToken = '' } = {}) {
    const existing = await getDocument('medical_records', recordId, { authToken });
    if (!existing) {
      return { notFound: true, record: null };
    }
    if (existing.userId !== uid) {
      const err = new Error('Forbidden: medical record belongs to another user.');
      err.status = 403;
      throw err;
    }

    if (existing.status === 'deleting') {
      return { notFound: false, record: existing };
    }

    const nowIso = new Date(now()).toISOString();
    const updated = await patchDocument(
      'medical_records',
      recordId,
      {
        status: 'deleting',
        deleteRequestedAt: nowIso,
        storageDeleted: false,
        linkedCleanupDone: false,
        deleteAttempts: 0,
        updatedAt: nowIso
      },
      {
        precondition: existing.updateTime ? { updateTime: existing.updateTime } : undefined,
        authToken
      }
    );
    return { notFound: false, record: updated };
  }

  async function cleanupLinkedFirestoreDocuments(
    { recordId, uid, batchLimit = 100 },
    { authToken = '' } = {}
  ) {
    const safeLimit = Math.min(Math.max(1, batchLimit), 200);
    const [timelineDocs, treatmentDocs] = await Promise.all([
      runFieldEqualsQuery(
        'timeline',
        [
          { field: 'userId', value: uid },
          { field: 'attachedRecordId', value: recordId }
        ],
        { limit: safeLimit, authToken }
      ),
      runFieldEqualsQuery(
        'activeTreatment',
        [
          { field: 'userId', value: uid },
          { field: 'sourceRecordId', value: recordId }
        ],
        { limit: safeLimit, authToken }
      )
    ]);

    const targets = [...timelineDocs, ...treatmentDocs].map(d => d.name);
    if (targets.length > 0) {
      await commitDeletes(targets, { authToken });
    }

    const hasMore = timelineDocs.length >= safeLimit || treatmentDocs.length >= safeLimit;
    return {
      deletedCount: targets.length,
      hasMore
    };
  }

  async function queryRecordsForReconciliation({ authToken = '' } = {}) {
    const [pendingUploads, deletingRecords] = await Promise.all([
      runFieldEqualsQuery('medical_records', [{ field: 'status', value: 'pending_upload' }], {
        limit: 100,
        authToken
      }),
      runFieldEqualsQuery('medical_records', [{ field: 'status', value: 'deleting' }], {
        limit: 100,
        authToken
      })
    ]);

    return { pendingUploads, deletingRecords };
  }

  return {
    getDocument,
    patchDocument,
    deleteDocument,
    runFieldEqualsQuery,
    commitDeletes,
    createPendingUploadRecord,
    markUploadStreamed,
    markRecordDeleting,
    cleanupLinkedFirestoreDocuments,
    queryRecordsForReconciliation
  };
}
