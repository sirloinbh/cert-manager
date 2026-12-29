import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { storageErrors, withApi } from './helpers.js';

type Query = { text: string; values?: unknown[] | undefined };

// A fake connection that records every query. `fail` makes the INSERT that contains this text throw.
function fakePool(options: { fail?: string } = {}) {
  const queries: Query[] = [];
  let connected = 0;
  let nextId = 100;
  const client = {
    query: async (text: string, values?: unknown[]) => {
      queries.push({ text, values });
      if (options.fail && text.includes(options.fail)) throw new Error('boom');
      return {
        rows: /SELECT count\(\*\)/.test(text)
          ? [{ n: 0 }] // the Level tables are empty
          : /^\s*(SELECT id|INSERT)/.test(text)
            ? text.includes('INSERT')
              ? [{ id: nextId++ }]
              : []
            : [],
      };
    },
    release: () => undefined,
  };
  const pool = {
    connect: async () => {
      connected += 1;
      return client;
    },
  } as unknown as Pool;
  return { pool, queries, connected: () => connected };
}

const stamp = '2027-01-01T00:00:00.000Z';
const goal = {
  id: 1,
  name: 'TOEIC',
  category: 'english',
  issuer: 'ETS',
  status: 'studying',
  goalText: '',
  targetScore: 900,
  targetExamDate: '2027-04-10',
  validityKind: 'months',
  validityMonths: 24,
  gradeScale: 'toeic',
  targetGrade: null,
  memo: '',
  createdAt: stamp,
  updatedAt: stamp,
};
const stage = {
  id: 5,
  certificationId: 1,
  title: 'Basics',
  position: 1,
  startDate: null,
  endDate: null,
  createdAt: stamp,
  updatedAt: stamp,
};
const task = {
  id: 9,
  stageId: 5,
  title: 'Unit 1',
  position: 1,
  dueDate: '2027-03-01',
  completedAt: null,
  createdAt: stamp,
  updatedAt: stamp,
};

const file = (tables: Record<string, unknown[]> = {}, extra: Record<string, unknown> = {}) => ({
  version: 1,
  exportedAt: stamp,
  tables: {
    certifications: [goal],
    examAttempts: [],
    studyStages: [stage],
    studyTasks: [task],
    userActions: [],
    courseCertificates: [],
    ...tables,
  },
  ...extra,
});

const path = '/api/data-transfer/import';

// A bad file is refused before any connection is taken, so nothing can have changed.
async function refused(body: unknown, message: RegExp) {
  const { pool, connected } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, { method: 'POST', body });
    assert.equal(status, 400, JSON.stringify(data));
    assert.match(String(data['error']), message);
  });
  assert.equal(connected(), 0);
}

test('a file of another version is refused', () =>
  refused(file({}, { version: 3 }), /unsupported version/));

test('a file without tables is refused', () =>
  refused({ version: 1, exportedAt: stamp }, /no tables/));

test('a row that breaks a rule of the app is refused with the same message', () =>
  refused(file({ certifications: [{ ...goal, validityMonths: null }] }), /validity months/i));

test('a date that is not YYYY-MM-DD is refused', () =>
  refused(file({ certifications: [{ ...goal, targetExamDate: '2027/04/10' }] }), /YYYY-MM-DD/));

test('a row that points at a row missing from the file is refused', async () => {
  await refused(file({ studyStages: [{ ...stage, certificationId: 99 }] }), /not in the file/);
  await refused(file({ studyTasks: [{ ...task, stageId: 99 }] }), /not in the file/);
});

test('an ID or a position used twice is refused', async () => {
  await refused(file({ certifications: [goal, goal] }), /appears twice/);
  await refused(
    file({ studyStages: [stage, { ...stage, id: 6, title: 'Other' }] }),
    /position is used twice/,
  );
});

test('a valid file is written in one transaction, parents before children', async () => {
  const { pool, queries } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, { method: 'POST', body: file() });
    assert.equal(status, 200, JSON.stringify(data));
    const result = data['result'] as Record<string, { added: number; skipped: number }>;
    assert.deepEqual(result['certifications'], { added: 1, skipped: 0 });
    assert.deepEqual(result['studyStages'], { added: 1, skipped: 0 });
    assert.deepEqual(result['studyTasks'], { added: 1, skipped: 0 });
  });
  const texts = queries.map((query) => query.text.trim());
  assert.equal(texts[0], 'BEGIN');
  // #391 Nothing is read before the lock, so a second import sees the rows of the first.
  assert.match(texts[1]!, /pg_advisory_xact_lock/);
  assert.equal(texts.at(-1), 'COMMIT');
  const order = ['INTO certifications', 'INTO study_stages', 'INTO study_tasks'].map((part) =>
    texts.findIndex((text) => text.includes(part)),
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  assert.ok(order.every((index) => index > 0));
  // The task points at the stage's new id (100 → 101), not at the file's ids.
  const insertTask = queries.find((query) => query.text.includes('INTO study_tasks'))!;
  assert.equal(insertTask.values?.[0], 101);
});

