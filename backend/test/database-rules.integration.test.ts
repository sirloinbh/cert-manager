import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

const url = process.env['TEST_DATABASE_URL'];

// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test('the database refuses an invalid attempt row', { skip: !url }, async (t) => {
  const pool = new Pool({ connectionString: url });
  const goal = await pool.query<{ id: number }>(
    "INSERT INTO certifications (name, category) VALUES ('#142 rules', 'dev') RETURNING id",
  );
  const goalId = goal.rows[0]?.id;
  t.after(async () => {
    await pool.query('DELETE FROM certifications WHERE id = $1', [goalId]);
    await pool.end();
  });

  const attempt = (
    outcome: string,
    score: number | null,
    grade: string | null,
    expires: string | null,
  ) =>
    pool.query(
      `INSERT INTO exam_attempts (certification_id, exam_date, outcome, score, grade, expires_on)
         VALUES ($1, '2026-01-10', $2, $3, $4, $5)`,
      [goalId, outcome, score, grade, expires],
    );
  await assert.rejects(attempt('waiting', 700, null, null), /exam_attempts_waiting_has_no_result/);
  await assert.rejects(attempt('waiting', null, 'A', null), /exam_attempts_waiting_has_no_result/);
  await assert.rejects(
    attempt('failed', null, '', '2028-01-10'),
    /exam_attempts_expiry_needs_result/,
  );
  await attempt('waiting', null, null, null);
  await attempt('failed', 300, '', null);
  await attempt('scored', 800, 'A', '2028-01-10');
});

test('the grade CHECKs have explicit names', { skip: !url }, async (t) => {
  const pool = new Pool({ connectionString: url });
  t.after(() => pool.end());

  const names = await pool.query<{ conname: string }>(
    "SELECT conname FROM pg_constraint WHERE conrelid = 'certifications'::regclass AND contype = 'c'",
  );
  const found = names.rows.map((row) => row.conname);
  assert.ok(found.includes('certifications_grade_scale_known'), found.join(', '));
  assert.ok(found.includes('certifications_target_grade_needs_scale'), found.join(', '));
});
