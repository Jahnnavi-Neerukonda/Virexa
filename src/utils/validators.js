/**
 * Virexa Healthcare Utility - Validation & Sanitization Module
 */

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB (aligned with backend & Storage rules)
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain'
];

/**
 * Validates file size and MIME type for document upload.
 * 
 * @param {File} file - File object to validate
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateUploadFile(file) {
  if (!file) {
    return { valid: false, error: 'No file provided.' };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
    return { 
      valid: false, 
      error: `File size (${sizeMB} MB) exceeds maximum limit of 15 MB.` 
    };
  }

  if (file.type && !ALLOWED_MIME_TYPES.includes(file.type)) {
    return { 
      valid: false, 
      error: `Unsupported file type (${file.type}). Allowed formats: PDF, PNG, JPG, WEBP, TXT.` 
    };
  }

  return { valid: true };
}

/**
 * Sanitizes user input string.
 */
export function sanitizeString(input) {
  if (typeof input !== 'string') return '';
  return input.trim().replace(/<[^>]*>?/gm, '');
}

/**
 * Validates email address format.
 */
export function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
}
