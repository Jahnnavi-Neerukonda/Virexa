export const REQUIRED_MODEL = 'gemini-4-hydrogen';
export const ALLOWED_MODELS = new Set([REQUIRED_MODEL]);

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain'
]);

export const ALLOWED_EXTENSIONS_BY_MIME = {
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'text/plain': ['.txt']
};

export const MAX_BODY_BYTES = 14 * 1024 * 1024; // 14 MB JSON body cap
export const MAX_STORAGE_FILE_BYTES = 15 * 1024 * 1024; // 15 MiB max medical document cap
export const MAX_PROMPT_CHARS = 120000;
export const MAX_TEXT_CONTENT_CHARS = 300000;
export const MAX_INLINE_BASE64_BYTES = 10 * 1024 * 1024; // 10 MB decoded (prefer Files API stream for storagePath)

const RECORD_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizeRecordId(recordId) {
  if (typeof recordId !== 'string') return null;
  const trimmed = recordId.trim();
  return RECORD_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export function sanitizeStorageFileName(fileName) {
  const base = String(fileName || 'document')
    .replace(/[\r\n\0"']/g, '')
    .split(/[\\/]/)
    .pop()
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '');
  if (!base || base === '.' || base === '..') return 'document';
  return base.slice(0, 120);
}

export function formatSafeContentDisposition(dispositionType, fileName) {
  const mode = dispositionType === 'attachment' ? 'attachment' : 'inline';
  const safeName = sanitizeStorageFileName(fileName);
  return `${mode}; filename="${safeName}"`;
}

/**
 * Validates private object storage path strictly against verified Firebase UID:
 *   users/{uid}/medical-records/{recordId}/{filename}
 * Blocks path traversal, encoded slashes/dots, backslashes, null bytes, and legacy cross-path guessing.
 */
export function isOwnedStoragePath(storagePath, verifiedUid) {
  if (typeof storagePath !== 'string' || !verifiedUid) return false;
  if (
    storagePath.includes('..') ||
    storagePath.includes('\\') ||
    storagePath.includes('\0') ||
    /%2e|%2f|%5c|%00/i.test(storagePath)
  ) {
    return false;
  }

  let decoded = storagePath;
  try {
    decoded = decodeURIComponent(storagePath);
  } catch {
    return false;
  }
  if (decoded !== storagePath || decoded.includes('..') || decoded.includes('\\')) {
    return false;
  }

  const pattern = new RegExp(
    `^users/${escapeRegExp(verifiedUid)}/medical-records/[a-zA-Z0-9_-]{4,64}/[^/\\\\]+$`
  );
  return pattern.test(storagePath);
}

// Keep alias for internal backwards clarity in validation imports
export const isOwnedR2Path = isOwnedStoragePath;

export function validateUploadMetadata({ fileName, mimeType, expectedLength }) {
  if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      status: 400,
      error: `Unsupported file type (${mimeType || 'unknown'}). Allowed: PDF, PNG, JPEG, WEBP, TXT.`
    };
  }

  const safeFileName = sanitizeStorageFileName(fileName);
  const lower = safeFileName.toLowerCase();
  const allowedExts = ALLOWED_EXTENSIONS_BY_MIME[mimeType] || [];
  if (!allowedExts.some(ext => lower.endsWith(ext))) {
    return {
      valid: false,
      status: 400,
      error: `File extension does not match declared MIME type (${mimeType}).`
    };
  }

  if (expectedLength !== undefined && expectedLength !== null) {
    const len = Number(expectedLength);
    if (!Number.isFinite(len) || len <= 0) {
      return { valid: false, status: 400, error: 'Uploaded file must be non-empty.' };
    }
    if (len > MAX_STORAGE_FILE_BYTES) {
      return {
        valid: false,
        status: 413,
        error: 'Uploaded medical document exceeds the 15 MiB maximum limit.'
      };
    }
  }

  return { valid: true, safeFileName };
}

