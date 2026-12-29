import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { memoryStorage } from '../src/storage.js';
import { storageErrors, withApi } from './helpers.js';

type Query = { text: string; values: unknown[] };

function fakePool(answer: (query: Query) => { rows: unknown[]; rowCount?: number }) {
  const queries: Query[] = [];
  const pool = {
    query: async (text: string, values: unknown[] = []) => {
      queries.push({ text, values });
      return answer({ text, values });
    },
  } as unknown as Pool;
  return { pool, queries };
}

const row = {
  id: 3,
  title: 'Docker Mastery',
  provider: 'Udemy',
  courseUrl: 'https://www.udemy.com/course/docker/',
  credentialUrl: 'https://www.udemy.com/certificate/UC-1/',
  completedOn: '2027-02-01',
  hours: 20,
  memo: '',
  fileType: null,
  fileVersion: null,
};
const path = '/api/course-certificates';
const valid = { title: 'Docker Mastery', completedOn: '2027-02-01' };

test('the list answers the newest completion first', async () => {
  const { pool, queries } = fakePool(() => ({ rows: [row] }));
  await withApi(pool, async (call) => {
    const { status, data } = await call(path);
    assert.equal(status, 200);
    assert.deepEqual(data, { courseCertificates: [row] });
  });
  assert.match(queries[0]?.text ?? '', /ORDER BY completed_on DESC, id DESC/);
});

test('a new certificate fills omitted fields and answers 201', async () => {
  const { pool, queries } = fakePool(() => ({ rows: [row] }));
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, { method: 'POST', body: valid });
    assert.equal(status, 201);
    assert.deepEqual(data, { courseCertificate: row });
  });
  assert.deepEqual(queries[0]?.values, ['Docker Mastery', '', '', '', '2027-02-01', null, '']);
});

test('invalid certificates are a 400 with an English message and never reach the database', async () => {
  const { pool, queries } = fakePool(() => ({ rows: [] }));
  const cases: [unknown, string][] = [
    [{ completedOn: '2027-02-01' }, 'Title is required'],
    [{ ...valid, title: '   ' }, 'Title is required'],
    [{ ...valid, title: 'a'.repeat(201) }, 'Title must be 200 characters or fewer'],
    [{ ...valid, provider: 'a'.repeat(201) }, 'Provider must be 200 characters or fewer'],
    [{ title: 'Docker' }, 'Completion date must be in YYYY-MM-DD'],
    [{ ...valid, completedOn: '2027-02-30' }, 'Completion date is not a real date'],
    [{ ...valid, courseUrl: 'javascript:alert(1)' }, 'Course link must be an http or https'],
    [{ ...valid, credentialUrl: 'www.udemy.com' }, 'Certificate link must be an http or https'],
    [{ ...valid, hours: 0 }, 'Hours must be 1 or more'],
    [{ ...valid, hours: 1.5 }, 'Hours must be a whole number'],
    [{ ...valid, hours: '20' }, 'Hours must be a number'],
    [[1], 'Request body must be a JSON object'],
  ];
  await withApi(pool, async (call) => {
    for (const [body, message] of cases) {
      const { status, data } = await call(path, { method: 'POST', body });
      assert.equal(status, 400, JSON.stringify(body));
      assert.match(String(data['error']), new RegExp(message));
    }
  });
  assert.equal(queries.length, 0);
});

test('an edit replaces the whole record and a missing one is a 404', async () => {
  const { pool, queries } = fakePool(({ values }) =>
    values[0] === 3 ? { rows: [row] } : { rows: [], rowCount: 0 },
  );
  await withApi(pool, async (call) => {
    const ok = await call(`${path}/3`, { method: 'PUT', body: { ...valid, hours: 20 } });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.data, { courseCertificate: row });
    assert.deepEqual(queries[0]?.values, [3, 'Docker Mastery', '', '', '', '2027-02-01', 20, '']);

    const missing = await call(`${path}/9`, { method: 'PUT', body: valid });
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.data, { error: 'Course certificate not found' });
  });
});

test('reading, deleting and ids: missing is 404, a bad id is 400', async () => {
  const { pool } = fakePool(({ text }) =>
    text.startsWith('SELECT') ? { rows: [] } : { rows: [], rowCount: 0 },
  );
  await withApi(pool, async (call) => {
    assert.equal((await call(`${path}/9`)).status, 404);
    assert.equal((await call(`${path}/9`, { method: 'DELETE' })).status, 404);
    const bad = await call(`${path}/abc`, { method: 'DELETE' });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.data, { error: 'Invalid course certificate ID' });
  });
});

