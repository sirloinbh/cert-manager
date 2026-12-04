import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { withApi } from './helpers.js';

const url = process.env.TEST_DATABASE_URL;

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
      (
        await pool.query<{ n: string }>(
          'SELECT count(*) AS n FROM course_certificates WHERE title LIKE $1',
          [`${mark}%`],
        )
      ).rows[0].n,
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
