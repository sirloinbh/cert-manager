import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { purgeExpiredKeys } from '../src/standard/idempotency.js';
import { withApi } from './helpers.js';
import { must } from './must.js';

const url = process.env['TEST_DATABASE_URL'];

// #282 One Idempotency-Key, one record: a create sent twice after a lost answer adds one row.
// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test('a course certificate sent twice with one key is added once', { skip: !url }, async (t) => {
  const pool = new Pool({ connectionString: url });
  const mark = '#282 idempotent';
  t.after(async () => {
    await pool.query('DELETE FROM course_certificates WHERE title LIKE $1', [`${mark}%`]);
    await pool.end();
  });
  const count = async () =>
    Number(
      must(
        (
          await pool.query<{ n: string }>(
            'SELECT count(*) AS n FROM course_certificates WHERE title LIKE $1',
            [`${mark}%`],
          )
        ).rows[0],
      ).n,
    );
  const body = { title: `${mark} one`, completedOn: '2027-01-10', provider: 'Udemy', hours: 3 };

  await withApi(pool, async (call) => {
    const key = crypto.randomUUID();
    const first = await call('/api/course-certificates', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': key },
    });
    assert.equal(first.status, 201, JSON.stringify(first.data));
    const again = await call('/api/course-certificates', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': key },
    });
    assert.equal(again.status, 201);
    assert.deepEqual(again.data, first.data);
    assert.equal(again.headers.get('Idempotent-Replay'), 'true');
    assert.equal(await count(), 1);

    // The same key with another body is refused and adds nothing.
    const other = await call('/api/course-certificates', {
      method: 'POST',
      body: { ...body, title: `${mark} two` },
      headers: { 'Idempotency-Key': key },
    });
    assert.equal(other.status, 422);
    assert.equal(await count(), 1);

    // A new key adds a second record; no key behaves as before.
    const second = await call('/api/course-certificates', {
      method: 'POST',
      body: { ...body, title: `${mark} three` },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    assert.equal(second.status, 201);
    assert.equal(await count(), 2);
  });
});

// #1471 The purge deletes expired answers and keeps the live ones.
test(
  'purgeExpiredKeys deletes the expired answers and keeps the others',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const mark = `purge-test-${Date.now()}`;
    t.after(async () => {
      await pool.query('DELETE FROM idempotency_keys WHERE key LIKE $1', [`${mark}%`]);
      await pool.end();
    });
    await pool.query(
      `INSERT INTO idempotency_keys (user_id, scope, key, request_hash, status, body, expires_at)
     VALUES ('u', 'POST /x', $1, 'h', 201, '{}', now() - interval '1 hour'),
            ('u', 'POST /x', $2, 'h', 201, '{}', now() + interval '1 hour')`,
      [`${mark}-old`, `${mark}-new`],
    );
    await purgeExpiredKeys(pool);
    const { rows } = await pool.query<{ key: string }>(
      'SELECT key FROM idempotency_keys WHERE key LIKE $1',
      [`${mark}%`],
    );
    assert.deepEqual(
      rows.map((row) => row.key),
      [`${mark}-new`],
    );
  },
);
