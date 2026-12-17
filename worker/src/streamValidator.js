import { MAX_STORAGE_FILE_BYTES } from './validation.js';

const HEAD_CAPTURE_BYTES = 8192; // Inspect first 8 KB (signatures, IHDR, PDF objects)
const TAIL_CAPTURE_BYTES = 4096; // Inspect last 4 KB (%%EOF, IEND, JPEG EOI) without full buffering
const PDF_DANGEROUS_PATTERN = /\/(?:JavaScript|JS|Launch|RichMedia|SubmitForm|ImportData)\b/;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_IEND_BYTES = [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];

function appendCappedHead(head, chunk) {
  if (head.length >= HEAD_CAPTURE_BYTES) return head;
  const remaining = HEAD_CAPTURE_BYTES - head.length;
  const slice = chunk.length <= remaining ? chunk : chunk.subarray(0, remaining);
  const next = new Uint8Array(head.length + slice.length);
  next.set(head, 0);
  next.set(slice, head.length);
  return next;
}

function appendRollingTail(tail, chunk) {
  if (chunk.length >= TAIL_CAPTURE_BYTES) {
    return chunk.slice(chunk.length - TAIL_CAPTURE_BYTES);
  }
  const combinedLen = tail.length + chunk.length;
  if (combinedLen <= TAIL_CAPTURE_BYTES) {
    const next = new Uint8Array(combinedLen);
    next.set(tail, 0);
    next.set(chunk, tail.length);
    return next;
  }
  const keepFromTail = TAIL_CAPTURE_BYTES - chunk.length;
  const next = new Uint8Array(TAIL_CAPTURE_BYTES);
  next.set(tail.subarray(tail.length - keepFromTail), 0);
  next.set(chunk, keepFromTail);
  return next;
}

function bytesStartWith(buf, sig) {
  if (buf.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buf[i] !== sig[i]) return false;
  }
  return true;
}

