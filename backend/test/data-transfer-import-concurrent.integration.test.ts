import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

import { Pool } from 'pg';

import { memoryStorage } from '../src/storage.js';
import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];

// #391 A retry can start while the first import is still running, so two imports of one file must not add it twice.

const mark = '#391 concurrent';
const stamps = { createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z' };
const backup = {
  version: 2,
  exportedAt: stamps.createdAt,
  tables: {
    certifications: [],
    examAttempts: [],
    studyStages: [],
    studyTasks: [],
    userActions: [
      {
        id: 1,
        title: mark,
        note: '',
        linkUrl: '',
        remindFrom: '2027-03-01',
        dueDate: null,
        completedAt: null,
        ...stamps,
      },
    ],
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
        file: Buffer.from('%PDF-1.7 test').toString('base64'),
        ...stamps,
      },
    ],
  },
};

test(
  'two imports of the same file at the same time add each row once',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const clean = async () => {
      await pool.query('DELETE FROM user_actions WHERE title = $1', [mark]);
      await pool.query('DELETE FROM course_certificates WHERE title = $1', [mark]);
    };
    t.after(async () => {
      await clean();
      await pool.end();
    });
    await clean();

    // The first import stops in the middle of its transaction (while it saves the file) until the second one waits for
    // the lock. Without the lock nothing ever waits, so it goes on after the limit and both add the rows.
    const secondWaits = async () => {
      for (let tries = 0; tries < 60; tries++) {
        const { rows } = await pool.query(
          `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
         AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
        );
        if (rows.length > 0) return true;
        await wait(50);
      }
      return false;
    };
    const storage = memoryStorage();
    let isSaving = () => {};
    const saving = new Promise<void>((resolve) => {
      isSaving = resolve;
    });
    let waited = false;
    const slowStorage = {
      ...storage,
      put: async (...args: Parameters<typeof storage.put>) => {
        isSaving();
        waited = await secondWaits();
        await storage.put(...args);
      },
    };

    await withApi(
      pool,
      async (call) => {
        const restore = () => call('/api/data-transfer/import', { method: 'POST', body: backup });
        const first = restore();
        // An answer before the file is saved is a refusal; the check below then shows it.
        await Promise.race([saving, first]);
        const answers = await Promise.all([first, restore()]);

        const counts = answers.map(({ status, data }) => {
          assert.equal(status, 200, JSON.stringify(data));
          const result = data['result'] as Record<string, unknown>;
          return [result['userActions'], result['courseCertificates']];
        });
        const added = { added: 1, skipped: 0 };
        const skipped = { added: 0, skipped: 1 };
        assert.deepEqual(counts, [
          [added, added],
          [skipped, skipped],
        ]);
        assert.equal(waited, true);
        for (const table of ['user_actions', 'course_certificates']) {
          const { rows } = await pool.query(`SELECT id FROM ${table} WHERE title = $1`, [mark]);
          assert.equal(rows.length, 1, table);
        }
        assert.equal(storage.keys().length, 1);
      },
      { storage: slowStorage },
    );
  },
);
