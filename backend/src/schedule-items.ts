import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { calendarDate } from './validation.js';

type Db = Pick<Pool, 'query'>;

// The `schedule_items` tool (project-standards#1721, docs/ai-tools.md): exam dates and study tasks of a date range for
// the personal assistant in home. Titles are certification and task names; an attempt's memo is never read.
export const maxRangeDays = 62;
export const maxItems = 200;
const maxTitle = 60;
const dayMs = 86_400_000;

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs);

export const scheduleRange = z
  .object({ from: calendarDate('from'), to: calendarDate('to') })
  .refine((r) => r.from <= r.to, { error: '`from` must not be after `to`' })
  .refine((r) => daysBetween(r.from, r.to) < maxRangeDays, {
    error: `The range is at most ${maxRangeDays} days`,
  });

export type ScheduleItem = {
  id: string;
  kind: 'exam' | 'study';
  title: string;
  start: string;
  minutes: null;
  fixed: boolean;
  status: 'planned' | 'done';
  path: string;
};

export type ScheduleRows = {
  attempts: { id: number; certificationId: number; name: string; date: string; waiting: boolean }[];
  targets: { certificationId: number; name: string; date: string }[];
  tasks: {
    id: number;
    certificationId: number;
    name: string;
    title: string;
    date: string;
    done: boolean;
  }[];
};

const cut = (text: string) => (text.length > maxTitle ? `${text.slice(0, maxTitle - 1)}…` : text);
const certPath = (id: number) => `/certifications/${id}`;

/** Maps the rows to the shared item shape in date order: exams before tasks on the same day. */
export function toScheduleItems(rows: ScheduleRows): ScheduleItem[] {
  // A target date that already has an attempt on that day is the same exam.
  const booked = new Set(rows.attempts.map((a) => `${a.certificationId}:${a.date}`));
  const items: ScheduleItem[] = [
    ...rows.attempts.map((a) => ({
      id: `exam-attempt-${a.id}`,
      kind: 'exam' as const,
      title: cut(`${a.name} exam`),
      start: a.date,
      minutes: null,
      fixed: true,
      status: a.waiting ? ('planned' as const) : ('done' as const),
      path: certPath(a.certificationId),
    })),
    ...rows.targets
      .filter((t) => !booked.has(`${t.certificationId}:${t.date}`))
      .map((t) => ({
        id: `target-exam-${t.certificationId}`,
        kind: 'exam' as const,
        title: cut(`${t.name} exam (target)`),
        start: t.date,
        minutes: null,
        fixed: true,
        status: 'planned' as const,
        path: certPath(t.certificationId),
      })),
    ...rows.tasks.map((t) => ({
      id: `study-task-${t.id}`,
      kind: 'study' as const,
      title: cut(`${t.name}: ${t.title}`),
      start: t.date,
      minutes: null,
      fixed: false,
      status: t.done ? ('done' as const) : ('planned' as const),
      path: certPath(t.certificationId),
    })),
  ];
  return items
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
    .slice(0, maxItems);
}

export async function scheduleItems(db: Db, range: { from: string; to: string }) {
  const args = [range.from, range.to];
  // One after another: a transaction client must not run two queries at once.
  const attempts = await db.query<ScheduleRows['attempts'][number]>(
    `SELECT a.id::int AS id, c.id::int AS "certificationId", c.name, a.exam_date::text AS date,
       a.outcome = 'waiting' AS waiting
     FROM exam_attempts a JOIN certifications c ON c.id = a.certification_id
     WHERE a.exam_date BETWEEN $1::date AND $2::date
     ORDER BY a.exam_date, a.id LIMIT ${maxItems}`,
    args,
  );
  const targets = await db.query<ScheduleRows['targets'][number]>(
    `SELECT c.id::int AS "certificationId", c.name, c.target_exam_date::text AS date
     FROM certifications c
     WHERE c.target_exam_date BETWEEN $1::date AND $2::date
       AND c.status NOT IN ('taken', 'passed', 'failed')
     ORDER BY c.target_exam_date, c.id LIMIT ${maxItems}`,
    args,
  );
  const tasks = await db.query<ScheduleRows['tasks'][number]>(
    `SELECT t.id::int AS id, c.id::int AS "certificationId", c.name, t.title, t.due_date::text AS date,
       t.completed_at IS NOT NULL AS done
     FROM study_tasks t
     JOIN study_stages s ON s.id = t.stage_id
     JOIN certifications c ON c.id = s.certification_id
     WHERE t.due_date BETWEEN $1::date AND $2::date
     ORDER BY t.due_date, t.id LIMIT ${maxItems}`,
    args,
  );
  return {
    items: toScheduleItems({ attempts: attempts.rows, targets: targets.rows, tasks: tasks.rows }),
  };
}
