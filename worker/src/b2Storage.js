import {
  ALLOWED_MIME_TYPES,
  MAX_STORAGE_FILE_BYTES,
  isOwnedStoragePath,
  sanitizeRecordId,
  sanitizeStorageFileName,
  validateUploadMetadata
} from './validation.js';
import { createValidatedFileStream } from './streamValidator.js';

const encoder = new TextEncoder();

export function encodeRfc3986(str) {
  return encodeURIComponent(String(str)).replace(
    /[!'()*]/g,
    ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase()
  );
}

function toHex(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(text) {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return toHex(hash);
}

async function hmacSha256(keyBytes, message) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message)));
}

export async function deriveSigV4SigningKey(secretAccessKey, dateStamp, region, service = 's3') {
  const kDate = await hmacSha256(encoder.encode('AWS4' + secretAccessKey), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

export function formatAmzDates(nowDate = new Date()) {
  const iso = nowDate.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  const amzDate = iso.replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const dateStamp = amzDate.slice(0, 8);
  return { amzDate, dateStamp };
}

export function buildB2EndpointConfig(env = {}) {
  const bucket = (env.B2_BUCKET || '').trim();
  const region = (env.B2_REGION || '').trim();
  const keyId = (env.B2_KEY_ID || '').trim();
  const applicationKey = (env.B2_APPLICATION_KEY || '').trim();
  const endpointOverride = (env.B2_ENDPOINT || '').trim().replace(/\/+$/, '');

  if (!bucket || !region || !keyId || !applicationKey) {
    return null;
  }

  const endpoint = endpointOverride || `https://s3.${region}.backblazeb2.com`;
  return { bucket, region, keyId, applicationKey, endpoint };
}

/**
 * Signs an S3-compatible Backblaze B2 HTTP request using AWS SigV4 with `UNSIGNED-PAYLOAD`
 * so `ReadableStream` bodies can be streamed directly without full-body hashing or buffering.
 */
export async function signB2S3Request(
  config,
  {
    method,
    objectKey = '',
    queryParams = {},
    headers = {},
    now = new Date()
  }
) {
  const base = new URL(config.endpoint);
  const { amzDate, dateStamp } = formatAmzDates(now);

  const keySegments = objectKey
    ? '/' +
      objectKey
        .split('/')
        .filter(Boolean)
        .map(encodeRfc3986)
        .join('/')
    : '';
  const canonicalUri = `/${encodeRfc3986(config.bucket)}${keySegments}`;

  const canonicalQuery = Object.entries(queryParams)
    .filter(([, val]) => val !== undefined && val !== null)
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const mergedHeaders = {
    host: base.host,
    'x-amz-content-sha256': 'UNSIGNED-PAYLOAD',
    'x-amz-date': amzDate
  };
  for (const [rawKey, rawVal] of Object.entries(headers || {})) {
    if (rawVal === undefined || rawVal === null) continue;
    const lower = rawKey.toLowerCase();
    // Sign host + x-amz-* headers (+ content-type if set) for clean B2 interoperability
    if (lower.startsWith('x-amz-') || lower === 'content-type' || lower === 'host') {
      mergedHeaders[lower] = String(rawVal).trim().replace(/\s+/g, ' ');
    }
  }

  const sortedHeaderNames = Object.keys(mergedHeaders).sort();
  const canonicalHeaders = sortedHeaderNames.map(name => `${name}:${mergedHeaders[name]}\n`).join('');
  const signedHeaders = sortedHeaderNames.join(';');

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD'
  ].join('\n');

  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest)
  ].join('\n');

  const signingKey = await deriveSigV4SigningKey(config.applicationKey, dateStamp, config.region, 's3');
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.keyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const fullUrl = `${config.endpoint}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;

  return {
    url: fullUrl,
    headers: {
      ...headers,
      'x-amz-content-sha256': 'UNSIGNED-PAYLOAD',
      'x-amz-date': amzDate,
      Authorization: authorization
    },
    canonicalRequest
  };
}

function requireB2Config(config) {
  if (!config || !config.bucket || !config.region || !config.keyId || !config.applicationKey || !config.endpoint) {
    const err = new Error('Private Backblaze B2 storage configuration is missing on the server.');
    err.status = 503;
    throw err;
  }
}

export function parseMultipartUploadsXml(xmlText) {
  const uploads = [];
  const blockRegex = /<Upload>([\s\S]*?)<\/Upload>/g;
  let match;
  while ((match = blockRegex.exec(xmlText || '')) !== null) {
    const block = match[1];
    const key = block.match(/<Key>([\s\S]*?)<\/Key>/)?.[1]?.trim() || '';
    const uploadId = block.match(/<UploadId>([\s\S]*?)<\/UploadId>/)?.[1]?.trim() || '';
    const initiated = block.match(/<Initiated>([\s\S]*?)<\/Initiated>/)?.[1]?.trim() || '';
    if (key && uploadId) {
      uploads.push({ key, uploadId, initiated });
    }
  }
  return uploads;
}

/**
 * Streams an authenticated user-owned medical document into a private Backblaze B2 bucket
 * via S3v4 `UNSIGNED-PAYLOAD` without buffering the file in Worker memory.
 */
export async function uploadOwnedDocumentToB2(
  config,
  {
    uid,
    recordId,
    fileName,
    mimeType,
    bodyStream,
    contentLength = null,
    fetchImpl = fetch
  }
) {
  requireB2Config(config);

  if (!bodyStream) {
    const err = new Error('Upload body stream is required.');
    err.status = 400;
    throw err;
  }

  const metaCheck = validateUploadMetadata({
    fileName,
    mimeType,
    expectedLength: contentLength
  });
  if (!metaCheck.valid) {
    const err = new Error(metaCheck.error);
    err.status = metaCheck.status || 400;
    throw err;
  }

  const safeRecordId = sanitizeRecordId(recordId);
  if (!safeRecordId) {
    const err = new Error('Valid pre-allocated recordId is required.');
    err.status = 400;
    throw err;
  }

  const storagePath = `users/${uid}/medical-records/${safeRecordId}/${metaCheck.safeFileName}`;
  if (!isOwnedStoragePath(storagePath, uid)) {
    const err = new Error('Forbidden: invalid document storage path.');
    err.status = 403;
    throw err;
  }

  const { stream: validatorStream, stats } = createValidatedFileStream({
    mimeType,
    maxBytes: MAX_STORAGE_FILE_BYTES,
    expectedLength: contentLength
  });

  const validatedReadable = bodyStream.pipeThrough(validatorStream);

  const reqHeaders = {
    'Content-Type': mimeType,
    ...(contentLength ? { 'Content-Length': String(contentLength) } : {}),
    'x-amz-meta-owneruid': uid,
    'x-amz-meta-recordid': safeRecordId,
    'x-amz-meta-originalfilename': metaCheck.safeFileName
  };

  const signed = await signB2S3Request(config, {
    method: 'PUT',
    objectKey: storagePath,
    headers: reqHeaders
  });

  try {
    const resp = await fetchImpl(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: validatedReadable,
      duplex: 'half'
    });

    if (!resp.ok) {
      const status = resp.status === 429 || resp.status === 503 ? resp.status : 502;
      const err = new Error('Failed to store private medical document in B2 storage.');
      err.status = status;
      throw err;
    }
  } catch (err) {
    // Best-effort idempotent cleanup if validation errored near EOF or upstream aborted mid-stream
    try {
      await deleteOwnedDocumentFromB2(config, storagePath, uid, { fetchImpl, skipHead: true });
    } catch {
      // Ignored; durable reconciliation handles any lingering incomplete state
    }
    throw err;
  }

  return {
    storageProvider: 'b2',
    storagePath,
    recordId: safeRecordId,
    fileName: metaCheck.safeFileName,
    fileSize: stats.totalBytes,
    fileType: mimeType,
    validationLevel: stats.validationLevel
  };
}

export async function headOwnedDocumentInB2(config, storagePath, verifiedUid, { fetchImpl = fetch } = {}) {
  requireB2Config(config);
  if (!isOwnedStoragePath(storagePath, verifiedUid)) {
    const err = new Error('Forbidden: document path does not belong to authenticated user.');
    err.status = 403;
    throw err;
  }

  const signed = await signB2S3Request(config, {
    method: 'HEAD',
    objectKey: storagePath
  });

  const resp = await fetchImpl(signed.url, { method: 'HEAD', headers: signed.headers });
  if (resp.status === 404) {
    return { exists: false };
  }
  if (!resp.ok) {
    const err = new Error('Unable to verify B2 storage object state.');
    err.status = 502;
    throw err;
  }

  const ownerMeta = resp.headers.get('x-amz-meta-owneruid');
  if (ownerMeta && ownerMeta !== verifiedUid) {
    const err = new Error('Forbidden: document owner metadata mismatch.');
    err.status = 403;
    throw err;
  }

  return {
    exists: true,
    size: Number(resp.headers.get('content-length') || 0),
    contentType: resp.headers.get('content-type') || 'application/octet-stream',
    fileName: sanitizeStorageFileName(resp.headers.get('x-amz-meta-originalfilename') || storagePath.split('/').pop())
  };
}

/**
 * Streams an authenticated user-owned medical document from private Backblaze B2 storage.
 */
export async function getOwnedDocumentFromB2(
  config,
  storagePath,
  verifiedUid,
  fallbackMimeType = '',
  { fetchImpl = fetch } = {}
) {
  requireB2Config(config);

  if (!isOwnedStoragePath(storagePath, verifiedUid)) {
    const err = new Error('Forbidden: document path does not belong to authenticated user.');
    err.status = 403;
    throw err;
  }

  const signed = await signB2S3Request(config, {
    method: 'GET',
    objectKey: storagePath
  });

  const resp = await fetchImpl(signed.url, { method: 'GET', headers: signed.headers });
  if (resp.status === 404) {
    const err = new Error('Medical document not found in private B2 storage.');
    err.status = 404;
    throw err;
  }
  if (!resp.ok || !resp.body) {
    const err = new Error('Unable to retrieve document from private B2 storage.');
    err.status = resp.status === 429 || resp.status === 503 ? resp.status : 502;
    throw err;
  }

  const ownerMeta = resp.headers.get('x-amz-meta-owneruid');
  if (ownerMeta && ownerMeta !== verifiedUid) {
    const err = new Error('Forbidden: document owner metadata mismatch.');
    err.status = 403;
    throw err;
  }

  const size = Number(resp.headers.get('content-length') || 0);
  if (size > MAX_STORAGE_FILE_BYTES) {
    const err = new Error('Medical document exceeds the 15 MiB server processing limit.');
    err.status = 413;
    throw err;
  }

  const contentType = resp.headers.get('content-type') || fallbackMimeType || 'application/octet-stream';
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    const err = new Error(`Unsupported stored document type (${contentType}).`);
    err.status = 400;
    throw err;
  }

  const rawOriginalName = resp.headers.get('x-amz-meta-originalfilename') || storagePath.split('/').pop() || 'medical-document';
  return {
    bodyStream: resp.body,
    contentLength: size || null,
    mimeType: contentType,
    fileName: sanitizeStorageFileName(rawOriginalName)
  };
}

/**
 * Idempotently deletes an owned document from private Backblaze B2 (404 returns success/alreadyMissing).
 */
export async function deleteOwnedDocumentFromB2(
  config,
  storagePath,
  verifiedUid,
  { fetchImpl = fetch, skipHead = false } = {}
) {
  requireB2Config(config);

  if (!isOwnedStoragePath(storagePath, verifiedUid)) {
    const err = new Error('Forbidden: document path does not belong to authenticated user.');
    err.status = 403;
    throw err;
  }

  if (!skipHead) {
    const head = await headOwnedDocumentInB2(config, storagePath, verifiedUid, { fetchImpl });
    if (!head.exists) {
      return { success: true, alreadyMissing: true, deletedPath: storagePath };
    }
  }

  const signed = await signB2S3Request(config, {
    method: 'DELETE',
    objectKey: storagePath
  });

  const resp = await fetchImpl(signed.url, { method: 'DELETE', headers: signed.headers });
  if (resp.status === 404) {
    return { success: true, alreadyMissing: true, deletedPath: storagePath };
  }
  if (!resp.ok && resp.status !== 204) {
    const err = new Error('Failed to delete medical document from private B2 storage.');
    err.status = resp.status === 429 || resp.status === 503 ? resp.status : 502;
    throw err;
  }

  return { success: true, alreadyMissing: false, deletedPath: storagePath };
}

/**
 * Lists incomplete B2 S3 multipart uploads under a verified prefix for orphan/abort reconciliation.
 */
export async function listIncompleteMultipartUploadsInB2(config, prefix = 'users/', { fetchImpl = fetch } = {}) {
  requireB2Config(config);
  const signed = await signB2S3Request(config, {
    method: 'GET',
    objectKey: '',
    queryParams: {
      uploads: '',
      prefix
    }
  });

  const resp = await fetchImpl(signed.url, { method: 'GET', headers: signed.headers });
  if (!resp.ok) {
    const err = new Error('Failed to list incomplete multipart uploads in B2.');
    err.status = resp.status === 429 || resp.status === 503 ? resp.status : 502;
    throw err;
  }
  const xmlText = await resp.text();
  return parseMultipartUploadsXml(xmlText);
}

/**
 * Aborts an incomplete B2 S3 multipart upload by key + uploadId.
 */
export async function abortMultipartUploadInB2(config, storagePath, uploadId, { fetchImpl = fetch } = {}) {
  requireB2Config(config);
  if (!storagePath || !uploadId) {
    const err = new Error('storagePath and uploadId are required to abort multipart upload.');
    err.status = 400;
    throw err;
  }

  const signed = await signB2S3Request(config, {
    method: 'DELETE',
    objectKey: storagePath,
    queryParams: { uploadId }
  });

  const resp = await fetchImpl(signed.url, { method: 'DELETE', headers: signed.headers });
  if (resp.status === 404) {
    return { aborted: true, alreadyMissing: true };
  }
  if (!resp.ok && resp.status !== 204) {
    const err = new Error('Failed to abort incomplete multipart upload in B2.');
    err.status = resp.status === 429 || resp.status === 503 ? resp.status : 502;
    throw err;
  }
  return { aborted: true, alreadyMissing: false };
}
