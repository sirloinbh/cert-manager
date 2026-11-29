import { randomUUID } from 'node:crypto';

import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { HttpError, parseId } from '../standard/http.js';
import type { ObjectStorage } from '../storage.js';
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
  /** The type of the uploaded file; null when there is none. */
  fileType: string | null;
};

// #238 The files a certificate can carry, with the first bytes each type starts with.
export const maxFileBytes = 5 * 1024 * 1024;
const fileSignatures: Record<string, number[]> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d],
};
const fileTypes = Object.keys(fileSignatures);
const noStorage = 'File storage is not set up';

const columns = `id, title, provider, course_url AS "courseUrl", credential_url AS "credentialUrl",
  completed_on AS "completedOn", hours, memo, file_type AS "fileType"`;

const notFound = 'Course certificate not found';

export function registerCourseCertificateRoutes(app: Express, pool: Pool, storage?: ObjectStorage) {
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
    const { rows } = await pool.query<{ fileKey: string | null }>(
      'DELETE FROM course_certificates WHERE id = $1 RETURNING file_key AS "fileKey"',
      [id],
    );
    if (!rows[0]) throw new HttpError(404, notFound);
    // The record is gone either way; a file that could not be removed is logged, not an error for the owner.
    if (rows[0].fileKey && storage) await storage.delete(rows[0].fileKey).catch(logLeftover);
    res.status(204).end();
  });

  app.put(
    '/api/course-certificates/:id/file',
    express.raw({ type: fileTypes, limit: maxFileBytes }),
    async (req, res) => {
      const id = parseId(req.params.id, 'course certificate');
      if (!storage) throw new HttpError(503, noStorage);
      const type = fileTypes.find((candidate) => req.is(candidate));
      if (!type) throw new HttpError(415, 'The file must be a PNG, JPEG or PDF');
      const bytes: unknown = req.body;
      if (!Buffer.isBuffer(bytes) || bytes.length === 0)
        throw new HttpError(400, 'The file is empty');
      if (!fileSignatures[type]?.every((byte, index) => bytes[index] === byte))
        throw new HttpError(400, 'The file content does not match its type');
      const current = await pool.query<{ fileKey: string | null }>(
        'SELECT file_key AS "fileKey" FROM course_certificates WHERE id = $1',
        [id],
      );
      if (!current.rows[0]) throw new HttpError(404, notFound);
      const key = `course-certificates/${id}/${randomUUID()}`;
      await storage.put(key, bytes, type);
      const { rows } = await pool.query<Row>(
        `UPDATE course_certificates SET file_key = $2, file_type = $3, updated_at = now()
         WHERE id = $1 RETURNING ${columns}`,
        [id, key, type],
      );
      if (!rows[0]) {
        // Deleted while uploading: do not leave the new file behind.
        await storage.delete(key).catch(logLeftover);
        throw new HttpError(404, notFound);
      }
      // The replaced file is no longer used.
      if (current.rows[0].fileKey) await storage.delete(current.rows[0].fileKey).catch(logLeftover);
      res.json({ courseCertificate: rows[0] });
    },
  );

  app.get('/api/course-certificates/:id/file', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    if (!storage) throw new HttpError(503, noStorage);
    const { rows } = await pool.query<{ fileKey: string | null }>(
      'SELECT file_key AS "fileKey" FROM course_certificates WHERE id = $1',
      [id],
    );
    if (!rows[0]) throw new HttpError(404, notFound);
    const object = rows[0].fileKey ? await storage.get(rows[0].fileKey) : null;
    if (!object) throw new HttpError(404, 'This course certificate has no file');
    // The stored type, never one the browser guesses; the file is private to the signed-in owner.
    res
      .status(200)
      .set({
        'Content-Type': object.contentType,
        'Content-Length': String(object.bytes.length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=0, must-revalidate',
        'Content-Security-Policy':
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      })
      .end(object.bytes);
  });

  app.delete('/api/course-certificates/:id/file', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const current = await pool.query<{ fileKey: string | null }>(
      'SELECT file_key AS "fileKey" FROM course_certificates WHERE id = $1',
      [id],
    );
    if (!current.rows[0]) throw new HttpError(404, notFound);
    const key = current.rows[0].fileKey;
    if (key && !storage) throw new HttpError(503, noStorage);
    const { rows } = await pool.query<Row>(
      `UPDATE course_certificates SET file_key = NULL, file_type = NULL, updated_at = now()
       WHERE id = $1 RETURNING ${columns}`,
      [id],
    );
    if (!rows[0]) throw new HttpError(404, notFound);
    if (key && storage) await storage.delete(key).catch(logLeftover);
    res.json({ courseCertificate: rows[0] });
  });
}

const logLeftover = (error: unknown) =>
  console.error(
    'Could not remove a course certificate file:',
    error instanceof Error ? error.message : error,
  );

const values = (input: z.infer<typeof courseCertificateInput>) => [
  input.title,
  input.provider,
  input.courseUrl,
  input.credentialUrl,
  input.completedOn,
  input.hours,
  input.memo,
];
