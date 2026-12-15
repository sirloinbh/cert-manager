import type { PoolClient } from 'pg';

import { exportLevel, type LevelBackup } from './standard/level.js';
import type { ObjectStorage } from './storage.js';
import { currentIsOwner } from './user-scope.js';

// Personal data backup (#210). Which tables leave the database, in which columns, and how they are written.

/**
 * The format version of the export file. Raise it when a change would make an older file unreadable.
 * Version 2 (#283) adds the uploaded course certificate files; version 1 files are still read.
 */
export const exportVersion = 2;
export const readableVersions = [1, 2] as const;

/** The files of one backup together stay under this many bytes, so the file can still be imported (the import reads 64 MB). */
const maxBackupFileBytes = 40 * 1024 * 1024;

type Table = {
  /** The key in the JSON file and the name of the CSV file. */
  name: string;
  /** Parents come before their children, so a restore can insert in this order. */
  select: string;
  columns: string[];
};

const stamps = `created_at AS "createdAt", updated_at AS "updatedAt"`;

export const exportTables: readonly Table[] = [
  {
    name: 'certifications',
    columns: [
      'id',
      'name',
      'category',
      'issuer',
      'status',
      'goalText',
      'targetScore',
      'targetExamDate',
      'validityKind',
      'validityMonths',
      'gradeScale',
      'targetGrade',
      'memo',
      'createdAt',
      'updatedAt',
    ],
    select: `SELECT id, name, category, issuer, status, goal_text AS "goalText", target_score AS "targetScore",
      target_exam_date AS "targetExamDate", validity_kind AS "validityKind", validity_months AS "validityMonths",
      grade_scale AS "gradeScale", target_grade AS "targetGrade", memo, ${stamps}
      FROM certifications ORDER BY id`,
  },
  {
    name: 'examAttempts',
    columns: [
      'id',
      'certificationId',
      'examDate',
      'outcome',
      'score',
      'grade',
      'expiresOn',
      'memo',
      'createdAt',
      'updatedAt',
    ],
    select: `SELECT id, certification_id AS "certificationId", exam_date AS "examDate", outcome, score, grade,
      expires_on AS "expiresOn", memo, ${stamps} FROM exam_attempts ORDER BY id`,
  },
  {
    name: 'studyStages',
    columns: [
      'id',
      'certificationId',
      'title',
      'position',
      'startDate',
      'endDate',
      'createdAt',
      'updatedAt',
    ],
    select: `SELECT id, certification_id AS "certificationId", title, position, start_date AS "startDate",
      end_date AS "endDate", ${stamps} FROM study_stages ORDER BY id`,
  },
  {
    name: 'studyTasks',
    columns: [
      'id',
      'stageId',
      'title',
      'position',
      'dueDate',
      'completedAt',
      'createdAt',
      'updatedAt',
    ],
    select: `SELECT id, stage_id AS "stageId", title, position, due_date AS "dueDate",
      completed_at AS "completedAt", ${stamps} FROM study_tasks ORDER BY id`,
  },
  {
    name: 'userActions',
    columns: [
      'id',
      'title',
      'note',
      'linkUrl',
      'remindFrom',
      'dueDate',
      'completedAt',
      'createdAt',
      'updatedAt',
    ],
    select: `SELECT id, title, note, link_url AS "linkUrl", remind_from AS "remindFrom", due_date AS "dueDate",
      completed_at AS "completedAt", ${stamps} FROM user_actions ORDER BY id`,
  },
  {
    name: 'courseCertificates',
    columns: [
      'id',
      'title',
      'provider',
      'courseUrl',
      'credentialUrl',
      'completedOn',
      'hours',
      'memo',
      'fileType',
      'createdAt',
      'updatedAt',
    ],
    // fileKey only locates the file in storage; readExport swaps it for the file itself and never writes it out.
    select: `SELECT id, title, provider, course_url AS "courseUrl", credential_url AS "credentialUrl",
      completed_on AS "completedOn", hours, memo, file_type AS "fileType", file_key AS "fileKey", ${stamps}
      FROM course_certificates ORDER BY id`,
  },
];

type ExportTables = Record<string, Record<string, unknown>[]>;

/** A course certificate whose file is not in the backup, and why. */
type MissingFile = { id: number; title: string; reason: string };

export type ExportFile = {
  version: number;
  exportedAt: string;
  tables: ExportTables;
  /** How many uploaded files the JSON carries, and the ones it could not (Settings shows both). */
  files: { included: number; missing: MissingFile[] };
  /** The Level menu data (plan, results, revisions). Files made before the Level menu have no such section. */
  level?: LevelBackup;
};

/**
 * Reads every included table in one read-only snapshot, so the file never mixes two moments:
 * a task cannot point at a stage that was deleted between two reads.
 */
export async function readExport(
  client: PoolClient,
  now: Date,
  /** Where the uploaded files are read from; without `withFiles` it is not touched. */
  storage?: ObjectStorage,
  withFiles = true,
): Promise<ExportFile> {
  const tables: ExportTables = {};
  let level: LevelBackup | undefined;
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    for (const table of exportTables) {
      tables[table.name] = (await client.query<Record<string, unknown>>(table.select)).rows;
    }
    // The Level data is the owner's alone (no user_id yet): another user's file has no such section (#1631).
    if (currentIsOwner()) level = await exportLevel(client);
  } finally {
    await client.query('ROLLBACK');
  }
  // The files come after the snapshot is closed, so a slow storage never holds a transaction open.
  const files = await attachFiles(tables['courseCertificates'] ?? [], storage, withFiles);
  return {
    version: exportVersion,
    exportedAt: now.toISOString(),
    tables,
    files,
    ...(level ? { level } : {}),
  };
}

/** Puts each certificate's file beside its row as base64 (`file`) and removes the storage key from the row. */
async function attachFiles(
  rows: Record<string, unknown>[],
  storage: ObjectStorage | undefined,
  withFiles: boolean,
): Promise<ExportFile['files']> {
  const report: ExportFile['files'] = { included: 0, missing: [] };
  let total = 0;
  for (const row of rows) {
    const key = row['fileKey'] as string | null;
    delete row['fileKey'];
    if (!key || !withFiles) continue;
    const miss = (reason: string) =>
      report.missing.push({ id: row['id'] as number, title: row['title'] as string, reason });
    if (!storage) {
      miss('File storage is not set up');
      continue;
    }
    try {
      const object = await storage.get(key);
      if (!object) miss('The file is not in storage');
      else if (total + object.bytes.length > maxBackupFileBytes)
        miss('Left out so the backup stays small enough to import');
      else {
        total += object.bytes.length;
        row['file'] = object.bytes.toString('base64');
        report.included += 1;
      }
    } catch {
      miss('The file could not be read from storage');
    }
  }
  return report;
}

const bom = String.fromCodePoint(0xfeff);

function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  // A spreadsheet runs text that starts with these characters as a formula; a leading quote keeps it text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One table as CSV: a header row, then one row per record. Starts with a BOM so Excel reads UTF-8 (Korean). */
export function toCsv(table: Table, rows: Record<string, unknown>[]): string {
  const lines = [table.columns.join(',')];
  for (const row of rows) lines.push(table.columns.map((column) => cell(row[column])).join(','));
  return `${bom}${lines.join('\r\n')}\r\n`;
}
