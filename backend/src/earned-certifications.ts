import type { Pool } from 'pg';

import { serviceDate } from './standard/http.js';

// What the dev-career-portfolio app reads (#239): the certifications the user has earned and the online course
// certificates, in one stable shape. Only the AI tool uses it, so the API stays private.

type Db = Pick<Pool, 'query'>;

export type EarnedCertification = {
  name: string;
  issuer: string;
  category: string;
  passedOn: string;
  score: number | null;
  grade: string | null;
  expiresOn: string | null;
  daysUntilExpiry: number | null;
};

export type CourseCertificateSummary = {
  title: string;
  provider: string;
  completedOn: string;
  credentialUrl: string;
};

/**
 * Per goal, its newest passed or scored attempt (the one that decides the goal's expiry), newest pass first,
 * then every course certificate, newest completion first. `limit` caps each list.
 */
export async function listEarned(db: Db, limit: number, current = serviceDate()) {
  const earned = await db.query<EarnedCertification>(
    `SELECT name, issuer, category, "passedOn", score, grade, "expiresOn", "daysUntilExpiry" FROM (
       SELECT DISTINCT ON (a.certification_id)
         c.name, c.issuer, c.category, a.exam_date AS "passedOn", a.score, a.grade,
         a.expires_on AS "expiresOn", a.expires_on - $1::date AS "daysUntilExpiry", a.id
       FROM exam_attempts a
       JOIN certifications c ON c.id = a.certification_id
       WHERE a.outcome IN ('passed', 'scored')
       ORDER BY a.certification_id, a.exam_date DESC, a.id DESC
     ) latest
     ORDER BY "passedOn" DESC, id DESC
     LIMIT $2`,
    [current, limit],
  );
  const courses = await db.query<CourseCertificateSummary>(
    `SELECT title, provider, completed_on AS "completedOn", credential_url AS "credentialUrl"
     FROM course_certificates ORDER BY completed_on DESC, id DESC LIMIT $1`,
    [limit],
  );
  return {
    today: current,
    certifications: earned.rows,
    courseCertificates: courses.rows,
  };
}
