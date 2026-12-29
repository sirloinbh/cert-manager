import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { exportTables, exportVersion, toCsv } from '../src/data-transfer.js';
import { listenLocally, storageErrors, withApi } from './helpers.js';

type Query = { text: string };

// One fake connection: each table's SELECT answers the rows given for its name.
function fakePool(rows: Record<string, Record<string, unknown>[]>) {
  const queries: Query[] = [];
  let released = 0;
  const client = {
    query: async (text: string) => {
      queries.push({ text });
      const table = exportTables.find((item) => item.select === text);
      return { rows: table ? (rows[table.name] ?? []) : [] };
    },
    release: () => {
      released += 1;
    },
  };
  const pool = { connect: async () => client } as unknown as Pool;
  return { pool, queries, released: () => released };
}

const today = () => '2027-03-08';

const goal = {
  id: 1,
  name: 'TOEIC, "Speaking"',
  category: 'english',
  issuer: '',
  status: 'studying',
  goalText: '=SUM(A1)',
  targetScore: 900,
  targetExamDate: '2027-04-10',
  validityKind: 'months',
  validityMonths: 24,
  gradeScale: 'toeic',
  targetGrade: null,
  memo: '첫 줄\n둘째 줄',
  createdAt: new Date('2027-01-01T00:00:00Z'),
  updatedAt: new Date('2027-01-02T00:00:00Z'),
};

test('the export has a version, the export time and every included table', async () => {
  const { pool, queries, released } = fakePool({ certifications: [goal] });
  await withApi(
    pool,
    async (call) => {
      const { status, data, headers } = await call('/api/data-transfer/export');
      assert.equal(status, 200);
      assert.equal(data['version'], exportVersion);
      assert.match(String(data['exportedAt']), /^\d{4}-\d{2}-\d{2}T/);
      const tables = data['tables'] as Record<string, unknown[]>;
      assert.deepEqual(Object.keys(tables), [
        'certifications',
        'examAttempts',
        'studyStages',
        'studyTasks',
        'userActions',
        'courseCertificates',
      ]);
      // The Level section is always there (empty when the Level menu is unused).
      assert.equal((data['level'] as { version: number }).version, 1);
      assert.equal(tables['certifications']?.length, 1);
      assert.equal((tables['certifications']?.[0] as typeof goal).targetExamDate, '2027-04-10');
      assert.match(headers.get('content-disposition') ?? '', /cert-manager-2027-03-08\.json/);
    },
    { today },
  );
  // One read-only snapshot, always ended, and the connection goes back to the pool.
  assert.match(queries[0]!.text, /READ ONLY/);
  assert.equal(queries.at(-1)!.text, 'ROLLBACK');
  assert.equal(released(), 1);
  assert.ok(queries.every((query) => !/\b(INSERT|UPDATE|DELETE)\b/i.test(query.text)));
});