test('a delete answers 204', async () => {
  const { pool } = fakePool(() => ({ rows: [{ fileKey: null }], rowCount: 1 }));
  await withApi(pool, async (call) => {
    assert.equal((await call(`${path}/3`, { method: 'DELETE' })).status, 204);
  });
});

test('a file that a delete leaves behind is logged, and the delete still answers 204 (#393)', async (t) => {
  const lines = storageErrors(t);
  const storage = memoryStorage();
  storage.delete = () => Promise.reject(new Error('AccessDenied'));
  const { pool } = fakePool(() => ({ rows: [{ fileKey: 'k1' }], rowCount: 1 }));
  await withApi(
    pool,
    async (call) => {
      assert.equal((await call(`${path}/3`, { method: 'DELETE' })).status, 204);
    },
    { storage },
  );
  assert.deepEqual(
    lines().map((line) => [line['event'], line['key'], line['message']]),
    [['storage_delete_failed', 'k1', 'AccessDenied']],
  );
});

// #238 Files.
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const pdf = Buffer.from('%PDF-1.7 body');

const send = (port: string, id: number, type: string, bytes: Buffer, method = 'PUT') =>
  fetch(`${port}${path}/${id}/file`, {
    method,
    headers: { 'content-type': type },
    body: new Uint8Array(bytes),
  });

// withApi speaks JSON only, so the file calls go straight to a server that is started here.
async function withFiles(
  answer: (query: Query) => { rows: unknown[]; rowCount?: number },
  run: (base: string, storage: ReturnType<typeof memoryStorage>, queries: Query[]) => Promise<void>,
  options: { storage?: boolean } = {},
) {
  const { createServer } = await import('node:http');
  const { createApp } = await import('../src/app.js');
  const { listenLocally } = await import('./helpers.js');
  const { pool, queries } = fakePool(answer);
  const storage = memoryStorage();
  const server = createServer(createApp(pool, options.storage === false ? {} : { storage }));
  const port = await listenLocally(server);
  try {
    await run(`http://127.0.0.1:${port}`, storage, queries);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const withFile = { ...row, fileType: 'image/png' };

test('a PNG, JPEG or PDF is stored, the record answers its type, and the old file is replaced', async () => {
  let stored: string | null = 'course-certificates/3/old';
  await withFiles(
    ({ text, values }) => {
      if (text.startsWith('SELECT')) return { rows: [{ fileKey: stored }] };
      stored = values[1] as string;
      return { rows: [{ ...row, fileType: values[2] }] };
    },
    async (base, storage) => {
      await storage.put('course-certificates/3/old', Buffer.from('x'), 'image/png');
      for (const [type, bytes] of [
        ['image/png', png],
        ['image/jpeg', jpeg],
        ['application/pdf', pdf],
      ] as const) {
        const response = await send(base, 3, type, bytes);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { courseCertificate: { ...row, fileType: type } });
      }
      // Only the last upload is left; every replaced file was removed.
      assert.equal(storage.keys().length, 1);
      const download = await fetch(`${base}${path}/3/file`);
      assert.equal(download.status, 200);
      assert.equal(download.headers.get('content-type'), 'application/pdf');
      assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
      // Chrome and Edge open a PDF with this policy, `sandbox` included (#401).
      assert.equal(
        download.headers.get('content-security-policy'),
        "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      );
      assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdf);
    },
  );
});

test('an unchanged file answers 304 without reading storage, a replaced one is sent again (#400)', async () => {
  let current = { fileKey: 'k1', fileVersion: 'aaaa' };
  await withFiles(
    () => ({ rows: [current] }),
    async (base, storage) => {
      await storage.put('k1', png, 'image/png');
      await storage.put('k2', jpeg, 'image/jpeg');
      let reads = 0;
      const get = storage.get.bind(storage);
      storage.get = (key) => {
        reads += 1;
        return get(key);
      };
      // As a browser revalidates; without the second header Node's fetch adds no-cache.
      const load = (version?: string) =>
        fetch(`${base}${path}/3/file`, {
          headers: version ? { 'if-none-match': version, 'cache-control': 'max-age=0' } : {},
        });
      const first = await load();
      assert.equal(first.headers.get('etag'), '"aaaa"');
      assert.equal(reads, 1);

      const again = await load('"aaaa"');
      assert.equal(again.status, 304);
      assert.equal(again.headers.get('cache-control'), 'private, max-age=0, must-revalidate');
      assert.equal(reads, 1, 'a 304 does not read storage');

      current = { fileKey: 'k2', fileVersion: 'bbbb' };
      const replaced = await load('"aaaa"');
      assert.equal(replaced.status, 200);
      assert.equal(replaced.headers.get('etag'), '"bbbb"');
      assert.deepEqual(Buffer.from(await replaced.arrayBuffer()), jpeg);
    },
  );
});

test('an answer without the file does not carry its version (#400)', async () => {
  await withFiles(
    () => ({ rows: [{ fileKey: 'gone', fileVersion: 'aaaa' }] }),
    async (base, storage) => {
      const missing = await fetch(`${base}${path}/3/file`);
      assert.equal(missing.status, 404);
      assert.notEqual(missing.headers.get('etag'), '"aaaa"');
      storage.get = () => Promise.reject(new Error('storage is down'));
      const failed = await fetch(`${base}${path}/3/file`);
      assert.equal(failed.status, 500);
      assert.notEqual(failed.headers.get('etag'), '"aaaa"');
    },
  );
});

test('a file of another type, over the limit, empty or not what it says is refused', async () => {
  await withFiles(
    () => ({ rows: [{ fileKey: null }] }),
    async (base, storage, queries) => {
      const gif = await send(base, 3, 'image/gif', Buffer.from('GIF89a'));
      assert.equal(gif.status, 415);
      assert.deepEqual(await gif.json(), { error: 'The file must be a PNG, JPEG or PDF' });

      const big = await send(
        base,
        3,
        'image/png',
        Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]),
      );
      assert.equal(big.status, 413);

      const empty = await send(base, 3, 'image/png', Buffer.alloc(0));
      assert.equal(empty.status, 400);

      const disguised = await send(base, 3, 'image/png', Buffer.from('<script>alert(1)</script>'));
      assert.equal(disguised.status, 400);
      assert.deepEqual(await disguised.json(), {
        error: 'The file content does not match its type',
      });

      assert.equal(storage.keys().length, 0);
      assert.equal(queries.length, 0);
    },
  );
});

