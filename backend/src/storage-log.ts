type StorageEvent = 'storage_read_failed' | 'storage_write_failed' | 'storage_delete_failed';

/**
 * Logs a storage failure the caller goes on after, as one JSON line (#393). deploy/report.sh counts lines with
 * `"level":"error"`. The key names the certificate (`course-certificates/<id>/…`); the file itself is never logged.
 */
export function logStorageError(event: StorageEvent, key: string, error: unknown) {
  console.error(
    JSON.stringify({
      time: new Date().toISOString(),
      level: 'error',
      event,
      key,
      name: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : String(error),
    }),
  );
}

/** For `storage.delete(key).catch(...)`: the record is already right, only the file stays behind. */
export const logLeftover = (key: string) => (error: unknown) =>
  logStorageError('storage_delete_failed', key, error);
