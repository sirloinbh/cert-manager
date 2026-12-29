import { requestJson } from './lib/api';
// Backup of personal data (#210): the export addresses and the names shown for each table.
// The tables and the file format are defined in backend/src/data-transfer.ts.

const exportJsonPath = '/api/data-transfer/export';

export const exportApi = {
  /** The whole backup file; it can be large because it carries the uploaded files. */
  read: () =>
    requestJson<{ files?: ExportFilesReport } & Record<string, unknown>>(exportJsonPath, {
      timeoutMs: 0,
    }),
};

export const exportTables = [
  { name: 'certifications', label: 'Certifications' },
  { name: 'examAttempts', label: 'Exam attempts' },
  { name: 'studyStages', label: 'Study stages' },
  { name: 'studyTasks', label: 'Study tasks' },
  { name: 'userActions', label: 'Custom tasks' },
  { name: 'courseCertificates', label: 'Course certificates' },
] as const;

export const exportCsvPath = (table: string) => `${exportJsonPath}/${table}`;

// Restore (#211): merge a file into the database, keeping what exists.
const importPath = '/api/data-transfer/import';

type TableResult = { added: number; skipped: number };
export type ImportResult = Record<(typeof exportTables)[number]['name'], TableResult> & {
  /** Absent in an answer from a server older than #283. */
  files?: { restored: number; failed: { title: string; reason: string }[] };
  level?: { restored: boolean; deleted: number; added: Record<string, number> };
};

export const importApi = {
  /** No client timeout (#391): a big backup takes minutes, and the server keeps going after the browser gives up. */
  merge: (file: unknown) =>
    requestJson<{ result: ImportResult }>(importPath, {
      method: 'POST',
      body: file,
      timeoutMs: 0,
    }),
};

/** How many rows a file holds in the included tables; 0 when it is not an export file at all. */
export function rowCount(file: unknown): number {
  const tables = (file as { tables?: Record<string, unknown> } | null)?.tables;
  if (!tables || typeof tables !== 'object') return 0;
  return exportTables.reduce((sum, table) => {
    const rows = tables[table.name];
    return sum + (Array.isArray(rows) ? rows.length : 0);
  }, 0);
}

/** The files part of an export file (#283): how many it carries and which ones it could not. */
export type ExportFilesReport = { included: number; missing: { title: string; reason: string }[] };

/** How many uploaded files a backup file carries (#283); 0 for a version 1 file. */
export function fileCount(file: unknown): number {
  const rows = (file as { tables?: { courseCertificates?: unknown } } | null)?.tables
    ?.courseCertificates;
  if (!Array.isArray(rows)) return 0;
  return rows.filter((row) => typeof (row as { file?: unknown } | null)?.file === 'string').length;
}

/** "2 files included." / "1 file included. Left out: "Docker" (The file is not in storage)." */
export function exportFilesSummary(report: ExportFilesReport | undefined): string {
  const included = report?.included ?? 0;
  const missing = report?.missing ?? [];
  const text = `${included} ${included === 1 ? 'file' : 'files'} included.`;
  if (missing.length === 0) return text;
  const left = missing.map((item) => `"${item.title}" (${item.reason})`).join(', ');
  return `${text} Could not include ${missing.length === 1 ? '1 file' : `${missing.length} files`}: ${left}.`;
}

/** "2 files restored." plus the ones that could not be put back; empty when the file had none. */
function importFilesSummary(files: ImportResult['files']): string {
  if (!files || (files.restored === 0 && files.failed.length === 0)) return '';
  const text = `${files.restored} ${files.restored === 1 ? 'file' : 'files'} restored.`;
  if (files.failed.length === 0) return text;
  const left = files.failed.map((item) => `"${item.title}" (${item.reason})`).join(', ');
  return `${text} Could not restore ${files.failed.length === 1 ? '1 file' : `${files.failed.length} files`}: ${left}.`;
}

/** "Added 3, skipped 2 that already existed." */
export function importSummary(result: ImportResult): string {
  const all = exportTables.map((table) => result[table.name]).filter(Boolean);
  const added = all.reduce((sum, table) => sum + table.added, 0);
  const skipped = all.reduce((sum, table) => sum + table.skipped, 0);
  const base = `Added ${added} ${added === 1 ? 'row' : 'rows'}, skipped ${skipped} that already existed.`;
  const text = [base, importFilesSummary(result.files)].filter(Boolean).join(' ');
  if (!result.level) return text;
  return `${text} Level plan and results: ${result.level.restored ? 'restored' : 'kept the existing plan'}.`;
}