test('the file of a missing record is a 404 and nothing is stored', async () => {
  await withFiles(
    () => ({ rows: [] }),
    async (base, storage) => {
      assert.equal((await send(base, 9, 'image/png', png)).status, 404);
      assert.equal((await fetch(`${base}${path}/9/file`)).status, 404);
      assert.equal(storage.keys().length, 0);
    },
  );
});

test('a record without a file answers 404 on download', async () => {
  await withFiles(
    () => ({ rows: [{ fileKey: null }] }),
    async (base) => {
      const response = await fetch(`${base}${path}/3/file`);
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), { error: 'This course certificate has no file' });
    },
  );
});

test('removing the file clears the record and deletes the object', async () => {
  await withFiles(
    ({ text }) => (text.startsWith('SELECT') ? { rows: [{ fileKey: 'k1' }] } : { rows: [row] }),
    async (base, storage, queries) => {
      await storage.put('k1', png, 'image/png');
      const response = await fetch(`${base}${path}/3/file`, { method: 'DELETE' });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { courseCertificate: row });
      assert.equal(storage.keys().length, 0);
      assert.match(queries[1]?.text ?? '', /file_key = NULL, file_type = NULL/);
    },
  );
});

test('deleting a record deletes its file', async () => {
  await withFiles(
    () => ({ rows: [{ fileKey: 'k1' }], rowCount: 1 }),
    async (base, storage) => {
      await storage.put('k1', png, 'image/png');
      assert.equal((await fetch(`${base}${path}/3`, { method: 'DELETE' })).status, 204);
      assert.equal(storage.keys().length, 0);
    },
  );
});

test('without file storage the file calls answer 503 and the rest keeps working', async () => {
  await withFiles(
    () => ({ rows: [withFile], rowCount: 1 }),
    async (base) => {
      const upload = await send(base, 3, 'image/png', png);
      assert.equal(upload.status, 503);
      assert.deepEqual(await upload.json(), { error: 'File storage is not set up' });
      assert.equal((await fetch(`${base}${path}/3/file`)).status, 503);
      assert.equal((await fetch(`${base}${path}`)).status, 200);
      assert.equal((await fetch(`${base}${path}/3`, { method: 'DELETE' })).status, 204);
    },
    { storage: false },
  );
});
