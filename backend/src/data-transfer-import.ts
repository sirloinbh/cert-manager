import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';

import { onlyRow } from './data/rows.js';
import type { ImportFile } from './data-transfer-file.js';
import { type LevelRestoreSummary, restoreLevel } from './standard/level.js';
import type { ObjectStorage } from './storage.js';
import { logLeftover, logStorageError } from './storage-log.js';
import { currentIsOwner, currentUserId } from './user-scope.js';

// Restore from an export file by merging it in, keeping what exists (#211, user decision 2026-11-27):
// a row whose natural key is already in the database is skipped and never overwritten, and every other
// row is added. Rows match on natural keys, not ids; a row that points at another row follows that row's
// match, so children of a skipped parent are matched against the parent that already exists.
// A key may repeat (two tasks with one title are valid), so rows pair one to one: a file row never matches a row
// this import added, or a row that another file row already matched (#390). See matchExisting.
//
// Natural keys (the one place to change them):
//   certifications  name + category + issuer
//   examAttempts    certification + exam date
//   studyStages     certification + title
//   studyTasks      stage + title
//   userActions     title + reminder start date
//   courseCertificates  title + provider + completion date (its file is restored when the row has none, #283, #394)
//   level               the whole section, only while the Level menu is empty (one goal per app)

type TableResult = { added: number; skipped: number };
type ImportResult = Record<keyof ImportFile['tables'], TableResult> & {
  /** The uploaded course certificate files: how many were put back, and the ones that could not be. */
  files: { restored: number; failed: { title: string; reason: string }[] };
  /** Only when the file has a Level section: restored into an empty Level menu, or kept the existing plan. */
  level?: LevelRestoreSummary;
};

type Ids = Map<number, number>;

const one = async (client: PoolClient, text: string, values: unknown[]) =>
  (await client.query<{ id: number }>(text, values)).rows[0]?.id;

// An INSERT ... RETURNING id always returns its row; a missing one means the statement did not do what it says.
const inserted = async (client: PoolClient, text: string, values: unknown[]) => {
  const id = await one(client, text, values);
  if (id === undefined) throw new Error('The insert returned no row');
  return id;
};

const lacksFile = async (client: PoolClient, id: number) =>
  (await one(client, 'SELECT id FROM course_certificates WHERE id = $1 AND file_key IS NULL', [
    id,
  ])) !== undefined;

type Keyed = { id: number; createdAt: string };

/**
 * Pairs file rows with the rows already in the database, one to one, and returns the file id → database id of each
 * pair. A file row left out has no counterpart and must be added. Call it before inserting into the table, so a row
 * from the file can never count as existing.
 *
 * `select` takes the key's values and returns `id, created_at` in the same order as `items`. Rows that share a key are
 * paired by creation time first, which a restore keeps, so twins stay apart after a reorder or when one was deleted.
 * What is left pairs in order.
 */
async function matchExisting<T extends Keyed>(
  client: PoolClient,
  items: readonly T[],
  keyOf: (item: T) => unknown[],
  select: string,
): Promise<Ids> {
  const groups = new Map<string, { key: unknown[]; items: T[] }>();
  for (const item of items) {
    const key = keyOf(item);
    const name = JSON.stringify(key);
    const group = groups.get(name);
    if (group) group.items.push(item);
    else groups.set(name, { key, items: [item] });
  }
  const matches: Ids = new Map();
  for (const group of groups.values()) {
    const { rows: free } = await client.query<{ id: number; created_at: Date }>(select, group.key);
    const pair = (item: T, index: number) => {
      const [row] = index < 0 ? [] : free.splice(index, 1);
      if (row) matches.set(item.id, row.id);
    };
    for (const item of group.items) {
      const created = Date.parse(item.createdAt);
      pair(
        item,
        free.findIndex((row) => row.created_at.getTime() === created),
      );
    }
    for (const item of group.items) if (!matches.has(item.id)) pair(item, 0);
  }
  return matches;
}

