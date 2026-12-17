import {
  abortMultipartUploadInB2,
  deleteOwnedDocumentFromB2,
  listIncompleteMultipartUploadsInB2
} from './b2Storage.js';

/**
 * Queries durable Firestore state (`status == 'pending_upload'` and `status == 'deleting'`)
 * and reconciles orphaned storage objects, incomplete B2 multipart uploads, linked Firestore
 * timeline/activeTreatment docs, and final tombstones idempotently.
 *
 * NEVER relies on expired Redis TTL keys to discover orphaned work.
 */
export async function runDurableReconciliation({
  firestoreStore,
  b2Config,
  scopedUid = null,
  authToken = '',
  fetchImpl = fetch,
  now = () => Date.now(),
  multipartExpiryMs = 60 * 60 * 1000
}) {
  const report = {
    pendingUploadsScanned: 0,
    expiredPendingCleaned: 0,
    multipartAborted: 0,
    deletingScanned: 0,
    linkedDocsCleaned: 0,
    tombstonesCompleted: 0,
    deferredRetries: 0,
    errors: []
  };

  const nowMs = now();
  const { pendingUploads, deletingRecords } = await firestoreStore.queryRecordsForReconciliation({
    authToken
  });

  // 1. Reconcile expired uncommitted uploads (`status == 'pending_upload'`)
  for (const rec of pendingUploads) {
    if (scopedUid && rec.userId !== scopedUid) continue;
    report.pendingUploadsScanned += 1;

    const expiresMs = rec.uploadExpiresAt ? Date.parse(rec.uploadExpiresAt) : 0;
    if (expiresMs && expiresMs > nowMs) {
      continue;
    }

    try {
      if (rec.storagePath) {
        await deleteOwnedDocumentFromB2(b2Config, rec.storagePath, rec.userId, { fetchImpl });
      }
      await abortPrefixMultipartUploads(
        b2Config,
        `users/${rec.userId}/medical-records/${rec.id}/`,
        multipartExpiryMs,
        nowMs,
        { fetchImpl, report }
      );
      // Precondition ensures we never delete a record that just became pending_review/confirmed concurrently
      await firestoreStore.deleteDocument('medical_records', rec.id, {
        precondition: rec.updateTime ? { updateTime: rec.updateTime } : undefined,
        authToken
      });
      report.expiredPendingCleaned += 1;
    } catch (err) {
      report.deferredRetries += 1;
      report.errors.push({ recordId: rec.id, stage: 'pending_upload', status: err?.status || 500 });
    }
  }

  // 2. Reconcile durable deletion state machine (`status == 'deleting'`)
  for (const rec of deletingRecords) {
    if (scopedUid && rec.userId !== scopedUid) continue;
    report.deletingScanned += 1;

    let current = rec;
    try {
      // A. Bounded retryable cleanup of linked timeline & activeTreatment docs
      if (!current.linkedCleanupDone) {
        const cleanRes = await firestoreStore.cleanupLinkedFirestoreDocuments(
          { recordId: current.id, uid: current.userId, batchLimit: 100 },
          { authToken }
        );
        report.linkedDocsCleaned += cleanRes.deletedCount;
        current = await firestoreStore.patchDocument(
          'medical_records',
          current.id,
          {
            linkedCleanupDone: !cleanRes.hasMore,
            updatedAt: new Date(nowMs).toISOString()
          },
          { authToken }
        );
      }

      // B. Idempotent B2 storage deletion & multipart upload abort
      if (!current.storageDeleted) {
        if (current.storagePath) {
          await deleteOwnedDocumentFromB2(b2Config, current.storagePath, current.userId, { fetchImpl });
        }
        await abortPrefixMultipartUploads(
          b2Config,
          `users/${current.userId}/medical-records/${current.id}/`,
          0,
          nowMs,
          { fetchImpl, report }
        );
        current = await firestoreStore.patchDocument(
          'medical_records',
          current.id,
          {
            storageDeleted: true,
            updatedAt: new Date(nowMs).toISOString()
          },
          { authToken }
        );
      }

      // C. Finalize tombstone ONLY when both B2 storage and linked Firestore docs are completely clean
      if (current.storageDeleted && current.linkedCleanupDone) {
        await firestoreStore.deleteDocument('medical_records', current.id, {
          precondition: current.updateTime ? { updateTime: current.updateTime } : undefined,
          authToken
        });
        report.tombstonesCompleted += 1;
      } else {
        report.deferredRetries += 1;
      }
    } catch (err) {
      report.deferredRetries += 1;
      report.errors.push({ recordId: rec.id, stage: 'deleting', status: err?.status || 500 });
      try {
        await firestoreStore.patchDocument(
          'medical_records',
          rec.id,
          {
            deleteAttempts: Number(rec.deleteAttempts || 0) + 1,
            lastDeleteError: err?.message || 'Transient reconciliation error',
            updatedAt: new Date(nowMs).toISOString()
          },
          { authToken }
        );
      } catch {
        // Best-effort attempt counter increment
      }
    }
  }

  return report;
}

async function abortPrefixMultipartUploads(
  b2Config,
  prefix,
  minAgeMs,
  nowMs,
  { fetchImpl, report }
) {
  const uploads = await listIncompleteMultipartUploadsInB2(b2Config, prefix, { fetchImpl });
  for (const up of uploads) {
    const initiatedMs = up.initiated ? Date.parse(up.initiated) : 0;
    if (minAgeMs > 0 && initiatedMs && nowMs - initiatedMs < minAgeMs) {
      continue;
    }
    await abortMultipartUploadInB2(b2Config, up.key, up.uploadId, { fetchImpl });
    report.multipartAborted += 1;
  }
}
