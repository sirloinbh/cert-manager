import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { HttpError, parseId } from '../standard/http.js';
import { body, calendarDate, shortText } from '../validation.js';

// Completion certificates of online courses (#236). Columns: docs/design/scope-and-data-model.md section 5.

// The links become hrefs, so only web addresses are accepted.
// Spelled with character classes, not the i flag, so the OpenAPI pattern stays case-insensitive (#143).
const link = (label: string) =>
  z
    .string({ error: `${label} must be text` })
    .regex(/^([hH][tT][tT][pP][sS]?:\/\/\S+)?$/, `${label} must be an http or https address`)
    .default('');

// PUT replaces the whole record, so POST and PUT share one input.
export const courseCertificateInput = z.object(
  {
    title: z
      .string({ error: 'Title is required' })
      .trim()
      .refine((value) => value.length >= 1, 'Title is required')
      .refine((value) => value.length <= 200, 'Title must be 200 characters or fewer'),
    provider: shortText('Provider').default(''),
    courseUrl: link('Course link'),
    credentialUrl: link('Certificate link'),
    completedOn: calendarDate('Completion date'),
    hours: z
      .number({ error: 'Hours must be a number' })
      .int('Hours must be a whole number')
      .min(1, 'Hours must be 1 or more')
      .max(10000, 'Hours must be 10000 or less')
      .nullable()
      .default(null),
    memo: z.string({ error: 'Memo must be text' }).default(''),
  },
  { error: 'Request body must be a JSON object' },
);

type Row = {
  id: number;
  title: string;
  provider: string;
  courseUrl: string;
  credentialUrl: string;
  completedOn: string;
  hours: number | null;
  memo: string;
};

const columns = `id, title, provider, course_url AS "courseUrl", credential_url AS "credentialUrl",
  completed_on AS "completedOn", hours, memo`;

const notFound = 'Course certificate not found';

export function registerCourseCertificateRoutes(app: Express, pool: Pool) {
  // Newest completion first.
  app.get('/api/course-certificates', async (_req, res) => {
    const { rows } = await pool.query<Row>(
      `SELECT ${columns} FROM course_certificates ORDER BY completed_on DESC, id DESC`,
    );
    res.json({ courseCertificates: rows });
  });

  app.get('/api/course-certificates/:id', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const { rows } = await pool.query<Row>(
      `SELECT ${columns} FROM course_certificates WHERE id = $1`,
      [id],
    );
    if (!rows[0]) throw new HttpError(404, notFound);
    res.json({ courseCertificate: rows[0] });
  });

  app.post('/api/course-certificates', async (req, res) => {
    const input = courseCertificateInput.parse(body(req.body));
    const { rows } = await pool.query<Row>(
      `INSERT INTO course_certificates (title, provider, course_url, credential_url, completed_on, hours, memo)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${columns}`,
      values(input),
    );
    res.status(201).json({ courseCertificate: rows[0] });
  });

  app.put('/api/course-certificates/:id', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const input = courseCertificateInput.parse(body(req.body));
    const { rows } = await pool.query<Row>(
      `UPDATE course_certificates
       SET title = $2, provider = $3, course_url = $4, credential_url = $5, completed_on = $6, hours = $7,
         memo = $8, updated_at = now()
       WHERE id = $1
       RETURNING ${columns}`,
      [id, ...values(input)],
    );
    if (!rows[0]) throw new HttpError(404, notFound);
    res.json({ courseCertificate: rows[0] });
  });

  app.delete('/api/course-certificates/:id', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const { rowCount } = await pool.query('DELETE FROM course_certificates WHERE id = $1', [id]);
    if (!rowCount) throw new HttpError(404, notFound);
    res.status(204).end();
  });
}

const values = (input: z.infer<typeof courseCertificateInput>) => [
  input.title,
  input.provider,
  input.courseUrl,
  input.credentialUrl,
  input.completedOn,
  input.hours,
  input.memo,
];