function bytesEndWith(buf, sig) {
  if (buf.length < sig.length) return false;
  const offset = buf.length - sig.length;
  for (let i = 0; i < sig.length; i++) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

function readUint32BE(buf, offset) {
  return (
    ((buf[offset] << 24) >>> 0) +
    ((buf[offset + 1] << 16) >>> 0) +
    ((buf[offset + 2] << 8) >>> 0) +
    (buf[offset + 3] >>> 0)
  );
}

/**
 * Validates head structure (magic signature + container metadata).
 * Structural checks reduce malformed and obvious polyglot risk but do NOT prove a file is benign.
 */
export function validateHeadStructure(head, mimeType) {
  if (mimeType === 'application/pdf') {
    if (head.length < 8) {
      return { valid: false, status: 400, error: 'Invalid or truncated PDF header.' };
    }
    const text = new TextDecoder('latin1').decode(head);
    if (!/^%PDF-1\.[0-7]|^%PDF-2\.0/.test(text)) {
      return { valid: false, status: 400, error: 'Invalid PDF version signature.' };
    }
    if (PDF_DANGEROUS_PATTERN.test(text)) {
      return {
        valid: false,
        status: 400,
        error: 'Rejected PDF containing active scripting or launch action tags.'
      };
    }
    return { valid: true };
  }

  if (mimeType === 'image/png') {
    if (head.length < 24 || !bytesStartWith(head, PNG_SIGNATURE)) {
      return { valid: false, status: 400, error: 'Invalid PNG signature.' };
    }
    const ihdrTag = new TextDecoder('ascii').decode(head.subarray(12, 16));
    if (ihdrTag !== 'IHDR') {
      return { valid: false, status: 400, error: 'PNG file missing required IHDR chunk.' };
    }
    const width = readUint32BE(head, 16);
    const height = readUint32BE(head, 20);
    if (width === 0 || height === 0 || width > 20000 || height > 20000) {
      return { valid: false, status: 400, error: 'PNG dimensions are invalid or exceed safe limits.' };
    }
    return { valid: true };
  }

  if (mimeType === 'image/jpeg') {
    if (head.length < 4 || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) {
      return { valid: false, status: 400, error: 'Invalid JPEG SOI header.' };
    }
    const marker = head[3];
    const validMarkers = marker >= 0xc0 && marker <= 0xfe;
    if (!validMarkers) {
      return { valid: false, status: 400, error: 'Malformed JPEG marker after SOI.' };
    }
    return { valid: true };
  }

  if (mimeType === 'image/webp') {
    if (head.length < 16) {
      return { valid: false, status: 400, error: 'Invalid or truncated WEBP header.' };
    }
    const riff = new TextDecoder('ascii').decode(head.subarray(0, 4));
    const webp = new TextDecoder('ascii').decode(head.subarray(8, 12));
    const chunk = new TextDecoder('ascii').decode(head.subarray(12, 16));
    if (riff !== 'RIFF' || webp !== 'WEBP' || !['VP8 ', 'VP8L', 'VP8X'].includes(chunk)) {
      return { valid: false, status: 400, error: 'Invalid WEBP RIFF/VP8 container structure.' };
    }
    return { valid: true };
  }

  if (mimeType === 'text/plain') {
    return { valid: true };
  }

  return { valid: false, status: 400, error: `Unsupported MIME type (${mimeType}).` };
}

/**
 * Validates tail structure + rolling cross-chunk markers at end-of-stream.
 */
export function validateTailStructure(tail, totalBytes, mimeType) {
  if (totalBytes <= 0) {
    return { valid: false, status: 400, error: 'Document stream was empty.' };
  }

  if (mimeType === 'application/pdf') {
    const tailText = new TextDecoder('latin1').decode(tail);
    if (!/%%EOF\s*$/.test(tailText.slice(-128))) {
      return { valid: false, status: 400, error: 'Malformed PDF: missing trailing %%EOF marker.' };
    }
    if (PDF_DANGEROUS_PATTERN.test(tailText)) {
      return {
        valid: false,
        status: 400,
        error: 'Rejected PDF containing active scripting or launch action tags.'
      };
    }
    return { valid: true };
  }

  if (mimeType === 'image/png') {
    // Allow trailing whitespace? PNG spec ends cleanly at IEND CRC
    if (!bytesEndWith(tail, PNG_IEND_BYTES)) {
      return { valid: false, status: 400, error: 'Malformed or truncated PNG: missing IEND chunk.' };
    }
    return { valid: true };
  }

  if (mimeType === 'image/jpeg') {
    if (tail.length < 2 || tail[tail.length - 2] !== 0xff || tail[tail.length - 1] !== 0xd9) {
      return { valid: false, status: 400, error: 'Malformed or truncated JPEG: missing EOI marker.' };
    }
    return { valid: true };
  }

  return { valid: true };
}

/**
 * Creates a bounded-memory TransformStream that inspects head bytes, rolling overlap windows
 * (for PDF active script tags), strict UTF-8 text validity, total byte cap, and trailing structure
 * without buffering the full medical file in Worker RAM.
 */
export function createValidatedFileStream({
  mimeType,
  maxBytes = MAX_STORAGE_FILE_BYTES,
  expectedLength = null
}) {
  let totalBytes = 0;
  let head = new Uint8Array(0);
  let tail = new Uint8Array(0);
  let headValidated = false;
  let pdfOverlapText = '';
  const utf8Decoder = mimeType === 'text/plain' ? new TextDecoder('utf-8', { fatal: true }) : null;

  const stats = {
    totalBytes: 0,
    validationLevel: 'streaming_structural_risk_reduction'
  };

  function validateTextChunk(chunk, isFlush = false) {
    let decoded;
    try {
      decoded = utf8Decoder.decode(chunk, { stream: !isFlush });
    } catch {
      const err = new Error('Plain-text document is not valid UTF-8.');
      err.status = 400;
      throw err;
    }
    // Reject NUL bytes and disallowed binary control characters (allow \t, \n, \r)
    for (let i = 0; i < decoded.length; i++) {
      const code = decoded.charCodeAt(i);
      if (code === 0 || (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d)) {
        const err = new Error('Plain-text document contains prohibited binary control bytes.');
        err.status = 400;
        throw err;
      }
    }
  }

  function validatePdfChunkWindow(chunk) {
    const textChunk = new TextDecoder('latin1').decode(chunk);
    const combined = pdfOverlapText + textChunk;
    if (PDF_DANGEROUS_PATTERN.test(combined)) {
      const err = new Error('Rejected PDF containing active scripting or launch action tags.');
      err.status = 400;
      throw err;
    }
    pdfOverlapText = combined.slice(-32);
  }

  const stream = new TransformStream({
    transform(chunk, controller) {
      const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
      if (bytes.byteLength === 0) return;

      totalBytes += bytes.byteLength;
      stats.totalBytes = totalBytes;

      if (totalBytes > maxBytes) {
        const err = new Error(`Document stream exceeds maximum ${Math.round(maxBytes / (1024 * 1024))} MiB limit.`);
        err.status = 413;
        controller.error(err);
        return;
      }

      if (head.length < HEAD_CAPTURE_BYTES) {
        head = appendCappedHead(head, bytes);
      }

      // Trigger head check as soon as we have enough bytes to inspect header
      const minHeaderReady = mimeType === 'image/png' ? 24 : mimeType === 'image/webp' ? 16 : 8;
      if (!headValidated && head.length >= minHeaderReady) {
        const headRes = validateHeadStructure(head, mimeType);
        if (!headRes.valid) {
          const err = new Error(headRes.error);
          err.status = headRes.status || 400;
          controller.error(err);
          return;
        }
        headValidated = true;
      }

      try {
        if (mimeType === 'text/plain') {
          validateTextChunk(bytes, false);
        } else if (mimeType === 'application/pdf') {
          validatePdfChunkWindow(bytes);
        }
      } catch (chunkErr) {
        controller.error(chunkErr);
        return;
      }

      tail = appendRollingTail(tail, bytes);
      controller.enqueue(bytes);
    },

    flush(controller) {
      if (totalBytes === 0) {
        const err = new Error('Uploaded file stream is empty.');
        err.status = 400;
        controller.error(err);
        return;
      }

      if (expectedLength !== null && expectedLength > 0 && totalBytes !== Number(expectedLength)) {
        const err = new Error('Uploaded byte count did not match declared Content-Length.');
        err.status = 400;
        controller.error(err);
        return;
      }

      if (!headValidated) {
        const headRes = validateHeadStructure(head, mimeType);
        if (!headRes.valid) {
          const err = new Error(headRes.error);
          err.status = headRes.status || 400;
          controller.error(err);
          return;
        }
      }

      if (mimeType === 'text/plain') {
        try {
          validateTextChunk(new Uint8Array(0), true);
        } catch (flushErr) {
          controller.error(flushErr);
          return;
        }
      }

      const tailRes = validateTailStructure(tail, totalBytes, mimeType);
      if (!tailRes.valid) {
        const err = new Error(tailRes.error);
        err.status = tailRes.status || 400;
        controller.error(err);
        return;
      }
    }
  });

  return { stream, stats };
}
