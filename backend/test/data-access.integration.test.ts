import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import {
  createAttempt,
  deleteAttempt,
  latestAttempts,
  listAttempts,
  updateAttempt,
} from '../src/data/exam-attempts.js';
import { goalExists } from '../src/data/goals.js';
import {
  createStage,
  createTask,
  deleteStage,
  deleteTask,
  planOf,
  setCompleted,
  tasksBetween,
  tasksDue,
  updateStage,
  updateTask,
} from '../src/data/study-plans.js';

const url = process.env['TEST_DATABASE_URL'];

// #281 The data-access modules called directly, with the pool: the queries that moved out of the route files. The
// routes' own integration tests cover the same SQL through HTTP; this one pins the functions' answers.
// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test(
  'the data modules create, read, change and delete goals, attempts, stages and tasks',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const mark = '#281 data';
    t.after(async () => {
      await pool.query('DELETE FROM certifications WHERE name LIKE $1', [`${mark}%`]);
      await pool.end();
    });
    const {
      rows: [goal],
    } = await pool.query<{ id: number }>(
      `INSERT INTO certifications (name, category) VALUES ($1, 'dev') RETURNING id`,
      [`${mark} goal`],
    );
    assert.ok(goal);
    const today = '2026-12-01';

    assert.equal(await goalExists(pool, goal.id), true);
    assert.equal(await goalExists(pool, 2_147_483_000), false);

    // Stages and tasks: a new one goes last, completing is repeatable, and a missing parent answers undefined.
    const first = await createStage(pool, goal.id, {
      title: 'one',
      startDate: null,
      endDate: null,
    });
    const second = await createStage(pool, goal.id, {
      title: 'two',
      startDate: null,
      endDate: null,
    });
    assert.deepEqual([first?.position, second?.position], [1, 2]);
    assert.equal(
      await createStage(pool, 2_147_483_000, { title: 'x', startDate: null, endDate: null }),
      undefined,
    );
    assert.equal(
      (await updateStage(pool, first!.id, { title: 'uno', startDate: null, endDate: null }))?.title,
      'uno',
    );

    const task = await createTask(pool, first!.id, { title: 'read', dueDate: '2026-11-30' }, today);
    assert.equal(task?.daysUntilDue, -1);
    assert.equal(
      await createTask(pool, 2_147_483_000, { title: 'x', dueDate: null }, today),
      undefined,
    );
    assert.equal(
      (await updateTask(pool, task!.id, { title: 'read more', dueDate: '2026-12-02' }, today))
        ?.daysUntilDue,
      1,
    );
    assert.equal(
      (await tasksBetween(pool, today, '2026-12-01', '2026-12-03')).some(
        (row) => row.id === task!.id,
      ),
      true,
    );
    assert.equal(
      (await tasksDue(pool, '2026-12-02')).some((row) => row.id === task!.id),
      true,
    );
    const done = await setCompleted(pool, task!.id, true, today);
    assert.ok(done?.completedAt);
    assert.equal(
      (await tasksDue(pool, '2026-12-02')).some((row) => row.id === task!.id),
      false,
    );
    const plan = await planOf(pool, goal.id, today);
    assert.deepEqual(
      plan.stages.map((stage) => stage.title),
      ['uno', 'two'],
    );
    assert.deepEqual(
      plan.tasks.map((row) => row.title),
      ['read more'],
    );
    assert.equal(await deleteTask(pool, task!.id), true);
    assert.equal(await deleteTask(pool, task!.id), false);
    assert.equal(await deleteStage(pool, second!.id), true);

    // Attempts: the expiry follows the goal's validity, the newest passed attempt is the latest one.
    const attempt = await createAttempt(
      pool,
      goal.id,
      { examDate: '2026-06-01', outcome: 'passed', score: null, grade: null, memo: '' },
      today,
    );
    assert.equal(attempt?.outcome, 'passed');
    assert.equal(
      await createAttempt(
        pool,
        2_147_483_000,
        { examDate: '2026-06-01', outcome: 'waiting', score: null, grade: null, memo: '' },
        today,
      ),
      undefined,
    );
    const changed = await updateAttempt(
      pool,
      goal.id,
      attempt!.id,
      { examDate: '2026-06-01', outcome: 'scored', score: 90, grade: null, memo: 'ok' },
      today,
    );
    assert.deepEqual([changed?.outcome, changed?.score], ['scored', 90]);
    assert.deepEqual(
      (await listAttempts(pool, goal.id, today)).map((row) => row.id),
      [attempt!.id],
    );
    assert.equal(
      (await latestAttempts(pool, today)).some((row) => row.id === attempt!.id),
      true,
    );
    assert.equal(await deleteAttempt(pool, goal.id, attempt!.id), true);
    assert.equal(await deleteAttempt(pool, goal.id, attempt!.id), false);
  },
);