/** Runs inside the caller's transaction: any error leaves the caller to roll everything back. */
export async function mergeImport(
  client: PoolClient,
  file: ImportFile,
  /** Where the files go; without it a file in the backup is reported as not restored. */
  storage?: ObjectStorage,
  /** Collects every key written to storage, so the caller can remove them when the transaction rolls back. */
  written: string[] = [],
): Promise<ImportResult> {
  // One import at a time per user (#391): a second one, such as a retry after a lost answer, waits here until the first
  // has ended, and then finds its rows and skips them. The transaction's end releases the lock.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `cert-manager import ${currentUserId() ?? ''}`,
  ]);

  const { tables } = file;
  const result: ImportResult = {
    certifications: { added: 0, skipped: 0 },
    examAttempts: { added: 0, skipped: 0 },
    studyStages: { added: 0, skipped: 0 },
    studyTasks: { added: 0, skipped: 0 },
    userActions: { added: 0, skipped: 0 },
    courseCertificates: { added: 0, skipped: 0 },
    files: { restored: 0, failed: [] },
  };
  // Records one row: existing means skipped, otherwise added.
  const count = (name: keyof ImportFile['tables'], existed: boolean) => {
    result[name][existed ? 'skipped' : 'added'] += 1;
  };

  // Parents are written before their children, and the file's ids are translated to the database's.
  const goals: Ids = new Map();
  const knownGoals = await matchExisting(
    client,
    tables.certifications,
    (item) => [item.name, item.category, item.issuer],
    `SELECT id, created_at FROM certifications WHERE name = $1 AND category = $2 AND issuer = $3 ORDER BY id`,
  );
  for (const item of tables.certifications) {
    const existing = knownGoals.get(item.id);
    const id =
      existing ??
      (await inserted(
        client,
        `INSERT INTO certifications
           (name, category, issuer, status, goal_text, target_score, target_exam_date, validity_kind,
            validity_months, grade_scale, target_grade, memo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
        [
          item.name,
          item.category,
          item.issuer,
          item.status,
          item.goalText,
          item.targetScore,
          item.targetExamDate,
          item.validityKind,
          item.validityMonths,
          item.gradeScale,
          item.targetGrade,
          item.memo,
          item.createdAt,
          item.updatedAt,
        ],
      ));
    goals.set(item.id, id);
    count('certifications', existing !== undefined);
  }

  const knownAttempts = await matchExisting(
    client,
    tables.examAttempts,
    (item) => [goals.get(item.certificationId)!, item.examDate],
    `SELECT id, created_at FROM exam_attempts WHERE certification_id = $1 AND exam_date = $2 ORDER BY id`,
  );
  for (const item of tables.examAttempts) {
    const goalId = goals.get(item.certificationId)!;
    const existing = knownAttempts.get(item.id);
    if (existing === undefined) {
      await client.query(
        `INSERT INTO exam_attempts
           (certification_id, exam_date, outcome, score, grade, expires_on, memo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          goalId,
          item.examDate,
          item.outcome,
          item.score,
          item.grade,
          item.expiresOn,
          item.memo,
          item.createdAt,
          item.updatedAt,
        ],
      );
    }
    count('examAttempts', existing !== undefined);
  }

  // The file's own position when it is free under that parent, otherwise the next free one.
  const position = async (
    table: 'study_stages' | 'study_tasks',
    parent: string,
    parentId: number,
    wanted: number,
  ) => {
    const taken = await one(
      client,
      `SELECT id FROM ${table} WHERE ${parent} = $1 AND position = $2`,
      [parentId, wanted],
    );
    if (taken === undefined) return wanted;
    const { rows } = await client.query<{ next: number }>(
      `SELECT COALESCE(MAX(position), 0) + 1 AS next FROM ${table} WHERE ${parent} = $1`,
      [parentId],
    );
    return onlyRow(rows).next;
  };

  const stages: Ids = new Map();
  const fileStages = [...tables.studyStages].sort((a, b) => a.position - b.position);
  const knownStages = await matchExisting(
    client,
    fileStages,
    (item) => [goals.get(item.certificationId)!, item.title],
    `SELECT id, created_at FROM study_stages WHERE certification_id = $1 AND title = $2 ORDER BY position`,
  );
  for (const item of fileStages) {
    const goalId = goals.get(item.certificationId)!;
    const existing = knownStages.get(item.id);
    const id =
      existing ??
      (await inserted(
        client,
        `INSERT INTO study_stages (certification_id, title, position, start_date, end_date, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          goalId,
          item.title,
          await position('study_stages', 'certification_id', goalId, item.position),
          item.startDate,
          item.endDate,
          item.createdAt,
          item.updatedAt,
        ],
      ));
    stages.set(item.id, id);
    count('studyStages', existing !== undefined);
  }

  const fileTasks = [...tables.studyTasks].sort((a, b) => a.position - b.position);
  const knownTasks = await matchExisting(
    client,
    fileTasks,
    (item) => [stages.get(item.stageId)!, item.title],
    `SELECT id, created_at FROM study_tasks WHERE stage_id = $1 AND title = $2 ORDER BY position`,
  );
  for (const item of fileTasks) {
    const stageId = stages.get(item.stageId)!;
    const existing = knownTasks.get(item.id);
    if (existing === undefined) {
      await client.query(
        `INSERT INTO study_tasks (stage_id, title, position, due_date, completed_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          stageId,
          item.title,
          await position('study_tasks', 'stage_id', stageId, item.position),
          item.dueDate,
          item.completedAt,
          item.createdAt,
          item.updatedAt,
        ],
      );
    }
    count('studyTasks', existing !== undefined);
  }

  const knownActions = await matchExisting(
    client,
    tables.userActions,
    (item) => [item.title, item.remindFrom],
    `SELECT id, created_at FROM user_actions WHERE title = $1 AND remind_from = $2 ORDER BY id`,
  );
  for (const item of tables.userActions) {
    const existing = knownActions.get(item.id);
    if (existing === undefined) {
      await client.query(
        `INSERT INTO user_actions
           (title, note, link_url, remind_from, due_date, completed_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          item.title,
          item.note,
          item.linkUrl,
          item.remindFrom,
          item.dueDate,
          item.completedAt,
          item.createdAt,
          item.updatedAt,
        ],
      );
    }
    count('userActions', existing !== undefined);
  }

  const knownCertificates = await matchExisting(
    client,
    tables.courseCertificates,
    (item) => [item.title, item.provider, item.completedOn],
    `SELECT id, created_at FROM course_certificates
     WHERE title = $1 AND provider = $2 AND completed_on = $3 ORDER BY id`,
  );
  for (const item of tables.courseCertificates) {
    const existing = knownCertificates.get(item.id);
    let id = existing;
    if (id === undefined) {
      id = await inserted(
        client,
        `INSERT INTO course_certificates
           (title, provider, course_url, credential_url, completed_on, hours, memo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [
          item.title,
          item.provider,
          item.courseUrl,
          item.credentialUrl,
          item.completedOn,
          item.hours,
          item.memo,
          item.createdAt,
          item.updatedAt,
        ],
      );
    }
    // A skipped row gets its file too when it has none: an earlier import may have failed to store it (#394).
    if (
      item.file !== null &&
      item.fileType !== null &&
      (existing === undefined || (await lacksFile(client, existing)))
    ) {
      const failed = (reason: string) => result.files.failed.push({ title: item.title, reason });
      if (!storage) failed('File storage is not set up');
      else {
        const key = `course-certificates/${id}/${randomUUID()}`;
        try {
          await storage.put(key, Buffer.from(item.file, 'base64'), item.fileType);
          written.push(key);
          // Asked again in the write itself: a file uploaded, or a row deleted, in the meantime stays that way.
          const { rowCount } = await client.query(
            `UPDATE course_certificates SET file_key = $2, file_type = $3
             WHERE id = $1 AND file_key IS NULL`,
            [id, key, item.fileType],
          );
          if (rowCount === 0) await storage.delete(key).catch(logLeftover(key));
          else result.files.restored += 1;
        } catch (error) {
          logStorageError('storage_write_failed', key, error);
          failed('The file could not be saved to storage');
        }
      }
    }
    count('courseCertificates', existing !== undefined);
  }

  // Merge keeps what exists: the Level section is restored only while the Level menu is empty.
  // Another user's import never touches the owner's Level tables (no user_id yet).
  if (file.level && currentIsOwner())
    result.level = await restoreLevel(client, file.level, 'merge');

  return result;
}
