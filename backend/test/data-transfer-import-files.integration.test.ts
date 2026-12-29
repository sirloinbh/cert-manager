import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';

import { Pool } from 'pg';

import { memoryStorage, type ObjectStorage } from '../src/storage.js';
import { storageErrors, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = { skip: !url };

// #394 A file that could not be stored during an import comes back with the next import, and a file that exists is
// never replaced or deleted.

const mark = '#394 files';
const stamps = { createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z' };
const backupBytes = Buffer.from('%PDF-1.7 from the backup');
const ownBytes = Buffer.from('%PDF-1.7 uploaded by the owner');
const backup = {
  version: 2,
  exportedAt: stamps.createdAt,
  tables: {
    certifications: [],
    examAttempts: [],
    studyStages: [],
    studyTasks: [],
    userActions: [],
    courseCertificates: [
      {
        id: 1,
        title: mark,
        provider: 'Udemy',
        courseUrl: '',
        credentialUrl: '',
        completedOn: '2027-02-01',
        hours: null,
        memo: '',
        fileType: 'application/pdf',
        file: backupBytes.toString('base64'),
        ...stamps,
      },
    ],
  },
};

async function cleanPool(t: TestContext) {
  const pool = new Pool({ connectionString: url });
  const clean = () => pool.query('DELETE FROM course_certificates WHERE title = $1', [mark]);
  t.after(async () => {
    await clean();
    await pool.end();
  });
  await clean();
  return pool;
}

const restore = async (pool: Pool, storage: ObjectStorage) => {
  let result: Record<string, unknown> = {};
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/data-transfer/import', {
        method: 'POST',
        body: backup,
      });
      assert.equal(status, 200, JSON.stringify(data));
      result = data['result'] as Record<string, unknown>;
    },
    { storage },
  );
  return { certificates: result['courseCertificates'], files: result['files'] };
};

const row = async (pool: Pool) => {
  const { rows } = await pool.query<{ id: number; file_key: string | null; file_type: string }>(
    'SELECT id, file_key, file_type FROM course_certificates WHERE title = $1',
    [mark],
  );
  assert.equal(rows.length, 1);
  return rows[0]!;
};

const added = { added: 1, skipped: 0 };
const skipped = { added: 0, skipped: 1 };
const none = { restored: 0, failed: [] };

test('a second import restores the file that the first could not store', skip, async (t) => {
  storageErrors(t);
  const pool = await cleanPool(t);
  const storage = memoryStorage();
  const broken = { ...storage, put: () => Promise.reject(new Error('AccessDenied')) };

  assert.deepEqual(await restore(pool, broken), {
    certificates: added,
    files: {
      restored: 0,
      failed: [{ title: mark, reason: 'The file could not be saved to storage' }],
    },
  });
  assert.equal((await row(pool)).file_key, null);

  assert.deepEqual(await restore(pool, storage), {
    certificates: skipped,
    files: { restored: 1, failed: [] },
  });
  const { file_key: key, file_type: type } = await row(pool);
  assert.equal(type, 'application/pdf');
  assert.deepEqual(storage.keys(), [key]);
  assert.deepEqual((await storage.get(key!))?.bytes, backupBytes);

  // A third import finds the file and leaves it alone.
  assert.deepEqual(await restore(pool, storage), { certificates: skipped, files: none });
  assert.equal((await row(pool)).file_key, key);
  assert.deepEqual(storage.keys(), [key]);
});

test('an import keeps a different file that the certificate already has', skip, async (t) => {
  const pool = await cleanPool(t);
  const storage = memoryStorage();
  await restore(pool, storage);
  const { id, file_key: first } = await row(pool);
  await storage.delete(first!);
  await storage.put('own', ownBytes, 'application/pdf');
  await pool.query("UPDATE course_certificates SET file_key = 'own' WHERE id = $1", [id]);

  assert.deepEqual(await restore(pool, storage), { certificates: skipped, files: none });
  assert.equal((await row(pool)).file_key, 'own');
  assert.deepEqual(storage.keys(), ['own']);
  assert.deepEqual((await storage.get('own'))?.bytes, ownBytes);
});

test('a file uploaded while the import stores its own copy stays', skip, async (t) => {
  storageErrors(t);
  const pool = await cleanPool(t);
  const storage = memoryStorage();
  await restore(pool, { ...storage, put: () => Promise.reject(new Error('AccessDenied')) });
  await storage.put('own', ownBytes, 'application/pdf');

  const racing = {
    ...storage,
    put: async (...args: Parameters<typeof storage.put>) => {
      await storage.put(...args);
      await pool.query(
        "UPDATE course_certificates SET file_key = 'own', file_type = 'application/pdf' WHERE title = $1",
        [mark],
      );
    },
  };
  assert.deepEqual(await restore(pool, racing), { certificates: skipped, files: none });
  assert.equal((await row(pool)).file_key, 'own');
  // Only the import's own copy was removed.
  assert.deepEqual(storage.keys(), ['own']);
});
