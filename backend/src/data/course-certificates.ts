import type { Pool } from 'pg';

// The SQL of course certificates (#281, #236). The routes in routes/course-certificates.ts parse the request, keep the
// order of the storage calls and answer; every query lives here. Columns: docs/design/scope-and-data-model.md section 5.

type Db = Pick<Pool, 'query'>;

export type CourseCertificateInput = {
  title: string;
  provider: string;
  courseUrl: string;
  credentialUrl: string;
  completedOn: string;
  hours: number | null;
  memo: string;
};

export type CourseCertificateRow = {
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
  /** Changes with every upload (#400); null when there is no file. */
  fileVersion: string | null;
};

// A hash, because the storage key itself never leaves the server.
const fileVersion = 'left(md5(file_key), 16) AS "fileVersion"';
const columns = `id, title, provider, course_url AS "courseUrl", credential_url AS "credentialUrl",
  completed_on AS "completedOn", hours, memo, file_type AS "fileType", ${fileVersion}`;

const values = (input: CourseCertificateInput) => [
  input.title,
  input.provider,
  input.courseUrl,
  input.credentialUrl,
  input.completedOn,
  input.hours,
  input.memo,
];

/** Newest completion first. */
export async function listCourseCertificates(db: Db) {
  const { rows } = await db.query<CourseCertificateRow>(
    `SELECT ${columns} FROM course_certificates ORDER BY completed_on DESC, id DESC`,
  );
  return rows;
}

export async function findCourseCertificate(db: Db, id: number) {
  const { rows } = await db.query<CourseCertificateRow>(
    `SELECT ${columns} FROM course_certificates WHERE id = $1`,
    [id],
  );
  return rows[0];
}

export async function createCourseCertificate(db: Db, input: CourseCertificateInput) {
  const { rows } = await db.query<CourseCertificateRow>(
    `INSERT INTO course_certificates (title, provider, course_url, credential_url, completed_on, hours, memo)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${columns}`,
    values(input),
  );
  return rows[0];
}

/** Replaces a record; undefined when there is none. */
export async function updateCourseCertificate(db: Db, id: number, input: CourseCertificateInput) {
  const { rows } = await db.query<CourseCertificateRow>(
    `UPDATE course_certificates
     SET title = $2, provider = $3, course_url = $4, credential_url = $5, completed_on = $6, hours = $7,
       memo = $8, updated_at = now()
     WHERE id = $1
     RETURNING ${columns}`,
    [id, ...values(input)],
  );
  return rows[0];
}

/** Deletes a record and answers with its file key (null: no file); undefined when there was no record. */
export async function deleteCourseCertificate(db: Db, id: number) {
  const { rows } = await db.query<{ fileKey: string | null }>(
    'DELETE FROM course_certificates WHERE id = $1 RETURNING file_key AS "fileKey"',
    [id],
  );
  return rows[0];
}

/** The key and version of the stored file (null: no file); undefined when there is no record. */
export async function findFileKey(db: Db, id: number) {
  const { rows } = await db.query<{ fileKey: string | null; fileVersion: string | null }>(
    `SELECT file_key AS "fileKey", ${fileVersion} FROM course_certificates WHERE id = $1`,
    [id],
  );
  return rows[0];
}

/** Points a record at a new file; undefined when the record is gone. */
export async function setFile(db: Db, id: number, key: string, type: string) {
  const { rows } = await db.query<CourseCertificateRow>(
    `UPDATE course_certificates SET file_key = $2, file_type = $3, updated_at = now()
     WHERE id = $1 RETURNING ${columns}`,
    [id, key, type],
  );
  return rows[0];
}

/** Clears a record's file; undefined when the record is gone. */
export async function clearFile(db: Db, id: number) {
  const { rows } = await db.query<CourseCertificateRow>(
    `UPDATE course_certificates SET file_key = NULL, file_type = NULL, updated_at = now()
     WHERE id = $1 RETURNING ${columns}`,
    [id],
  );
  return rows[0];
}