// withApi parses JSON, so a CSV answer needs its own server.
async function getText(pool: Pool, path: string) {
  const server = createServer(createApp(pool, { today }));
  const port = await listenLocally(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`);
    // text() drops a leading BOM, so keep the bytes and decode without stripping it.
    const bytes = new Uint8Array(await response.arrayBuffer());
    return { response, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('a CSV file holds one table with a header row', async () => {
  const { pool } = fakePool({ certifications: [goal] });
  const { response, text } = await getText(pool, '/api/data-transfer/export/certifications');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/csv/);
  assert.match(
    response.headers.get('content-disposition') ?? '',
    /cert-manager-certifications-2027-03-08\.csv/,
  );
  assert.equal(text.split('\r\n')[0], `\uFEFF${exportTables[0]!.columns.join(',')}`);
});

test('toCsv quotes commas, quotes and line breaks and keeps formulas as text', () => {
  const table = exportTables[0]!;
  const csv = toCsv(table, [goal]);
  assert.ok(csv.startsWith('﻿id,name,category,'));
  const [header, row] = csv.slice(1).split('\r\n');
  assert.equal(header, table.columns.join(','));
  assert.ok(
    row!.startsWith('1,"TOEIC, ""Speaking""",english,,studying,\'=SUM(A1),900,2027-04-10,'),
  );
  assert.ok(row!.includes('"첫 줄\n둘째 줄"'));
  assert.ok(row!.endsWith('2027-01-02T00:00:00.000Z'));
  assert.ok(csv.endsWith('\r\n'));
});

test('an unknown table answers 404 with an English message', async () => {
  const { pool } = fakePool({});
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/data-transfer/export/words');
    assert.equal(status, 404);
    assert.equal(typeof data['error'], 'string');
  });
});

// #283 The uploaded course certificate files travel in the JSON export.
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const certificate = (id: number, fileKey: string | null) => ({
  id,
  title: `Course ${id}`,
  provider: '',
  courseUrl: '',
  credentialUrl: '',
  completedOn: '2027-02-01',
  hours: null,
  memo: '',
  fileType: fileKey ? 'image/png' : null,
  fileKey,
  createdAt: new Date('2027-01-01T00:00:00Z'),
  updatedAt: new Date('2027-01-01T00:00:00Z'),
});

test('the JSON export carries each file as base64 and lists the ones it could not read', async () => {
  const { memoryStorage } = await import('../src/storage.js');
  const storage = memoryStorage();
  await storage.put('k1', png, 'image/png');
  const { pool } = fakePool({
    courseCertificates: [certificate(1, 'k1'), certificate(2, 'gone'), certificate(3, null)],
  });
  await withApi(
    pool,
    async (call) => {
      const { data } = await call('/api/data-transfer/export');
      const rows = (data['tables'] as Record<string, Record<string, unknown>[]>)[
        'courseCertificates'
      ]!;
      assert.equal(rows[0]!['file'], png.toString('base64'));
      assert.equal(rows[0]!['fileType'], 'image/png');
      assert.ok(
        rows.every((row) => !('fileKey' in row)),
        'the storage key never leaves',
      );
      assert.equal(rows[1]!['file'], undefined);
      assert.equal(rows[2]!['file'], undefined);
      assert.deepEqual(data['files'], {
        included: 1,
        missing: [{ id: 2, title: 'Course 2', reason: 'The file is not in storage' }],
      });
    },
    { today, storage },
  );
});

test('without file storage every file is listed as missing instead of failing the export', async () => {
  const { pool } = fakePool({ courseCertificates: [certificate(1, 'k1')] });
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/data-transfer/export');
      assert.equal(status, 200);
      assert.deepEqual(data['files'], {
        included: 0,
        missing: [{ id: 1, title: 'Course 1', reason: 'File storage is not set up' }],
      });
    },
    { today },
  );
});

test('a storage error on one file leaves that file out, keeps the rest and is logged', async (t) => {
  const lines = storageErrors(t);
  const { memoryStorage } = await import('../src/storage.js');
  const storage = memoryStorage();
  await storage.put('k2', png, 'image/png');
  const broken = {
    ...storage,
    get: (key: string) => (key === 'k1' ? Promise.reject(new Error('boom')) : storage.get(key)),
  };
  const { pool } = fakePool({
    courseCertificates: [certificate(1, 'k1'), certificate(2, 'k2')],
  });
  await withApi(
    pool,
    async (call) => {
      const { data } = await call('/api/data-transfer/export');
      assert.deepEqual(data['files'], {
        included: 1,
        missing: [{ id: 1, title: 'Course 1', reason: 'The file could not be read from storage' }],
      });
    },
    { today, storage: broken },
  );
  assert.deepEqual(lines(), [
    { level: 'error', event: 'storage_read_failed', key: 'k1', name: 'Error', message: 'boom' },
  ]);
});

test('the CSV export does not read the files', async () => {
  const { memoryStorage } = await import('../src/storage.js');
  const storage = memoryStorage();
  let reads = 0;
  const counting = { ...storage, get: (key: string) => (reads++, storage.get(key)) };
  const { pool } = fakePool({ courseCertificates: [certificate(1, 'k1')] });
  const server = createServer(createApp(pool, { today, storage: counting }));
  const port = await listenLocally(server);
  try {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/data-transfer/export/courseCertificates`,
    );
    const text = await response.text();
    assert.match(text.split('\r\n')[0]!, /fileType/);
    assert.doesNotMatch(text, /fileKey|k1/);
    assert.equal(reads, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
