import type { Pool } from 'pg';

import { withTransaction } from '../standard/db.js';

// The SQL of study plans (#281): a goal's stages and their tasks. The routes in routes/study-plans.ts parse the request
// and answer; every query lives here. Columns and rules: docs/design/scope-and-data-model.md section 5.

type Db = Pick<Pool, 'query'>;

export type StageInput = { title: string; startDate: string | null; endDate: string | null };
export type TaskInput = { title: string; dueDate: string | null };

export type StageRow = {
  id: number;
  certificationId: number;
  title: string;
  position: number;
  startDate: string | null;
  endDate: string | null;
};

export type TaskRow = {
  id: number;
  stageId: number;
  title: string;
  position: number;
  dueDate: string | null;
  daysUntilDue: number | null;
  completedAt: Date | null;
};

type TaskWithGoal = TaskRow & { certificationId: number; certificationName: string };

const stageColumns = `s.id, s.certification_id AS "certificationId", s.title, s.position,
  s.start_date AS "startDate", s.end_date AS "endDate"`;

// daysUntilDue is negative once the due date has passed. `today` names the query parameter.
const taskColumns = (today: string) => `t.id, t.stage_id AS "stageId", t.title, t.position,
  t.due_date AS "dueDate", t.due_date - ${today}::date AS "daysUntilDue", t.completed_at AS "completedAt"`;

/** The stages of a goal in order, and all its tasks in order (the route puts each task under its stage). */
export async function planOf(db: Db, certificationId: number, today: string) {
  const stages = await db.query<StageRow>(
    `SELECT ${stageColumns} FROM study_stages s
     WHERE s.certification_id = $1
     ORDER BY s.position`,
    [certificationId],
  );
  const tasks = await db.query<TaskRow>(
    `SELECT ${taskColumns('$1')} FROM study_tasks t
     JOIN study_stages s ON s.id = t.stage_id
     WHERE s.certification_id = $2
     ORDER BY t.position`,
    [today, certificationId],
  );
  return { stages: stages.rows, tasks: tasks.rows };
}

/** The dashboard's list: not done and due today or earlier, the oldest first. */
export async function tasksDue(db: Db, today: string) {
  const { rows } = await db.query<TaskWithGoal>(
    `SELECT ${taskColumns('$1')}, c.id AS "certificationId", c.name AS "certificationName"
     FROM study_tasks t
     JOIN study_stages s ON s.id = t.stage_id
     JOIN certifications c ON c.id = s.certification_id
     WHERE t.completed_at IS NULL AND t.due_date <= $1::date
     ORDER BY t.due_date, c.id, s.position, t.position`,
    [today],
  );
  return rows;
}

/** Every task (done or not) due from one day to another, both included, by due date. */
export async function tasksBetween(db: Db, today: string, from: string, to: string) {
  const { rows } = await db.query<TaskWithGoal>(
    `SELECT ${taskColumns('$1')}, c.id AS "certificationId", c.name AS "certificationName"
     FROM study_tasks t
     JOIN study_stages s ON s.id = t.stage_id
     JOIN certifications c ON c.id = s.certification_id
     WHERE t.due_date BETWEEN $2::date AND $3::date
     ORDER BY t.due_date, c.id, s.position, t.position`,
    [today, from, to],
  );
  return rows;
}

/** The dashboard's plan progress: the tasks of each goal that has any, done and in all. */
export async function planProgress(db: Db) {
  const { rows } = await db.query<{
    certificationId: number;
    certificationName: string;
    total: number;
    done: number;
  }>(
    `SELECT c.id AS "certificationId", c.name AS "certificationName",
       count(t.id)::int AS total, count(t.completed_at)::int AS done
     FROM certifications c
     JOIN study_stages s ON s.certification_id = c.id
     JOIN study_tasks t ON t.stage_id = s.id
     GROUP BY c.id, c.name
     ORDER BY c.name, c.id`,
  );
  return rows;
}

// A new stage or task goes last. The parent goal or stage row is locked first, in one transaction, so two quick
// adds run one after the other and the second one sees the first one's position (#141). The INSERT is a separate
// statement because it must read MAX(position) after the lock is held, not from the snapshot taken before.

