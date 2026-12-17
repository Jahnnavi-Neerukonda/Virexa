import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildB2EndpointConfig,
  signB2S3Request,
  parseMultipartUploadsXml
} from '../src/b2Storage.js';
import { createValidatedFileStream } from '../src/streamValidator.js';
import { runDurableReconciliation } from '../src/reconcile.js';
import { createWorkerHandler } from '../src/index.js';
import { MAX_STORAGE_FILE_BYTES } from '../src/validation.js';

async function drainReadable(readable) {
  const reader = readable.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
  }
  return total;
}

test('SigV4 signer builds valid AWS4-HMAC-SHA256 UNSIGNED-PAYLOAD B2 requests', async () => {
  const config = buildB2EndpointConfig({
    B2_BUCKET: 'virexa-private',
    B2_REGION: 'us-west-004',
    B2_KEY_ID: '004abcd1234',
    B2_APPLICATION_KEY: 'K004secretkey'
  });

  const fixedNow = new Date('2026-12-17T10:15:30.000Z');
  const signedPut = await signB2S3Request(config, {
    method: 'PUT',
    objectKey: 'users/uid_alice/medical-records/rec_1/cbc report.pdf',
    headers: {
      'Content-Type': 'application/pdf',
      'x-amz-meta-owneruid': 'uid_alice'
    },
    now: fixedNow
  });

  assert.equal(
    signedPut.url,
    'https://s3.us-west-004.backblazeb2.com/virexa-private/users/uid_alice/medical-records/rec_1/cbc%20report.pdf'
  );
  assert.equal(signedPut.headers['x-amz-content-sha256'], 'UNSIGNED-PAYLOAD');
  assert.equal(signedPut.headers['x-amz-date'], '20261217T101530Z');
  assert.match(
    signedPut.headers.Authorization,
    /^AWS4-HMAC-SHA256 Credential=004abcd1234\/20261217\/us-west-004\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-meta-owneruid, Signature=[0-9a-f]{64}$/
  );
  assert.ok(signedPut.canonicalRequest.endsWith('\nUNSIGNED-PAYLOAD'));

  // Multipart list URL encodes empty query param `uploads=` cleanly per SigV4
  const signedList = await signB2S3Request(config, {
    method: 'GET',
    objectKey: '',
    queryParams: { uploads: '', prefix: 'users/uid_alice/' },
    now: fixedNow
  });
  assert.ok(signedList.url.includes('prefix=users%2Fuid_alice%2F&uploads='));
});

test('streamValidator passes 15 MiB synthetic PDF and rejects >15 MiB, missing %%EOF, split /JavaScript, corrupt PNG/JPEG & NUL TXT', async () => {
  // 1. Exact 15 MiB synthetic PDF streamed in 64 KB chunks without buffering
  const head = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n');
  const tail = new TextEncoder().encode('\n%%EOF\n');
  const targetBytes = MAX_STORAGE_FILE_BYTES;
  const padBytes = targetBytes - head.byteLength - tail.byteLength;
  const chunk64k = new Uint8Array(64 * 1024).fill(0x20);

  const { stream: s15, stats } = createValidatedFileStream({
    mimeType: 'application/pdf',
    expectedLength: targetBytes
  });
  const write15 = (async () => {
    const w = s15.writable.getWriter();
    await w.write(head);
    let left = padBytes;
    while (left > 0) {
      const slice = left >= chunk64k.byteLength ? chunk64k : chunk64k.subarray(0, left);
      await w.write(slice);
      left -= slice.byteLength;
    }
    await w.write(tail);
    await w.close();
  })();
  const drainedBytes = await drainReadable(s15.readable);
  await write15;
  assert.equal(drainedBytes, targetBytes);
  assert.equal(stats.totalBytes, targetBytes);

  // 2. Rejects 15 MiB + 1 byte stream overflow
  const { stream: sOver } = createValidatedFileStream({ mimeType: 'application/pdf' });
  const writeOver = (async () => {
    const w = sOver.writable.getWriter();
    try {
      await w.write(head);
      let left = targetBytes; // pushes total past 15 MiB
      while (left > 0) {
        const slice = left >= chunk64k.byteLength ? chunk64k : chunk64k.subarray(0, left);
        await w.write(slice);
        left -= slice.byteLength;
      }
      await w.close();
    } catch {
      // Expected aborted writer when transform errors
    }
  })();
  await assert.rejects(() => drainReadable(sOver.readable), /15 MiB limit/i);
  await writeOver;

  // 3. Rejects PDF missing %%EOF trailer
  const { stream: sNoEof } = createValidatedFileStream({ mimeType: 'application/pdf' });
  const wNoEof = sNoEof.writable.getWriter();
  wNoEof.write(new TextEncoder().encode('%PDF-1.4\nhello world without trailer')).catch(() => {});
  wNoEof.close().catch(() => {});
  await assert.rejects(() => drainReadable(sNoEof.readable), /missing trailing %%EOF/i);

  // 4. Rejects PDF containing /JavaScript split across stream chunks!
  const { stream: sSplitJs } = createValidatedFileStream({ mimeType: 'application/pdf' });
  const wSplitJs = sSplitJs.writable.getWriter();
  const pushSplit = (async () => {
    try {
      await wSplitJs.write(new TextEncoder().encode('%PDF-1.4\n1 0 obj<< /Java'));
      await wSplitJs.write(new TextEncoder().encode('Script (alert(1)) >>\n%%EOF'));
      await wSplitJs.close();
    } catch {
      // Expected transform abort
    }
  })();
  await assert.rejects(() => drainReadable(sSplitJs.readable), /active scripting/i);
  await pushSplit;

  // 5. Rejects PNG missing IEND & JPEG missing FF D9 EOI & binary NUL in text/plain
  const { stream: sBadPng } = createValidatedFileStream({ mimeType: 'image/png' });
  const wPng = sBadPng.writable.getWriter();
  const pngHdr = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 10, 0, 0, 0, 10, 8, 2, 0, 0, 0]);
  wPng.write(pngHdr).catch(() => {});
  wPng.close().catch(() => {});
  await assert.rejects(() => drainReadable(sBadPng.readable), /missing IEND/i);

  const { stream: sBadJpg } = createValidatedFileStream({ mimeType: 'image/jpeg' });
  const wJpg = sBadJpg.writable.getWriter();
  wJpg.write(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])).catch(() => {});
  wJpg.close().catch(() => {});
  await assert.rejects(() => drainReadable(sBadJpg.readable), /missing EOI/i);

  const { stream: sBadTxt } = createValidatedFileStream({ mimeType: 'text/plain' });
  const wTxt = sBadTxt.writable.getWriter();
  wTxt.write(new Uint8Array([0x41, 0x00, 0x42])).catch(() => {});
  wTxt.close().catch(() => {});
  await assert.rejects(() => drainReadable(sBadTxt.readable), /binary control/i);
});