export function validateUploadFileSpec({ fileName, mimeType, bytes }) {
  if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      status: 400,
      error: `Unsupported file type (${mimeType || 'unknown'}). Allowed: PDF, PNG, JPEG, WEBP, TXT.`
    };
  }

  const safeName = sanitizeStorageFileName(fileName);
  const lower = safeName.toLowerCase();
  const allowedExts = ALLOWED_EXTENSIONS_BY_MIME[mimeType] || [];
  if (!allowedExts.some(ext => lower.endsWith(ext))) {
    return {
      valid: false,
      status: 400,
      error: `File extension does not match declared MIME type (${mimeType}).`
    };
  }

  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    return { valid: false, status: 400, error: 'Uploaded file is empty.' };
  }

  if (bytes.byteLength > MAX_STORAGE_FILE_BYTES) {
    return {
      valid: false,
      status: 413,
      error: 'Uploaded medical document exceeds the 15 MB maximum limit.'
    };
  }

  // Verify basic file magic bytes to prevent spoofed Content-Type uploads
  if (mimeType === 'application/pdf') {
    const header = new TextDecoder().decode(bytes.subarray(0, 5));
    if (header !== '%PDF-') {
      return { valid: false, status: 400, error: 'Invalid PDF file signature.' };
    }
  } else if (mimeType === 'image/png') {
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
      return { valid: false, status: 400, error: 'Invalid PNG file signature.' };
    }
  } else if (mimeType === 'image/jpeg') {
    if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return { valid: false, status: 400, error: 'Invalid JPEG file signature.' };
    }
  } else if (mimeType === 'image/webp') {
    const riff = new TextDecoder().decode(bytes.subarray(0, 4));
    const webp = new TextDecoder().decode(bytes.subarray(8, 12));
    if (bytes.length < 12 || riff !== 'RIFF' || webp !== 'WEBP') {
      return { valid: false, status: 400, error: 'Invalid WEBP file signature.' };
    }
  } else if (mimeType === 'text/plain') {
    for (let i = 0; i < Math.min(bytes.length, 4096); i++) {
      if (bytes[i] === 0) {
        return { valid: false, status: 400, error: 'Invalid plain-text medical document.' };
      }
    }
  }

  return { valid: true, safeFileName: safeName };
}

export function validateModel(modelName, serverModel) {
  if (modelName === undefined || modelName === null || modelName === '') {
    return { valid: true, model: serverModel };
  }
  if (typeof modelName !== 'string' || modelName.trim() !== serverModel || !ALLOWED_MODELS.has(modelName.trim())) {
    return {
      valid: false,
      status: 400,
      error: 'Model selection is controlled by the server.'
    };
  }
  return { valid: true, model: serverModel };
}

export function validateInlineDataPart(inlineData) {
  if (!inlineData || typeof inlineData !== 'object') {
    return { valid: false, status: 400, error: 'inlineData must be an object.' };
  }
  const { data, mimeType } = inlineData;
  if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      status: 400,
      error: `Unsupported mimeType (${mimeType || 'none'}). Allowed: PDF, PNG, JPEG, WEBP, TXT.`
    };
  }
  if (typeof data !== 'string' || data.trim().length === 0) {
    return { valid: false, status: 400, error: 'inlineData.data must be a non-empty base64 string.' };
  }
  const cleaned = data.replace(/^data:[^;]+;base64,/, '').trim();
  const estimatedBytes = Math.floor((cleaned.length * 3) / 4);
  if (estimatedBytes > MAX_INLINE_BASE64_BYTES) {
    return {
      valid: false,
      status: 413,
      error: 'Uploaded inline document exceeds maximum 10 MB server limit.'
    };
  }
  return {
    valid: true,
    inlineData: { data: cleaned, mimeType }
  };
}

