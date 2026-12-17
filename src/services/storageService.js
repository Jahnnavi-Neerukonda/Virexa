import { auth } from '../config/firebase';
import { getWorkerBaseUrl } from '../ai/geminiClient';
import { allocateMedicalRecordId } from './firestoreService';

function requireWorkerBaseUrl() {
  const base = getWorkerBaseUrl();
  if (!base) {
    throw new Error(
      'Virexa Cloudflare Worker URL (VITE_WORKER_URL) is not configured. Private document operations require an active Worker endpoint.'
    );
  }
  return base;
}

/**
 * Classifies where a medical record's binary document is stored so legacy Firebase Storage
 * records are handled transparently alongside private Backblaze B2 records.
 */
export function classifyRecordStorageSource(record) {
  const path = String(record?.storagePath || '').trim();
  const url = String(record?.downloadUrl || '').trim();

  if (
    record?.storageProvider === 'b2' ||
    record?.storageProvider === 'r2' ||
    /^users\/[^/]+\/medical-records\/[^/]+\/[^/]+$/.test(path)
  ) {
    return 'b2';
  }
  if (
    /^users\/[^/]+\/records\//.test(path) ||
    url.includes('firebasestorage.googleapis.com') ||
    url.includes('.firebasestorage.app')
  ) {
    return 'legacy_firebase';
  }
  if (path.startsWith('demo') || url === '#') {
    return 'demo';
  }
  return url ? 'external' : 'none';
}

/**
 * Streams a medical document via Cloudflare Worker into private Backblaze B2 storage:
 * 1) POST /api/documents/init-upload (allocates durable Firestore pending_upload record)
 * 2) PUT /api/documents/upload (raw streaming body validated & streamed via UNSIGNED-PAYLOAD)
 */