test('a database error in the middle rolls everything back and answers 500', async () => {
  const { pool, queries } = fakePool({ fail: 'INTO study_tasks' });
  await withApi(pool, async (call) => {
    const { status } = await call(path, { method: 'POST', body: file() });
    assert.equal(status, 500);
  });
  assert.equal(queries.at(-1)!.text, 'ROLLBACK');
  assert.ok(!queries.some((query) => query.text === 'COMMIT'));
});

test('a backup larger than the usual 256kb limit is accepted', async () => {
  const many = Array.from({ length: 2500 }, (_, index) => ({
    id: index + 1,
    title: `Reminder ${index}`,
    note: 'x'.repeat(100),
    linkUrl: '',
    remindFrom: '2027-03-01',
    dueDate: null,
    completedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
  }));
  assert.ok(JSON.stringify(many).length > 256 * 1024);
  const { pool } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, {
      method: 'POST',
      body: file({ certifications: [], studyStages: [], studyTasks: [], userActions: many }),
    });
    assert.equal(status, 200, JSON.stringify(data));
  });
});

const course = {
  id: 4,
  title: 'Docker Mastery',
  provider: 'Udemy',
  courseUrl: 'https://www.udemy.com/course/docker/',
  credentialUrl: '',
  completedOn: '2027-02-01',
  hours: 20,
  memo: '',
  createdAt: stamp,
  updatedAt: stamp,
};

test('a course certificate that breaks a rule of the app is refused', async () => {
  await refused(file({ courseCertificates: [{ ...course, hours: 0 }] }), /Hours must be 1 or more/);
  await refused(
    file({ courseCertificates: [{ ...course, courseUrl: 'javascript:alert(1)' }] }),
    /http or https/,
  );
  await refused(file({ courseCertificates: [course, course] }), /appears twice/);
});

test('a file exported before course certificates existed still imports', async () => {
  const { pool } = fakePool();
  const old = file();
  delete (old.tables as Record<string, unknown>)['courseCertificates'];
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, { method: 'POST', body: old });
    assert.equal(status, 200, JSON.stringify(data));
    const result = data['result'] as Record<string, { added: number; skipped: number }>;
    assert.deepEqual(result['courseCertificates'], { added: 0, skipped: 0 });
  });
});

test('a course certificate is added when its title, provider and date are new', async () => {
  const { pool, queries } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, {
      method: 'POST',
      body: file({ courseCertificates: [course] }),
    });
    assert.equal(status, 200, JSON.stringify(data));
    const result = data['result'] as Record<string, { added: number; skipped: number }>;
    assert.deepEqual(result['courseCertificates'], { added: 1, skipped: 0 });
  });
  assert.ok(queries.some((query) => /INSERT INTO course_certificates/.test(query.text)));
});

const emptyLevel = {
  version: 1,
  tables: Object.fromEntries(
    [
      'goal_settings',
      'goal_metrics',
      'level_plans',
      'level_results',
      'plan_revisions',
      'sub_goals',
      'goal_links',
    ].map((name) => [name, []]),
  ),
};

test('a broken Level section is refused before any connection is taken', async () => {
  await refused(file({}, { level: { version: 9, tables: {} } }), /version is not supported/);
  await refused(file({}, { level: { version: 1, tables: { goal_settings: 'x' } } }), /Level/);
});

test('a file without a Level section runs no Level query and answers no Level result', async () => {
  const { pool, queries } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, { method: 'POST', body: file() });
    assert.equal(status, 200, JSON.stringify(data));
    assert.equal((data['result'] as Record<string, unknown>)['level'], undefined);
  });
  assert.ok(queries.every((query) => !/goal_settings|level_plans/.test(query.text)));
});

test('a Level section is restored in the same transaction, in merge mode', async () => {
  const { pool, queries } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, {
      method: 'POST',
      body: file({}, { level: emptyLevel }),
    });
    assert.equal(status, 200, JSON.stringify(data));
    assert.equal((data['result'] as { level: { restored: boolean } }).level.restored, true);
  });
  const texts = queries.map((query) => query.text);
  const lock = texts.findIndex((text) => /LOCK TABLE goal_settings/.test(text));
  assert.ok(lock > texts.indexOf('BEGIN'));
  assert.ok(lock < texts.indexOf('COMMIT'));
});

// #283 Version 2 files carry the uploaded file beside its row.
const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
const withFile = { ...course, fileType: 'image/png', file: pngBytes.toString('base64') };

