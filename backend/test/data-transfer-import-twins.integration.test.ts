import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = { skip: !url };

// #390 Rows that share a natural key are valid data, so a restore must bring every one of them back.

const mark = '#390 twins';
const stamp = (second: number) => `2027-01-01T00:00:0${second}.000Z`;
const stamps = (second: number) => ({ createdAt: stamp(second), updatedAt: stamp(second) });

const goal = (id: number, memo: string) => ({
  id,
  name: mark,
  category: 'dev',
  issuer: 'Me',
  status: 'studying',
  goalText: '',
  targetScore: null,
  targetExamDate: null,
  validityKind: 'unknown',
  validityMonths: null,
  gradeScale: 'none',
  targetGrade: null,
  memo,
  ...stamps(id),
});
const attempt = (id: number, memo: string) => ({
  id,
  certificationId: 1,
  examDate: '2027-05-01',
  outcome: 'waiting',
  score: null,
  grade: null,
  expiresOn: null,
  memo,
  ...stamps(id),
});
const stage = (id: number, position: number) => ({
  id,
  certificationId: 1,
  title: 'Review',
  position,
  startDate: null,
  endDate: null,
  ...stamps(id),
});
const task = (id: number, stageId: number, position: number, dueDate: string) => ({
  id,
  stageId,
  title: 'Mock exam',
  position,
  dueDate,
  completedAt: null,
  ...stamps(id),
});
const action = (id: number, note: string) => ({
  id,
  title: mark,
  note,
  linkUrl: '',
  remindFrom: '2027-03-01',
  dueDate: null,
  completedAt: null,
  ...stamps(id),
});
const course = (id: number, memo: string) => ({
  id,
  title: mark,
  provider: 'Udemy',
  courseUrl: '',
  credentialUrl: '',
  completedOn: '2027-02-01',
  hours: null,
  memo,
  ...stamps(id),
});

// Every table holds twins. The stages were reordered after they were made: the older one is second.
const backup = {
  version: 1,
  exportedAt: stamp(9),
  tables: {
    certifications: [goal(1, 'first'), goal(2, 'second')],
    examAttempts: [attempt(1, 'morning'), attempt(2, 'afternoon')],
    studyStages: [stage(1, 2), stage(2, 1)],
    studyTasks: [
      task(1, 1, 1, '2027-04-01'),
      task(2, 1, 2, '2027-04-02'),
      task(3, 2, 1, '2027-04-03'),
    ],
    userActions: [action(1, 'first'), action(2, 'second')],
    courseCertificates: [course(1, 'first'), course(2, 'second')],
  },
};
const tables = Object.keys(backup.tables) as (keyof typeof backup.tables)[];
type Result = Record<string, { added: number; skipped: number }>;

async function withTwins(
  t: { after: (run: () => Promise<void>) => void },
  run: (pool: Pool, restore: () => Promise<Record<string, [number, number]>>) => Promise<void>,
) {
  const pool = new Pool({ connectionString: url });
  const clean = async () => {
    await pool.query('DELETE FROM certifications WHERE name = $1', [mark]);
    await pool.query('DELETE FROM user_actions WHERE title = $1', [mark]);
    await pool.query('DELETE FROM course_certificates WHERE title = $1', [mark]);
  };
  t.after(async () => {
    await clean();
    await pool.end();
  });
  await clean();
  await withApi(pool, (call) =>
    run(pool, async () => {
      const { status, data } = await call('/api/data-transfer/import', {
        method: 'POST',
        body: backup,
      });
      assert.equal(status, 200, JSON.stringify(data));
      const result = data['result'] as Result;
      return Object.fromEntries(
        tables.map((name) => [name, [result[name]!.added, result[name]!.skipped]]),
      );
    }),
  );
}

const column = async (pool: Pool, text: string) =>
  (await pool.query<{ value: string }>(text, [mark])).rows.map((row) => row.value);
const memos = (pool: Pool) =>
  column(
    pool,
    `SELECT a.memo AS value FROM exam_attempts a JOIN certifications c ON c.id = a.certification_id
     WHERE c.name = $1 ORDER BY a.created_at`,
  );
const plan = (pool: Pool) =>
  column(
    pool,
    `SELECT s.position || '/' || t.position || ' ' || t.due_date AS value
     FROM study_tasks t JOIN study_stages s ON s.id = t.stage_id
     JOIN certifications c ON c.id = s.certification_id WHERE c.name = $1
     ORDER BY s.position, t.position`,
  );
const fullPlan = ['1/1 2027-04-03', '2/1 2027-04-01', '2/2 2027-04-02'];

const allAdded = {
  certifications: [2, 0],
  examAttempts: [2, 0],
  studyStages: [2, 0],
  studyTasks: [3, 0],
  userActions: [2, 0],
  courseCertificates: [2, 0],
};
const allSkipped = Object.fromEntries(
  Object.entries(allAdded).map(([name, [added]]) => [name, [0, added]]),
);

test('rows that share a key are all restored, and importing again adds none', skip, async (t) => {
  await withTwins(t, async (pool, restore) => {
    assert.deepEqual(await restore(), allAdded);
    assert.deepEqual(await memos(pool), ['morning', 'afternoon']);
    // Each task is back under its own stage, at its own position.
    assert.deepEqual(await plan(pool), fullPlan);

    assert.deepEqual(await restore(), allSkipped);
    assert.deepEqual(await plan(pool), fullPlan);
  });
});

test(
  'importing over a plan whose twin stages were reordered since adds nothing',
  skip,
  async (t) => {
    await withTwins(t, async (pool, restore) => {
      await restore();
      await pool.query(
        `UPDATE study_stages SET position = 3 - position
       WHERE certification_id IN (SELECT id FROM certifications WHERE name = $1)`,
        [mark],
      );
      assert.deepEqual(await restore(), allSkipped);
    });
  },
);

test(
  'when one twin was deleted, that one comes back and not a copy of the other',
  skip,
  async (t) => {
    await withTwins(t, async (pool, restore) => {
      await restore();
      await pool.query(
        `DELETE FROM exam_attempts WHERE memo = 'morning'
       AND certification_id IN (SELECT id FROM certifications WHERE name = $1)`,
        [mark],
      );
      assert.deepEqual((await restore())['examAttempts'], [1, 1]);
      assert.deepEqual(await memos(pool), ['morning', 'afternoon']);
    });
  },
);
