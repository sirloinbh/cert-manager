import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { todaySummary } from '../src/today-summary.js';

const url = process.env['TEST_DATABASE_URL'];

// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test(
  'today_summary counts open tasks from before the day as overdue (#406)',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const created: string[] = [];
    t.after(async () => {
      await pool.query('DELETE FROM certifications WHERE id = ANY($1::bigint[])', [created]);
      await pool.end();
    });
    const insert = async (text: string, values: unknown[]) =>
      (await pool.query<{ id: string }>(`${text} RETURNING id`, values)).rows[0]!.id;
    const goal = await insert("INSERT INTO certifications (name, category) VALUES ($1, 'dev')", [
      '#406 goal',
    ]);
    created.push(goal);
    const stage = await insert(
      'INSERT INTO study_stages (certification_id, title, position) VALUES ($1, $2, 1)',
      [goal, '#406 stage'],
    );
    // Days long before any other test's rows, so only this task counts.
    await insert(
      'INSERT INTO study_tasks (stage_id, title, position, due_date) VALUES ($1, $2, 1, $3)',
      [stage, '#406 task', '1990-01-01'],
    );
    const summary = await todaySummary(pool, '1990-01-02');
    assert.equal(summary.empty, false);
    assert.equal(summary.headline, '1 overdue');
    assert.doesNotMatch(JSON.stringify(summary), /#406/, 'no name or title leaves the app');
    assert.equal((await todaySummary(pool, '1990-01-01')).headline, '0 done, 1 still due');

    await pool.query('UPDATE study_tasks SET completed_at = now() WHERE stage_id = $1', [stage]);
    assert.equal(
      (await todaySummary(pool, '1990-01-02')).empty,
      true,
      'a done task is not overdue',
    );
  },
);
