import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { withApi } from './helpers.js';

const url = process.env.TEST_DATABASE_URL;

type Certificate = { id: number; title: string; completedOn: string; hours: number | null };
type Added = Record<string, { added: number; skipped: number }>;

// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test(
  'a course certificate is created, listed newest first, edited, deleted, and survives a backup',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const mark = '#236 course';
    t.after(async () => {
      await pool.query('DELETE FROM course_certificates WHERE title LIKE $1', [`${mark}%`]);
      await pool.end();
    });
    const mine = (data: Record<string, unknown>) =>
      (data.courseCertificates as Certificate[]).filter((item) => item.title.startsWith(mark));

    await withApi(pool, async (call) => {
      const add = async (title: string, completedOn: string) => {
        const { status, data } = await call('/api/course-certificates', {
          method: 'POST',
          body: { title, completedOn, provider: 'Udemy', hours: 12 },
        });
        assert.equal(status, 201, JSON.stringify(data));
        return (data.courseCertificate as Certificate).id;
      };
      const older = await add(`${mark} older`, '2027-01-10');
      const newer = await add(`${mark} newer`, '2027-02-10');

      const list = await call('/api/course-certificates');
      assert.deepEqual(
        mine(list.data).map((item) => item.title),
        [`${mark} newer`, `${mark} older`],
      );

      const edited = await call(`/api/course-certificates/${older}`, {
        method: 'PUT',
        body: { title: `${mark} older`, completedOn: '2027-03-01', hours: null },
      });
      assert.equal(edited.status, 200, JSON.stringify(edited.data));
      assert.equal((edited.data.courseCertificate as Certificate).hours, null);
      const got = await call(`/api/course-certificates/${older}`);
      assert.equal((got.data.courseCertificate as Certificate).completedOn, '2027-03-01');

      // The backup holds the rows; a restore after a delete brings them back once.
      const exported = (await call('/api/data-transfer/export')).data as unknown as {
        version: number;
        exportedAt: string;
        tables: { courseCertificates: Certificate[] };
      };
      const backupRows = exported.tables.courseCertificates.filter((item) =>
        item.title.startsWith(mark),
      );
      assert.equal(backupRows.length, 2);
      const backup = {
        version: exported.version,
        exportedAt: exported.exportedAt,
        tables: {
          certifications: [],
          examAttempts: [],
          studyStages: [],
          studyTasks: [],
          userActions: [],
          courseCertificates: backupRows,
        },
      };

      for (const id of [older, newer]) {
        assert.equal(
          (await call(`/api/course-certificates/${id}`, { method: 'DELETE' })).status,
          204,
        );
      }
      assert.equal((await call(`/api/course-certificates/${older}`)).status, 404);
      assert.equal(mine((await call('/api/course-certificates')).data).length, 0);

      const restored = await call('/api/data-transfer/import', { method: 'POST', body: backup });
      assert.equal(restored.status, 200, JSON.stringify(restored.data));
      assert.deepEqual((restored.data.result as Added).courseCertificates, {
        added: 2,
        skipped: 0,
      });
      const again = await call('/api/data-transfer/import', { method: 'POST', body: backup });
      assert.deepEqual((again.data.result as Added).courseCertificates, { added: 0, skipped: 2 });
      assert.equal(mine((await call('/api/course-certificates')).data).length, 2);
    });
  },
);
