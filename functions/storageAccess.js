const {
  ALLOWED_MIME_TYPES,
  MAX_STORAGE_FILE_BYTES,
  isOwnedStoragePath
} = require('./validation');

/**
 * Verifies ownership and reads a medical document from Firebase Storage.
 */
async function readOwnedStorageFile(bucket, storagePath, verifiedUid, fallbackMimeType = '') {
  if (!bucket) {
    const err = new Error('Firebase Storage bucket is not configured.');
    err.status = 500;
    throw err;
  }

  if (!isOwnedStoragePath(storagePath, verifiedUid)) {
    const err = new Error('Forbidden: storagePath does not belong to authenticated user.');
    err.status = 403;
    throw err;
  }

  const file = bucket.file(storagePath);
  const [exists] = await file.exists();
  if (!exists) {
    const err = new Error('Uploaded medical document not found in Storage.');
    err.status = 404;
    throw err;
  }

  const [metadata] = await file.getMetadata();
  const fileSize = Number(metadata?.size || 0);
  if (fileSize > MAX_STORAGE_FILE_BYTES) {
    const err = new Error('Stored file exceeds 15 MB AI processing limit.');
    err.status = 413;
    throw err;
  }

  const mimeType = metadata?.contentType || fallbackMimeType;
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    const err = new Error(`Stored file MIME type (${mimeType || 'unknown'}) is not supported for AI intake.`);
    err.status = 400;
    throw err;
  }

  const [buffer] = await file.download();
  return {
    buffer,
    mimeType,
    size: fileSize
  };
}

module.exports = {
  readOwnedStorageFile
};
