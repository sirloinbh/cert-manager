import type { Pool } from 'pg';

/** Whether a certification goal with this id exists (the routes under /api/certifications/:id answer 404 when not). */
export async function goalExists(db: Pick<Pool, 'query'>, certificationId: number) {
  const goal = await db.query('SELECT 1 FROM certifications WHERE id = $1', [certificationId]);
  return Boolean(goal.rowCount);
}
