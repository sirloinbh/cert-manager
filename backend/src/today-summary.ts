import type { Pool } from 'pg';

type Db = Pick<Pool, 'query'>;

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a name, title or note a person wrote.
export type TodayFigures = { dueToday: number; doneToday: number };

export function formatTodaySummary(date: string, f: TodayFigures) {
  const empty = f.dueToday === 0 && f.doneToday === 0;
  const items: { label: string; value: string }[] = [];
  if (f.dueToday) items.push({ label: 'Due today', value: String(f.dueToday) });
  if (f.doneToday) items.push({ label: 'Done today', value: String(f.doneToday) });
  return {
    date,
    headline: empty ? 'Nothing due or done today' : `${f.doneToday} done, ${f.dueToday} still due`,
    items,
    empty,
    path: '/',
  };
}

export async function todaySummary(db: Db, date: string) {
  const row = (
    await db.query(
      `SELECT COUNT(*) FILTER (WHERE due_date = $1 AND completed_at IS NULL)::int AS due_today,
              COUNT(*) FILTER (WHERE (completed_at AT TIME ZONE 'Asia/Seoul')::date = $1)::int AS done_today
       FROM study_tasks`,
      [date],
    )
  ).rows[0];
  return formatTodaySummary(date, { dueToday: row.due_today, doneToday: row.done_today });
}