test('durable reconciliation cleans expired pending_upload, aborts stale multipart uploads, and retries failed B2 deletes via Firestore', async () => {
  let b2DeleteShouldFail = true;
  const b2Objects = new Map([
    ['users/uid_alice/medical-records/rec_expired/abandoned.pdf', true],
    ['users/uid_alice/medical-records/rec_del_retry/report.pdf', true]
  ]);
  const multipartUploads = [
    {
      key: 'users/uid_alice/medical-records/rec_expired/part.pdf',
      uploadId: 'up_stale_99',
      initiated: '2026-12-17T08:00:00.000Z'
    }
  ];

  // Build Firestore durable state directly (NO Redis dependency!)
  const nowMs = Date.parse('2026-12-17T12:00:00.000Z');
  const records = new Map([
    [
      'rec_expired',
      {
        id: 'rec_expired',
        userId: 'uid_alice',
        status: 'pending_upload',
        storagePath: 'users/uid_alice/medical-records/rec_expired/abandoned.pdf',
        uploadExpiresAt: '2026-12-17T11:00:00.000Z', // expired 1 hour ago
        updateTime: 't1'
      }
    ],
    [
      'rec_active_pending',
      {
        id: 'rec_active_pending',
        userId: 'uid_alice',
        status: 'pending_upload',
        storagePath: 'users/uid_alice/medical-records/rec_active_pending/active.pdf',
        uploadExpiresAt: '2026-12-17T12:25:00.000Z', // NOT expired yet -> untouched!
        updateTime: 't2'
      }
    ],
    [
      'rec_del_retry',
      {
        id: 'rec_del_retry',
        userId: 'uid_alice',
        status: 'deleting',
        storagePath: 'users/uid_alice/medical-records/rec_del_retry/report.pdf',
        storageDeleted: false,
        linkedCleanupDone: false,
        deleteAttempts: 0,
        updateTime: 't3'
      }
    ]
  ]);

  const timelineDocs = [
    { id: 'tl_a', name: 'timeline/tl_a', userId: 'uid_alice', attachedRecordId: 'rec_del_retry' }
  ];

  const fakeFirestore = {
    async queryRecordsForReconciliation() {
      const vals = [...records.values()];
      return {
        pendingUploads: vals.filter(r => r.status === 'pending_upload'),
        deletingRecords: vals.filter(r => r.status === 'deleting')
      };
    },
    async cleanupLinkedFirestoreDocuments({ recordId, uid }) {
      const before = timelineDocs.length;
      for (let i = timelineDocs.length - 1; i >= 0; i--) {
        if (timelineDocs[i].userId === uid && timelineDocs[i].attachedRecordId === recordId) {
          timelineDocs.splice(i, 1);
        }
      }
      return { deletedCount: before - timelineDocs.length, hasMore: false };
    },
    async patchDocument(_col, id, data) {
      const next = { ...records.get(id), ...data, updateTime: `${records.get(id).updateTime}_next` };
      records.set(id, next);
      return next;
    },
    async deleteDocument(_col, id, { precondition } = {}) {
      const existing = records.get(id);
      if (precondition?.updateTime && existing.updateTime !== precondition.updateTime) {
        throw Object.assign(new Error('Conflict'), { status: 409 });
      }
      records.delete(id);
    }
  };

  const b2Config = buildB2EndpointConfig({
    B2_BUCKET: 'virexa-private',
    B2_REGION: 'us-west-004',
    B2_KEY_ID: 'k',
    B2_APPLICATION_KEY: 's'
  });

  const mockFetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = (init.method || 'GET').toUpperCase();
    const key = decodeURIComponent(u.pathname.replace('/virexa-private/', ''));
    if (u.searchParams.has('uploads')) {
      const prefix = u.searchParams.get('prefix') || '';
      const matched = multipartUploads.filter(m => m.key.startsWith(prefix));
      return new Response(
        `<ListMultipartUploadsResult>${matched
          .map(m => `<Upload><Key>${m.key}</Key><UploadId>${m.uploadId}</UploadId><Initiated>${m.initiated}</Initiated></Upload>`)
          .join('')}</ListMultipartUploadsResult>`,
        { status: 200 }
      );
    }
    if (method === 'DELETE' && u.searchParams.has('uploadId')) {
      const idx = multipartUploads.findIndex(m => m.key === key && m.uploadId === u.searchParams.get('uploadId'));
      if (idx >= 0) multipartUploads.splice(idx, 1);
      return new Response(null, { status: 204 });
    }
    if (method === 'HEAD') {
      return b2Objects.has(key) ? new Response(null, { status: 200, headers: { 'x-amz-meta-owneruid': 'uid_alice' } }) : new Response(null, { status: 404 });
    }
    if (method === 'DELETE') {
      if (b2DeleteShouldFail) return new Response('B2 503', { status: 503 });
      b2Objects.delete(key);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };

  // Pass 1: B2 delete succeeds on expired upload (wait: disable fail for expired or test fail for both -> pass 1 fails both, deferredRetries=2, pass 2 succeeds!)
  const pass1 = await runDurableReconciliation({
    firestoreStore: fakeFirestore,
    b2Config,
    fetchImpl: mockFetch,
    now: () => nowMs
  });
  assert.equal(pass1.deferredRetries, 2);
  assert.equal(records.has('rec_del_retry'), true); // Tombstone preserved cleanly!
  assert.equal(records.get('rec_del_retry').linkedCleanupDone, true);
  assert.equal(records.get('rec_del_retry').storageDeleted, false);
  assert.equal(records.get('rec_del_retry').deleteAttempts, 1);
  assert.equal(timelineDocs.length, 0); // Linked timeline already cleaned safely
  assert.equal(records.has('rec_active_pending'), true);

  // Pass 2: B2 recovers -> Cron sweeps remaining expired pending_upload + deleting tombstone + multipart upload
  b2DeleteShouldFail = false;
  const scheduledHandler = createWorkerHandler({
    firestoreStoreFactory: () => fakeFirestore,
    fetchImpl: mockFetch,
    now: () => nowMs
  });
  const pass2 = await scheduledHandler.scheduled({}, {
    B2_BUCKET: 'virexa-private',
    B2_REGION: 'us-west-004',
    B2_KEY_ID: 'k',
    B2_APPLICATION_KEY: 's'
  });

  assert.equal(pass2.expiredPendingCleaned, 1);
  assert.equal(pass2.multipartAborted, 1);
  assert.equal(pass2.tombstonesCompleted, 1);
  assert.equal(records.has('rec_expired'), false);
  assert.equal(records.has('rec_del_retry'), false);
  assert.equal(records.has('rec_active_pending'), true);
  assert.equal(multipartUploads.length, 0);
  assert.equal(b2Objects.size, 0);
});

test('Stage 1 worker codebase contains no exposed API keys, R2 bindings, or deprecated models', () => {
  const files = fs.readdirSync(new URL('../src/', import.meta.url));
  assert.equal(files.includes('r2Storage.js'), false);
  for (const f of files) {
    const text = fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.ok(!/AIzaSy|GEMINI_API_KEY=|UPSTASH_REDIS_REST_TOKEN=/.test(text), `Secret pattern in ${f}`);
    assert.ok(!/gemini-1\.5|gemini-2\.|gemini-3\./.test(text), `Deprecated model in ${f}`);
  }

  const parsed = parseMultipartUploadsXml(
    '<ListMultipartUploadsResult><Upload><Key>users/u1/medical-records/r1/a.pdf</Key><UploadId>up1</UploadId><Initiated>2026-12-17T00:00:00Z</Initiated></Upload></ListMultipartUploadsResult>'
  );
  assert.deepEqual(parsed, [{ key: 'users/u1/medical-records/r1/a.pdf', uploadId: 'up1', initiated: '2026-12-17T00:00:00Z' }]);
});
