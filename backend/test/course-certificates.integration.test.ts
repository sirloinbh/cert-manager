import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];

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
      (data['courseCertificates'] as Certificate[]).filter((item) => item.title.startsWith(mark));

    await withApi(pool, async (call) => {
      const add = async (title: string, completedOn: string) => {
        const { status, data } = await call('/api/course-certificates', {
          method: 'POST',
          body: { title, completedOn, provider: 'Udemy', hours: 12 },
        });
        assert.equal(status, 201, JSON.stringify(data));
        return (data['courseCertificate'] as Certificate).id;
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
      assert.equal((edited.data['courseCertificate'] as Certificate).hours, null);
      const got = await call(`/api/course-certificates/${older}`);
      assert.equal((got.data['courseCertificate'] as Certificate).completedOn, '2027-03-01');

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
      assert.deepEqual((restored.data['result'] as Added)['courseCertificates'], {
        added: 2,
        skipped: 0,
      });
      const again = await call('/api/data-transfer/import', { method: 'POST', body: backup });
      assert.deepEqual((again.data['result'] as Added)['courseCertificates'], {
        added: 0,
        skipped: 2,
      });
      assert.equal(mine((await call('/api/course-certificates')).data).length, 2);
    });
  },
);

// #238 Requires the same test DB (migration 015 applied).
test(
  'a file is attached, replaced, downloaded and removed with its record',
  { skip: !url },
  async (t) => {
    const { createServer } = await import('node:http');
    const { createApp } = await import('../src/app.js');
    const { listenLocally } = await import('./helpers.js');
    const { memoryStorage } = await import('../src/storage.js');
    const pool = new Pool({ connectionString: url });
    const mark = '#238 file';
    t.after(async () => {
      await pool.query('DELETE FROM course_certificates WHERE title LIKE $1', [`${mark}%`]);
      await pool.end();
    });
    const storage = memoryStorage();
    const server = createServer(createApp(pool, { storage }));
    const port = await listenLocally(server);
    t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const base = `http://127.0.0.1:${port}/api/course-certificates`;

    const created = await fetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: `${mark} one`, completedOn: '2027-03-01' }),
    });
    const id = ((await created.json()) as { courseCertificate: { id: number } }).courseCertificate
      .id;

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
    const put = (bytes: Uint8Array, type: string) =>
      fetch(`${base}/${id}/file`, {
        method: 'PUT',
        headers: { 'content-type': type },
        body: new Uint8Array(bytes),
      });
    const versionOf = async (response: Response) =>
      ((await response.json()) as { courseCertificate: { fileVersion: string | null } })
        .courseCertificate.fileVersion;
    const firstVersion = await versionOf(await put(png, 'image/png'));
    assert.match(firstVersion ?? '', /^[0-9a-f]{16}$/);
    assert.equal(
      (await put(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), 'application/pdf')).status,
      200,
    );
    assert.equal(storage.keys().length, 1);

    const listed = (await (await fetch(base)).json()) as {
      courseCertificates: { id: number; fileType: string | null; fileVersion: string | null }[];
    };
    const mine = listed.courseCertificates.find((item) => item.id === id);
    assert.equal(mine?.fileType, 'application/pdf');
    assert.notEqual(mine?.fileVersion, firstVersion, 'a replaced file has a new version (#400)');
    const download = await fetch(`${base}/${id}/file`);
    assert.equal(download.headers.get('etag'), `"${mine?.fileVersion}"`);
    assert.equal(download.headers.get('content-type'), 'application/pdf');

    const removed = await fetch(`${base}/${id}/file`, { method: 'DELETE' });
    assert.equal(await versionOf(removed), null);
    assert.equal(storage.keys().length, 0);
    assert.equal((await fetch(`${base}/${id}/file`)).status, 404);

    assert.equal((await put(png, 'image/png')).status, 200);
    assert.equal((await fetch(`${base}/${id}`, { method: 'DELETE' })).status, 204);
    assert.equal(storage.keys().length, 0);
  },
);

// #283 Requires the same test DB. The backup carries the file; a restore puts it back under a new key.
test('a backup carries a certificate file and a restore returns it', { skip: !url }, async (t) => {
  const { createServer } = await import('node:http');
  const { createApp } = await import('../src/app.js');
  const { listenLocally } = await import('./helpers.js');
  const { memoryStorage } = await import('../src/storage.js');
  const pool = new Pool({ connectionString: url });
  const mark = '#283 backup';
  t.after(async () => {
    await pool.query('DELETE FROM course_certificates WHERE title LIKE $1', [`${mark}%`]);
    await pool.end();
  });
  const storage = memoryStorage();
  const server = createServer(createApp(pool, { storage }));
  const port = await listenLocally(server);
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const api = `http://127.0.0.1:${port}/api`;

  const created = await fetch(`${api}/course-certificates`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: `${mark} one`, completedOn: '2027-03-01' }),
  });
  const id = ((await created.json()) as { courseCertificate: { id: number } }).courseCertificate.id;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 8, 9]);
  const upload = await fetch(`${api}/course-certificates/${id}/file`, {
    method: 'PUT',
    headers: { 'content-type': 'image/png' },
    body: png,
  });
  assert.equal(upload.status, 200);

  const exported = (await (await fetch(`${api}/data-transfer/export`)).json()) as {
    version: number;
    tables: { courseCertificates: { title: string; file?: string }[] };
    files: { included: number };
  };
  assert.equal(exported.version, 2);
  assert.ok(exported.files.included >= 1);
  const mine = exported.tables.courseCertificates.filter((row) => row.title.startsWith(mark));
  assert.equal(mine[0]?.file, Buffer.from(png).toString('base64'));

  assert.equal((await fetch(`${api}/course-certificates/${id}`, { method: 'DELETE' })).status, 204);
  assert.equal(storage.keys().length, 0);

  const restored = await fetch(`${api}/data-transfer/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      version: exported.version,
      exportedAt: new Date().toISOString(),
      tables: {
        certifications: [],
        examAttempts: [],
        studyStages: [],
        studyTasks: [],
        userActions: [],
        courseCertificates: mine,
      },
    }),
  });
  assert.equal(restored.status, 200);
  const { result } = (await restored.json()) as { result: { files: { restored: number } } };
  assert.equal(result.files.restored, 1);

  const listed = (await (await fetch(`${api}/course-certificates`)).json()) as {
    courseCertificates: { id: number; title: string; fileType: string | null }[];
  };
  const back = listed.courseCertificates.find((item) => item.title === `${mark} one`)!;
  assert.equal(back.fileType, 'image/png');
  const download = await fetch(`${api}/course-certificates/${back.id}/file`);
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()), png);
});
