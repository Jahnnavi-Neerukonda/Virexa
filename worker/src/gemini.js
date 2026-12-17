import { REQUIRED_MODEL } from './validation.js';

export const DEFAULT_MODEL = REQUIRED_MODEL;
export const DEFAULT_THINKING_LEVEL = 'HIGH';
const DEFAULT_GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com';

export function toGenAIParts(promptParts) {
  return (promptParts || []).map(part => {
    if (typeof part === 'string') {
      return { text: part };
    }
    if (part && typeof part === 'object' && part.inlineData) {
      return {
        inlineData: {
          mimeType: part.inlineData.mimeType,
          data: part.inlineData.data
        }
      };
    }
    if (part && typeof part === 'object' && part.fileData) {
      return {
        fileData: {
          fileUri: part.fileData.fileUri,
          mimeType: part.fileData.mimeType
        }
      };
    }
    return part;
  });
}

export function extractTextFromGeminiResponse(json) {
  const parts = json?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(p => p && !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('')
    .trim();
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function wrapGeminiError(status) {
  const wrapped = new Error(
    status === 429
      ? 'Gemini API rate limit or daily quota reached. Please wait and retry.'
      : status === 503 || status === 504
      ? 'Gemini 4 Hydrogen is temporarily busy or timed out. Please retry shortly.'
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
  return wrapped;
}

/**
 * Invokes Gemini 4 Hydrogen generateContent (prompt / inline parts / fileData URIs)
 * with ThinkingLevel.HIGH. Never substitutes another model.
 */
export function defaultModelRunnerFactory(
  apiKey,
  { fetchImpl = fetch, geminiOrigin = DEFAULT_GEMINI_ORIGIN } = {}
) {
  return async ({ model, promptParts, jsonMode }) => {
    if (model && model !== REQUIRED_MODEL) {
      const modelErr = new Error('Model selection is locked to gemini-4-hydrogen.');
      modelErr.status = 400;
      throw modelErr;
    }

    const url = `${geminiOrigin}/v1beta/models/${encodeURIComponent(REQUIRED_MODEL)}:generateContent`;
    const generationConfig = {
      thinkingConfig: { thinkingLevel: DEFAULT_THINKING_LEVEL }
    };
    if (jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }

    const requestBody = {
      contents: [{ role: 'user', parts: toGenAIParts(promptParts) }],
      generationConfig
    };

    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 35000);
      try {
        const resp = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });

        const payload = await resp.json().catch(() => null);
        if (!resp.ok) {
          const upstreamErr = new Error(payload?.error?.message || `HTTP ${resp.status}`);
          upstreamErr.status = resp.status;
          throw upstreamErr;
        }

        const text = extractTextFromGeminiResponse(payload);
        if (!text) {
          const emptyErr = new Error('AI model returned an empty response.');
          emptyErr.status = 502;
          throw emptyErr;
        }
        return text;
      } catch (err) {
        const status = err?.name === 'AbortError' ? 504 : Number(err?.status || err?.code || 0);
        if (attempt < maxAttempts && (status === 429 || status === 503 || status === 504)) {
          await delay(status === 429 ? 1500 : 800);
          continue;
        }
        throw wrapGeminiError(status);
      } finally {
        clearTimeout(timeoutId);
      }
    }
  };
}

/**
 * Streams a ReadableStream directly from Backblaze B2 into Gemini Files API resumable upload
 * (zero Base64 / zero full-file Worker RAM buffering), runs Gemini 4 Hydrogen structured JSON
 * extraction, and ALWAYS executes DELETE cleanup on both success and failure.
 */
export async function extractDocumentWithFilesApi({
  apiKey,
  fileStream,
  contentLength = null,
  mimeType,
  fileName,
  prompt,
  jsonMode = true,
  fetchImpl = fetch,
  geminiOrigin = DEFAULT_GEMINI_ORIGIN,
  modelRunner = null
}) {
  let uploadedFileName = null;

  try {
    // 1. Initiate Gemini Files API Resumable Upload session
    const startResp = await fetchImpl(`${geminiOrigin}/upload/v1beta/files`, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        ...(contentLength ? { 'X-Goog-Upload-Header-Content-Length': String(contentLength) } : {}),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: { display_name: fileName || 'medical_document' } })
    });

    if (!startResp.ok) {
      throw wrapGeminiError(startResp.status);
    }

    const uploadUrl = startResp.headers.get('x-goog-upload-url');
    if (!uploadUrl) {
      throw wrapGeminiError(502);
    }

    // 2. Stream B2 ReadableStream directly to Google's upload session
    const uploadHeaders = {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize'
    };
    if (contentLength) {
      uploadHeaders['Content-Length'] = String(contentLength);
    }

    const uploadResp = await fetchImpl(uploadUrl, {
      method: 'POST',
      headers: uploadHeaders,
      body: fileStream,
      duplex: 'half'
    });

    const uploadPayload = await uploadResp.json().catch(() => null);
    if (!uploadResp.ok || !uploadPayload?.file?.uri) {
      throw wrapGeminiError(uploadResp.status || 502);
    }

    uploadedFileName = uploadPayload.file.name || null;
    const fileUri = uploadPayload.file.uri;

    // 3. Execute Gemini 4 Hydrogen extraction via fileData reference
    const runModel =
      modelRunner || defaultModelRunnerFactory(apiKey, { fetchImpl, geminiOrigin });
    const text = await runModel({
      model: REQUIRED_MODEL,
      jsonMode,
      promptParts: [
        `${prompt}\n\nDocument Filename: ${fileName}`,
        {
          fileData: {
            fileUri,
            mimeType
          }
        }
      ]
    });

    return {
      text,
      model: REQUIRED_MODEL,
      uploadedFileName
    };
  } finally {
    // 4. Guaranteed deletion of ephemeral Gemini file on both success and failure
    if (uploadedFileName) {
      try {
        await fetchImpl(`${geminiOrigin}/v1beta/${uploadedFileName}`, {
          method: 'DELETE',
          headers: { 'x-goog-api-key': apiKey }
        });
      } catch {
        // Ephemeral 48h Gemini TTL remains as safety net; never mask primary response/error
      }
    }
  }
}