test('a course certificate file with a wrong type, content or size is refused', async () => {
  const bad = (patch: Record<string, unknown>) =>
    file({ courseCertificates: [{ ...withFile, ...patch }] }, { version: 2 });
  await refused(bad({ fileType: 'text/html' }), /PNG, JPEG or PDF/);
  await refused(bad({ file: Buffer.from('hello world').toString('base64') }), /does not match/);
  await refused(bad({ file: '' }), /The file is empty/);
  await refused(bad({ file: '***' }), /base64/);
  const big = Buffer.concat([pngBytes, Buffer.alloc(5 * 1024 * 1024)]).toString('base64');
  await refused(bad({ file: big }), /larger than 5 MB/);
});

test('a version 1 file and a version 2 file without files both import', async () => {
  for (const version of [1, 2]) {
    const { pool } = fakePool();
    await withApi(pool, async (call) => {
      const { status, data } = await call(path, {
        method: 'POST',
        body: file({ courseCertificates: [{ ...course, fileType: 'image/png' }] }, { version }),
      });
      assert.equal(status, 200, JSON.stringify(data));
      assert.deepEqual((data['result'] as { files: unknown }).files, { restored: 0, failed: [] });
    });
  }
});

test('the file of a newly added certificate goes back into storage and onto its row', async () => {
  const { memoryStorage } = await import('../src/storage.js');
  const storage = memoryStorage();
  const { pool, queries } = fakePool();
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call(path, {
        method: 'POST',
        body: file({ courseCertificates: [withFile] }, { version: 2 }),
      });
      assert.equal(status, 200, JSON.stringify(data));
      assert.deepEqual((data['result'] as { files: unknown }).files, { restored: 1, failed: [] });
    },
    { storage },
  );
  const [key] = storage.keys();
  assert.match(key!, /^course-certificates\/\d+\/[0-9a-f-]{36}$/);
  assert.deepEqual((await storage.get(key!))?.bytes, pngBytes);
  const update = queries.find((query) =>
    /UPDATE course_certificates SET file_key/.test(query.text),
  );
  assert.deepEqual(update?.values?.slice(1), [key, 'image/png']);
});

test('without file storage the record is added and the file is reported as not restored', async () => {
  const { pool } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, {
      method: 'POST',
      body: file({ courseCertificates: [withFile] }, { version: 2 }),
    });
    assert.equal(status, 200, JSON.stringify(data));
    const result = data['result'] as { courseCertificates: unknown; files: unknown };
    assert.deepEqual(result.courseCertificates, { added: 1, skipped: 0 });
    assert.deepEqual(result.files, {
      restored: 0,
      failed: [{ title: course.title, reason: 'File storage is not set up' }],
    });
  });
});

test('a failed import removes the files it already stored', async () => {
  const { memoryStorage } = await import('../src/storage.js');
  const storage = memoryStorage();
  // The Level section of this file is where the import fails, after the certificate and its file were written.
  const { pool } = fakePool({ fail: 'count(*)' });
  await withApi(
    pool,
    async (call) => {
      const { status } = await call(path, {
        method: 'POST',
        body: file({ courseCertificates: [withFile] }, { version: 2, level: emptyLevel }),
      });
      assert.equal(status, 500);
    },
    { storage },
  );
  assert.deepEqual(storage.keys(), []);
});

test('a file that storage refuses is reported and logged (#393)', async (t) => {
  const { memoryStorage } = await import('../src/storage.js');
  const storage = memoryStorage();
  storage.put = () => Promise.reject(new Error('AccessDenied'));
  const lines = storageErrors(t);
  const { pool } = fakePool();
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call(path, {
        method: 'POST',
        body: file({ courseCertificates: [withFile] }, { version: 2 }),
      });
      assert.equal(status, 200, JSON.stringify(data));
      assert.deepEqual((data['result'] as { files: unknown }).files, {
        restored: 0,
        failed: [{ title: course.title, reason: 'The file could not be saved to storage' }],
      });
    },
    { storage },
  );
  assert.equal(lines().length, 1);
  assert.equal(lines()[0]?.['event'], 'storage_write_failed');
  assert.equal(lines()[0]?.['message'], 'AccessDenied');
  assert.match(String(lines()[0]?.['key']), /^course-certificates\/\d+\//);
});

test('a file a failed import cannot remove again is logged, and the import error stays (#393)', async (t) => {
  const { memoryStorage } = await import('../src/storage.js');
  const storage = memoryStorage();
  storage.delete = () => Promise.reject(new Error('AccessDenied'));
  const lines = storageErrors(t);
  const { pool } = fakePool({ fail: 'count(*)' });
  await withApi(
    pool,
    async (call) => {
      const { status } = await call(path, {
        method: 'POST',
        body: file({ courseCertificates: [withFile] }, { version: 2, level: emptyLevel }),
      });
      assert.equal(status, 500);
    },
    { storage },
  );
  assert.deepEqual(
    lines().map((line) => [line['event'], line['key']]),
    [['storage_delete_failed', storage.keys()[0]]],
  );
});
