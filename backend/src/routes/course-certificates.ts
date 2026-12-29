import { randomUUID } from 'node:crypto';

import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import {
  clearFile,
  createCourseCertificate,
  deleteCourseCertificate,
  findCourseCertificate,
  findFileKey,
  listCourseCertificates,
  setFile,
  updateCourseCertificate,
} from '../data/course-certificates.js';
import { checkUpload } from '../standard/files.js';
import { HttpError, parseId } from '../standard/http.js';
import type { ObjectStorage } from '../storage.js';
import { body, calendarDate, shortText } from '../validation.js';

// Completion certificates of online courses (#236). Columns: docs/design/scope-and-data-model.md section 5.
// The SQL is in data/course-certificates.ts (#281); the routes parse the request, keep the order of the storage calls and
// answer.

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

// #238 The files a certificate can carry.
export const maxFileBytes = 5 * 1024 * 1024;
const fileKinds = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'application/pdf': 'pdf',
} as const;
const fileTypes = Object.keys(fileKinds) as (keyof typeof fileKinds)[];

/** Whether the bytes are a file of the named type (shared helper, #379): the bytes decide, not the name. */
export function isFileOfType(bytes: Buffer, type: string) {
  const kind = fileTypes.includes(type as keyof typeof fileKinds)
    ? fileKinds[type as keyof typeof fileKinds]
    : undefined;
  return kind !== undefined && checkUpload(bytes, { maxBytes: maxFileBytes, allow: [kind] }).ok;
}

export const isFileType = (type: string) => Object.hasOwn(fileKinds, type);
const noStorage = 'File storage is not set up';
const noFile = 'This course certificate has no file';

const notFound = 'Course certificate not found';

export function registerCourseCertificateRoutes(app: Express, pool: Pool, storage?: ObjectStorage) {
  // Newest completion first.
  app.get('/api/course-certificates', async (_req, res) => {
    res.json({ courseCertificates: await listCourseCertificates(pool) });
  });

  app.get('/api/course-certificates/:id', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const courseCertificate = await findCourseCertificate(pool, id);
    if (!courseCertificate) throw new HttpError(404, notFound);
    res.json({ courseCertificate });
  });

  app.post('/api/course-certificates', async (req, res) => {
    const input = courseCertificateInput.parse(body(req.body));
    res.status(201).json({ courseCertificate: await createCourseCertificate(pool, input) });
  });

  app.put('/api/course-certificates/:id', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const input = courseCertificateInput.parse(body(req.body));
    const courseCertificate = await updateCourseCertificate(pool, id, input);
    if (!courseCertificate) throw new HttpError(404, notFound);
    res.json({ courseCertificate });
  });

  app.delete('/api/course-certificates/:id', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const deleted = await deleteCourseCertificate(pool, id);
    if (!deleted) throw new HttpError(404, notFound);
    // The record is gone either way; a file that could not be removed is logged, not an error for the owner.
    if (deleted.fileKey && storage) await storage.delete(deleted.fileKey).catch(logLeftover);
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
      if (!isFileOfType(bytes, type))
        throw new HttpError(400, 'The file content does not match its type');
      const current = await findFileKey(pool, id);
      if (!current) throw new HttpError(404, notFound);
      const key = `course-certificates/${id}/${randomUUID()}`;
      await storage.put(key, bytes, type);
      const courseCertificate = await setFile(pool, id, key, type);
      if (!courseCertificate) {
        // Deleted while uploading: do not leave the new file behind.
        await storage.delete(key).catch(logLeftover);
        throw new HttpError(404, notFound);
      }
      // The replaced file is no longer used.
      if (current.fileKey) await storage.delete(current.fileKey).catch(logLeftover);
      res.json({ courseCertificate });
    },
  );

  app.get('/api/course-certificates/:id/file', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    if (!storage) throw new HttpError(503, noStorage);
    const found = await findFileKey(pool, id);
    if (!found) throw new HttpError(404, notFound);
    // The browser asks every time and sends the version it has; an unchanged file is not read from storage (#400).
    res.set('Cache-Control', 'private, max-age=0, must-revalidate');
    if (!found.fileKey) throw new HttpError(404, noFile);
    const version = `"${found.fileVersion}"`;
    res.set('ETag', version);
    if (req.fresh) {
      res.status(304).end();
      return;
    }
    // Only the file itself carries the version: an error with it would be kept and shown again.
    res.removeHeader('ETag');
    const object = await storage.get(found.fileKey);
    if (!object) throw new HttpError(404, noFile);
    // The stored type, never one the browser guesses; the file is private to the signed-in owner.
    res
      .status(200)
      .set({
        ETag: version,
        'Content-Type': object.contentType,
        'Content-Length': String(object.bytes.length),
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      })
      .end(object.bytes);
  });

  app.delete('/api/course-certificates/:id/file', async (req, res) => {
    const id = parseId(req.params.id, 'course certificate');
    const current = await findFileKey(pool, id);
    if (!current) throw new HttpError(404, notFound);
    const key = current.fileKey;
    if (key && !storage) throw new HttpError(503, noStorage);
    const courseCertificate = await clearFile(pool, id);
    if (!courseCertificate) throw new HttpError(404, notFound);
    if (key && storage) await storage.delete(key).catch(logLeftover);
    res.json({ courseCertificate });
  });
}

const logLeftover = (error: unknown) =>
  console.error(
    'Could not remove a course certificate file:',
    error instanceof Error ? error.message : error,
  );
