import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { withApi } from './helpers.js';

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
      assert.match(String(data.error), new RegExp(message));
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
  const { pool } = fakePool(() => ({ rows: [], rowCount: 1 }));
  await withApi(pool, async (call) => {
    assert.equal((await call(`${path}/3`, { method: 'DELETE' })).status, 204);
  });
});
