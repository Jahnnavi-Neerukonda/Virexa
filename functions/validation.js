const REQUIRED_MODEL = 'gemini-4-hydrogen';
const ALLOWED_MODELS = new Set([REQUIRED_MODEL]);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain'
]);

const MAX_BODY_BYTES = 14 * 1024 * 1024; // 14 MB JSON body cap
const MAX_PROMPT_CHARS = 120000;
const MAX_TEXT_CONTENT_CHARS = 300000;
const MAX_INLINE_BASE64_BYTES = 10 * 1024 * 1024; // 10 MB decoded
const MAX_STORAGE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB (aligned with storage.rules & validators.js)

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isOwnedStoragePath(storagePath, verifiedUid) {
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

  const pattern = new RegExp(`^users/${escapeRegExp(verifiedUid)}/records/[^/]+$`);
  return pattern.test(storagePath);
}

function validateModel(modelName, serverModel) {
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

function validateInlineDataPart(inlineData) {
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

function validateGeminiRequestBody(body, verifiedUid, serverModel = REQUIRED_MODEL) {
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
    if (!isOwnedStoragePath(body.storagePath, verifiedUid)) {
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

module.exports = {
  REQUIRED_MODEL,
  ALLOWED_MODELS,
  ALLOWED_MIME_TYPES,
  MAX_BODY_BYTES,
  MAX_PROMPT_CHARS,
  MAX_STORAGE_FILE_BYTES,
  isOwnedStoragePath,
  validateGeminiRequestBody
};