export const uploadMedicalFile = async (file, userId, onProgress, explicitRecordId = null) => {
  if (!file || !userId) {
    throw new Error('File and authenticated userId are required.');
  }

  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Firebase sign-in is required to upload private medical documents.');
  }
  if (currentUser.uid !== userId) {
    throw new Error('Authenticated user identity does not match upload request.');
  }

  const baseUrl = requireWorkerBaseUrl();
  const idToken = await currentUser.getIdToken();
  const recordId = explicitRecordId || allocateMedicalRecordId();

  if (onProgress) onProgress(5);

  // Stage A: Register durable pending_upload in Firestore before streaming file bytes
  const initResp = await fetch(`${baseUrl}/api/documents/init-upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify({
      recordId,
      fileName: file.name || 'medical-document',
      mimeType: file.type || 'application/pdf',
      expectedSize: file.size
    })
  });

  const initData = await initResp.json().catch(() => ({}));
  if (!initResp.ok) {
    throw new Error(initData?.error || `Failed to initialize upload (HTTP ${initResp.status}).`);
  }

  if (onProgress) onProgress(15);

  const uploadQuery = new URLSearchParams({
    recordId: initData.recordId || recordId,
    fileName: initData.fileName || file.name || 'document'
  });
  const uploadEndpoint = `${baseUrl}/api/documents/upload?${uploadQuery.toString()}`;
  const mimeType = file.type || 'application/octet-stream';

  // Stage B: Stream raw file body via PUT (no giant FormData/Base64 buffering)
  if (typeof XMLHttpRequest !== 'undefined') {
    return await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadEndpoint, true);
      xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
      xhr.setRequestHeader('Content-Type', mimeType);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          const pct = Math.min(95, 15 + Math.round((evt.loaded / evt.total) * 80));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch {
          data = {};
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          if (onProgress) onProgress(100);
          resolve({
            storageProvider: data.storageProvider || 'b2',
            storagePath: data.storagePath,
            recordId: data.recordId || recordId,
            fileName: data.fileName || file.name,
            fileSize: data.fileSize || file.size,
            fileType: data.fileType || mimeType,
            downloadURL: ''
          });
        } else {
          reject(new Error(data?.error || `Document upload failed (HTTP ${xhr.status}).`));
        }
      };

      xhr.onerror = () => {
        reject(new Error('Network error while uploading private document to Cloudflare Worker.'));
      };

      xhr.send(file);
    });
  }

  const putResp = await fetch(uploadEndpoint, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': mimeType
    },
    body: file
  });
  const data = await putResp.json().catch(() => ({}));
  if (!putResp.ok) {
    throw new Error(data?.error || `Document upload failed (HTTP ${putResp.status}).`);
  }
  if (onProgress) onProgress(100);
  return {
    storageProvider: data.storageProvider || 'b2',
    storagePath: data.storagePath,
    recordId: data.recordId || recordId,
    fileName: data.fileName || file.name,
    fileSize: data.fileSize || file.size,
    fileType: data.fileType || mimeType,
    downloadURL: ''
  };
};

/**
 * Fetches an authenticated Backblaze B2 document stream via Cloudflare Worker (short-lived Blob URL).
 */
export const openOwnedMedicalDocument = async (record, { download = false } = {}) => {
  const sourceType = classifyRecordStorageSource(record);

  if (sourceType === 'demo') {
    throw new Error('Sample documents in Demo Mode do not have downloadable binary files.');
  }
  if (sourceType === 'legacy_firebase') {
    throw new Error(
      'This historical record references legacy Firebase Storage, which is disabled on the Spark plan. Your extracted medical summary and lab values remain saved in Firestore; please re-upload the original document if you need a new copy stored in private B2 storage.'
    );
  }
  if (sourceType !== 'b2' || !record?.storagePath) {
    throw new Error('No downloadable private document is attached to this record.');
  }

  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Sign in with Google to view or download your private medical documents.');
  }

  const baseUrl = requireWorkerBaseUrl();
  const idToken = await currentUser.getIdToken();
  const params = new URLSearchParams({
    path: record.storagePath,
    ...(download ? { download: '1' } : {})
  });

  const resp = await fetch(`${baseUrl}/api/documents/file?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`
    }
  });

  if (!resp.ok) {
    const errPayload = await resp.json().catch(() => ({}));
    throw new Error(errPayload?.error || `Unable to retrieve private document (HTTP ${resp.status}).`);
  }

  const blob = await resp.blob();
  const objectUrl = URL.createObjectURL(blob);

  if (typeof document !== 'undefined' && download) {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = record.fileName || 'medical-document';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else if (typeof window !== 'undefined') {
    window.open(objectUrl, '_blank', 'noopener,noreferrer');
  }

  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 60 * 1000);

  return { success: true };
};

/**
 * Initiates durable cross-service deletion via Worker (`status: 'deleting'` tombstone -> linked cleanup -> B2 delete).
 */
export const deleteFileFromStorage = async (storagePath, recordId = '') => {
  try {
    if (!storagePath && !recordId) {
      return { success: false, error: 'recordId or storagePath is required.' };
    }
    if (storagePath && /^users\/[^/]+\/records\//.test(storagePath)) {
      return {
        success: false,
        error: 'Legacy Firebase Storage object cannot be deleted without Blaze Storage access.'
      };
    }

    const currentUser = auth?.currentUser;
    if (!currentUser) {
      return { success: false, error: 'Firebase authentication required.' };
    }

    const baseUrl = requireWorkerBaseUrl();
    const idToken = await currentUser.getIdToken();
    const params = new URLSearchParams();
    if (recordId) params.set('recordId', recordId);
    if (storagePath) params.set('path', storagePath);

    const resp = await fetch(`${baseUrl}/api/documents?${params.toString()}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { success: false, error: data?.error || `Delete failed (HTTP ${resp.status}).` };
    }
    return {
      success: true,
      queuedForRetry: resp.status === 202 || data?.status === 'deleting_queued_for_retry',
      reconcileReport: data?.reconcileReport || null
    };
  } catch (error) {
    console.error('Private storage delete error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Triggers server-side durable reconciliation for the signed-in user's expired uploads or pending deletions.
 */
export const triggerDurableReconciliation = async () => {
  try {
    const currentUser = auth?.currentUser;
    if (!currentUser) return { ok: false };
    const baseUrl = getWorkerBaseUrl();
    if (!baseUrl) return { ok: false };
    const idToken = await currentUser.getIdToken();
    const resp = await fetch(`${baseUrl}/api/documents/reconcile`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` }
    });
    return await resp.json().catch(() => ({ ok: resp.ok }));
  } catch {
    return { ok: false };
  }
};