export function validateGeminiRequestBody(body, verifiedUid, serverModel = REQUIRED_MODEL) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  // Never trust client-supplied userId; reject mismatched identity assertions
  if (body.userId !== undefined && body.userId !== verifiedUid) {
    return {
      valid: false,
      status: 403,
      error: 'Forbidden: request userId does not match authenticated user.'
    };
  }

  const action = body.action;
  if (action !== 'prompt' && action !== 'intake' && action !== 'nutritionLookup') {
    return {
      valid: false,
      status: 400,
      error: 'Invalid action. Supported actions: "prompt", "intake", "nutritionLookup".'
    };
  }

  if (action === 'nutritionLookup') {
    const foodQuery = typeof body.foodQuery === 'string' ? body.foodQuery.trim() : '';
    if (foodQuery.length > 120) {
      return { valid: false, status: 400, error: 'foodQuery must be 120 characters or fewer.' };
    }
    const conditions = Array.isArray(body.conditions)
      ? body.conditions.filter(c => typeof c === 'string').slice(0, 15).map(c => c.slice(0, 120))
      : [];
    const allergies = Array.isArray(body.allergies)
      ? body.allergies.filter(a => typeof a === 'string').slice(0, 15).map(a => a.slice(0, 120))
      : [];
    return {
      valid: true,
      payload: {
        action: 'nutritionLookup',
        foodQuery,
        conditions,
        allergies
      }
    };
  }

  const effectiveServerModel = ALLOWED_MODELS.has(serverModel) ? serverModel : REQUIRED_MODEL;
  const modelCheck = validateModel(body.model, effectiveServerModel);
  if (!modelCheck.valid) return modelCheck;

  const jsonMode = Boolean(body.jsonMode);

  if (action === 'prompt') {
    if (typeof body.prompt === 'string') {
      const trimmed = body.prompt.trim();
      if (!trimmed || trimmed.length > MAX_PROMPT_CHARS) {
        return {
          valid: false,
          status: trimmed.length > MAX_PROMPT_CHARS ? 413 : 400,
          error: `Prompt must be between 1 and ${MAX_PROMPT_CHARS} characters.`
        };
      }
      return {
        valid: true,
        payload: {
          action: 'prompt',
          model: modelCheck.model,
          jsonMode,
          promptParts: [trimmed]
        }
      };
    }

    if (Array.isArray(body.parts) && body.parts.length > 0 && body.parts.length <= 4) {
      const normalizedParts = [];
      for (const part of body.parts) {
        if (typeof part === 'string') {
          if (part.length > MAX_PROMPT_CHARS) {
            return { valid: false, status: 413, error: 'Prompt text part exceeds limit.' };
          }
          normalizedParts.push(part);
        } else if (part && typeof part === 'object' && part.inlineData) {
          const check = validateInlineDataPart(part.inlineData);
          if (!check.valid) return check;
          normalizedParts.push({ inlineData: check.inlineData });
        } else {
          return { valid: false, status: 400, error: 'Invalid prompt part format.' };
        }
      }
      return {
        valid: true,
        payload: {
          action: 'prompt',
          model: modelCheck.model,
          jsonMode,
          promptParts: normalizedParts
        }
      };
    }

    return {
      valid: false,
      status: 400,
      error: 'Action "prompt" requires a non-empty "prompt" string or "parts" array.'
    };
  }

  // action === 'intake'
  if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > MAX_PROMPT_CHARS) {
    return {
      valid: false,
      status: 400,
      error: 'Action "intake" requires a valid extraction "prompt".'
    };
  }

  const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 255) : 'uploaded_document';

  if (body.storagePath !== undefined && body.storagePath !== null && body.storagePath !== '') {
    if (typeof body.storagePath !== 'string' || !body.storagePath.startsWith('users/')) {
      return { valid: false, status: 400, error: 'Invalid storagePath format.' };
    }
    if (!isOwnedR2Path(body.storagePath, verifiedUid)) {
      return {
        valid: false,
        status: 403,
        error: 'Forbidden: you do not have permission to access this medical document.'
      };
    }
    const requestedMimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    if (requestedMimeType && !ALLOWED_MIME_TYPES.has(requestedMimeType)) {
      return { valid: false, status: 400, error: `Unsupported mimeType (${requestedMimeType}).` };
    }
    return {
      valid: true,
      payload: {
        action: 'intake',
        model: modelCheck.model,
        jsonMode: true,
        prompt: body.prompt.trim(),
        fileName,
        storagePath: body.storagePath,
        mimeType: requestedMimeType
      }
    };
  }

  if (typeof body.textContent === 'string' && body.textContent.trim().length > 0) {
    if (body.textContent.length > MAX_TEXT_CONTENT_CHARS) {
      return { valid: false, status: 413, error: 'Document text exceeds maximum allowed length.' };
    }
    return {
      valid: true,
      payload: {
        action: 'intake',
        model: modelCheck.model,
        jsonMode: true,
        prompt: body.prompt.trim(),
        fileName,
        textContent: body.textContent
      }
    };
  }

  if (body.inlineData) {
    const check = validateInlineDataPart(body.inlineData);
    if (!check.valid) return check;
    return {
      valid: true,
      payload: {
        action: 'intake',
        model: modelCheck.model,
        jsonMode: true,
        prompt: body.prompt.trim(),
        fileName,
        inlineData: check.inlineData
      }
    };
  }

  return {
    valid: false,
    status: 400,
    error: 'Action "intake" requires "storagePath", "textContent", or "inlineData".'
  };
}