/** Adds a stage last in its goal; undefined when the goal does not exist. */
export function createStage(pool: Pool, certificationId: number, input: StageInput) {
  return withTransaction(pool, async (client) => {
    const goal = await client.query(
      'SELECT 1 FROM certifications WHERE id = $1 FOR NO KEY UPDATE',
      [certificationId],
    );
    if (!goal.rowCount) return undefined;
    const { rows } = await client.query<StageRow>(
      `INSERT INTO study_stages AS s (certification_id, title, position, start_date, end_date)
       VALUES ($1, $2::text,
         (SELECT COALESCE(MAX(e.position), 0) + 1 FROM study_stages e WHERE e.certification_id = $1),
         $3::date, $4::date)
       RETURNING ${stageColumns}`,
      [certificationId, input.title, input.startDate, input.endDate],
    );
    return rows[0];
  });
}

/** Replaces a stage; undefined when there is none. */
export async function updateStage(db: Db, id: number, input: StageInput) {
  const { rows } = await db.query<StageRow>(
    `UPDATE study_stages s SET title = $2, start_date = $3, end_date = $4, updated_at = now()
     WHERE s.id = $1
     RETURNING ${stageColumns}`,
    [id, input.title, input.startDate, input.endDate],
  );
  return rows[0];
}

/** Deletes a stage (its tasks go with it); true when it existed. */
export async function deleteStage(db: Db, id: number) {
  const { rowCount } = await db.query('DELETE FROM study_stages WHERE id = $1', [id]);
  return Boolean(rowCount);
}

/** Adds a task last in its stage; undefined when the stage does not exist. */
export function createTask(pool: Pool, stageId: number, input: TaskInput, today: string) {
  return withTransaction(pool, async (client) => {
    const stage = await client.query('SELECT 1 FROM study_stages WHERE id = $1 FOR NO KEY UPDATE', [
      stageId,
    ]);
    if (!stage.rowCount) return undefined;
    const { rows } = await client.query<TaskRow>(
      `INSERT INTO study_tasks AS t (stage_id, title, position, due_date)
       VALUES ($1, $2::text,
         (SELECT COALESCE(MAX(e.position), 0) + 1 FROM study_tasks e WHERE e.stage_id = $1),
         $3::date)
       RETURNING ${taskColumns('$4')}`,
      [stageId, input.title, input.dueDate, today],
    );
    return rows[0];
  });
}

/** Replaces a task; undefined when there is none. */
export async function updateTask(db: Db, id: number, input: TaskInput, today: string) {
  const { rows } = await db.query<TaskRow>(
    `UPDATE study_tasks t SET title = $2, due_date = $3, updated_at = now()
     WHERE t.id = $1
     RETURNING ${taskColumns('$4')}`,
    [id, input.title, input.dueDate, today],
  );
  return rows[0];
}

/** Asking for a finished task to be finished again keeps the moment it was first finished. */
export async function setCompleted(db: Db, id: number, completed: boolean, today: string) {
  const { rows } = await db.query<TaskRow>(
    `UPDATE study_tasks t
     SET completed_at = CASE WHEN $2::boolean THEN COALESCE(t.completed_at, now()) END,
       updated_at = now()
     WHERE t.id = $1
     RETURNING ${taskColumns('$3')}`,
    [id, completed, today],
  );
  return rows[0];
}

/** Deletes a task; true when it existed. */
export async function deleteTask(db: Db, id: number) {
  const { rowCount } = await db.query('DELETE FROM study_tasks WHERE id = $1', [id]);
  return Boolean(rowCount);
}

/**
 * Puts a stage's tasks in the given order (#289): `ids` must be exactly the stage's tasks, each once. Returns
 * 'missing-stage', 'mismatch' (the stage has other tasks than these, for example one was added or deleted meanwhile) or
 * 'ok'. The stage row is locked first, like an add, so a reorder and an add cannot interleave.
 */
export function reorderTasks(pool: Pool, stageId: number, ids: number[]) {
  return withTransaction(pool, async (client) => {
    const stage = await client.query('SELECT 1 FROM study_stages WHERE id = $1 FOR NO KEY UPDATE', [
      stageId,
    ]);
    if (!stage.rowCount) return 'missing-stage' as const;
    const current = await client.query<{ id: number }>(
      'SELECT id FROM study_tasks WHERE stage_id = $1',
      [stageId],
    );
    const same =
      current.rows.length === ids.length &&
      new Set(ids).size === ids.length &&
      current.rows.every((row) => ids.includes(row.id));
    if (!same) return 'mismatch' as const;
    await client.query(
      `UPDATE study_tasks t SET position = o.place, updated_at = now()
       FROM unnest($2::int[]) WITH ORDINALITY AS o(id, place)
       WHERE t.id = o.id AND t.stage_id = $1`,
      [stageId, ids],
    );
    return 'ok' as const;
  });
}
