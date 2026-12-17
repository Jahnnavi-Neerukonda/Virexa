import test from 'node:test';
import assert from 'node:assert/strict';
import { runMigrationAudit, buildMigratedR2Path } from '../../scripts/migrateFirebaseStorageToR2.mjs';

test('migration audit is repeatable, avoids duplicates, and reports inaccessible Spark Storage clearly', async () => {
  const docs = [
    {
      id: 'rec_already_r2',
      data: () => ({
        userId: 'uid_alice',
        storageProvider: 'r2',
        storagePath: 'users/uid_alice/medical-records/rec_already_r2/report.pdf',
        title: 'Already R2'
      }),
      ref: { async update() { throw new Error('Should not re-migrate R2 record'); } }
    },
    {
      id: 'rec_legacy_1',
      data: () => ({
        userId: 'uid_alice',
        storagePath: 'users/uid_alice/records/170000_cbc.pdf',
        fileName: 'cbc.pdf',
        title: 'CBC Panel'
      }),
      ref: { async update(patch) { docs[1].updated = patch; } }
    }
  ];

  const fakeDb = {
    collection(name) {
      assert.equal(name, 'medical_records');
      return { async get() { return { size: docs.length, docs }; } };
    }
  };

  // Dry-run audit detects 1 legacy record and 1 R2 record
  const dryRun = await runMigrationAudit({ db: fakeDb, bucket: null, apply: false });
  assert.equal(dryRun.alreadyR2, 1);
  assert.equal(dryRun.legacyDetected, 1);
  assert.equal(dryRun.migrated, 0);

  // Apply without bucket access reports inaccessible clearly instead of faking migration
  const sparkApply = await runMigrationAudit({ db: fakeDb, bucket: null, apply: true });
  assert.equal(sparkApply.migrated, 0);
  assert.equal(sparkApply.inaccessible.length, 1);
  assert.equal(sparkApply.inaccessible[0].id, 'rec_legacy_1');

  // Apply with exported bucket succeeds, preserves doc ID & ownership, and avoids duplicates
  const fakeBucket = {
    file(path) {
      assert.equal(path, 'users/uid_alice/records/170000_cbc.pdf');
      return {
        async exists() { return [true]; },
        async download() { return [Buffer.from('%PDF-1.4\nCBC')]; },
        async getMetadata() { return [{ contentType: 'application/pdf' }]; }
      };
    }
  };

  const r2Uploaded = [];
  const fullApply = await runMigrationAudit({
    db: fakeDb,
    bucket: fakeBucket,
    uploadToR2: async (item) => {
      r2Uploaded.push(item);
      return { storagePath: buildMigratedR2Path({ id: item.recordId, userId: item.uid, fileName: item.fileName }) };
    },
    apply: true
  });
  assert.equal(fullApply.migrated, 1);
  assert.equal(r2Uploaded[0].storagePath, 'users/uid_alice/medical-records/rec_legacy_1/cbc.pdf');
  assert.equal(docs[1].updated.storageProvider, 'r2');
  assert.equal(docs[1].updated.userId, undefined); // never mutates or reassigns userId ownership
});
