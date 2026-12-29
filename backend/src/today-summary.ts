import type { Pool } from 'pg';

type Db = Pick<Pool, 'query'>;

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a name, title or note a person wrote.
// Overdue tasks count too (#406): the Today page the summary links to lists every open task due by the date.
export type TodayFigures = { overdue: number; dueToday: number; doneToday: number };

export function formatTodaySummary(date: string, f: TodayFigures) {
  const today = f.dueToday || f.doneToday ? [`${f.doneToday} done`, `${f.dueToday} still due`] : [];
  const parts = f.overdue ? [...today, `${f.overdue} overdue`] : today;
  const empty = parts.length === 0;
  const items: { label: string; value: string }[] = [];
  if (f.overdue) items.push({ label: 'Overdue', value: String(f.overdue) });
  if (f.dueToday) items.push({ label: 'Due today', value: String(f.dueToday) });
  if (f.doneToday) items.push({ label: 'Done today', value: String(f.doneToday) });
  return {
    date,
    headline: empty ? 'Nothing due or done today' : parts.join(', '),
    items,
    empty,
    path: '/',
  };
}

export async function todaySummary(db: Db, date: string) {
  const row = (
    await db.query(
      `SELECT COUNT(*) FILTER (WHERE due_date < $1 AND completed_at IS NULL)::int AS overdue,
              COUNT(*) FILTER (WHERE due_date = $1 AND completed_at IS NULL)::int AS due_today,
              COUNT(*) FILTER (WHERE (completed_at AT TIME ZONE 'Asia/Seoul')::date = $1)::int AS done_today
       FROM study_tasks`,
      [date],
    )
  ).rows[0];
  return formatTodaySummary(date, {
    overdue: row.overdue,
    dueToday: row.due_today,
    doneToday: row.done_today,
  });
}
