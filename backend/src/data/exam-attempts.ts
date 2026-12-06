import type { Pool } from 'pg';

import { named } from '../named-params.js';

// The SQL of exam attempts (#281). The routes in routes/exam-attempts.ts parse the request and answer; every query lives
// here. Columns and rules: docs/design/scope-and-data-model.md section 5.

type Db = Pick<Pool, 'query'>;

type Outcome = 'waiting' | 'passed' | 'failed' | 'scored';

/** What a request may carry after validation; `expiresOn` left out asks for the goal's default. */
export type AttemptInput = {
  examDate: string;
  outcome: Outcome;
  score: number | null;
  grade: string | null;
  expiresOn?: string | null | undefined;
  memo: string;
};

export type AttemptRow = {
  id: number;
  certificationId: number;
  examDate: string;
  outcome: Outcome;
  score: number | null;
  grade: string | null;
  expiresOn: string | null;
  daysUntilExpiry: number | null;
  memo: string;
};

// daysUntilExpiry is negative once the last valid day has passed.
const columns = `a.id, a.certification_id AS "certificationId",
  a.exam_date AS "examDate", a.outcome, a.score, a.grade, a.expires_on AS "expiresOn",
  a.expires_on - :today::date AS "daysUntilExpiry", a.memo`;

// Used by INSERT and UPDATE with the parameters from values(); `c` is the goal.
// Adding months clamps to the month's last day (2024-02-29 + 24 months = 2026-02-28).
const expiresOn = `CASE
    WHEN :outcome::text NOT IN ('passed', 'scored') OR c.validity_kind = 'none' THEN NULL
    WHEN :expiresOnGiven::boolean THEN :expiresOn::date
    WHEN c.validity_kind = 'months' THEN (:examDate::date + make_interval(months => c.validity_months))::date
  END`;

// The named parameters of the SQL above; expiresOnGiven tells a given expiry (or null = not known) from a left-out one.
function values(input: AttemptInput) {
  const waiting = input.outcome === 'waiting';
  return {
    examDate: input.examDate,
    outcome: input.outcome,
    score: waiting ? null : input.score,
    // Before the result there is no grade to know (NULL); afterwards an empty text means the exam has none.
    grade: waiting ? null : (input.grade ?? ''),
    expiresOn: input.expiresOn ?? null,
    expiresOnGiven: input.expiresOn !== undefined,
    memo: input.memo,
  };
}

/** The newest passed or scored attempt of each goal, which decides that goal's expiry on the dashboard. */
export async function latestAttempts(db: Db, today: string) {
  const query = named(
    `SELECT DISTINCT ON (a.certification_id) ${columns},
       c.name, c.validity_kind AS "validityKind"
     FROM exam_attempts a
     JOIN certifications c ON c.id = a.certification_id
     WHERE a.outcome IN ('passed', 'scored')
     ORDER BY a.certification_id, a.exam_date DESC, a.id DESC`,
    { today },
  );
  const { rows } = await db.query<AttemptRow & { name: string; validityKind: string }>(
    query.text,
    query.values,
  );
  return rows;
}

/** The attempts of one goal, newest exam first. */
export async function listAttempts(db: Db, certificationId: number, today: string) {
  const query = named(
    `SELECT ${columns} FROM exam_attempts a
     WHERE a.certification_id = :id
     ORDER BY a.exam_date DESC, a.id DESC`,
    { today, id: certificationId },
  );
  const { rows } = await db.query<AttemptRow>(query.text, query.values);
  return rows;
}

/** Adds an attempt to a goal; undefined when the goal does not exist. */
export async function createAttempt(
  db: Db,
  certificationId: number,
  input: AttemptInput,
  today: string,
) {
  const query = named(
    `INSERT INTO exam_attempts AS a
       (certification_id, exam_date, outcome, score, grade, expires_on, memo)
     SELECT c.id, :examDate::date, :outcome::text, :score::integer, :grade::text, ${expiresOn}, :memo::text
     FROM certifications c WHERE c.id = :id
     RETURNING ${columns}`,
    { ...values(input), today, id: certificationId },
  );
  const { rows } = await db.query<AttemptRow>(query.text, query.values);
  return rows[0];
}

/** Replaces an attempt of a goal; undefined when there is none. */
export async function updateAttempt(
  db: Db,
  certificationId: number,
  attemptId: number,
  input: AttemptInput,
  today: string,
) {
  const query = named(
    `UPDATE exam_attempts a SET exam_date = :examDate::date, outcome = :outcome::text, score = :score::integer,
       grade = :grade::text, expires_on = ${expiresOn}, memo = :memo::text, updated_at = now()
     FROM certifications c
     WHERE a.id = :attemptId AND a.certification_id = :id AND c.id = a.certification_id
     RETURNING ${columns}`,
    { ...values(input), today, id: certificationId, attemptId },
  );
  const { rows } = await db.query<AttemptRow>(query.text, query.values);
  return rows[0];
}

/** True when the attempt existed. */
export async function deleteAttempt(db: Db, certificationId: number, attemptId: number) {
  const { rowCount } = await db.query(
    'DELETE FROM exam_attempts WHERE id = $1 AND certification_id = $2',
    [attemptId, certificationId],
  );
  return Boolean(rowCount);
}
