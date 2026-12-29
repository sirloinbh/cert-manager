# #393: log storage failures as JSON error lines

Issue: [#393](https://github.com/sirloinbh/cert-manager/issues/393)

## Purpose

The export, the import and the file deletes went on after a storage error without recording the cause. With a revoked bucket key, every backup would be saved without its files while the daily report showed `errors=0`.

## Changes

- `backend/src/storage-log.ts`: one JSON line with `time`, `level: "error"`, `event`, `key`, `name` and `message`. The key contains the certificate id. `deploy/report.sh` counts lines with `"level":"error"`.
- The events and where they come from:

| Event                   | Place                                                                             |
| ----------------------- | --------------------------------------------------------------------------------- |
| `storage_read_failed`   | A file the export could not read                                                  |
| `storage_write_failed`  | A file the import could not save, or whose row could not be updated               |
| `storage_delete_failed` | A file left behind by a delete, a replacement, or the clean-up of a failed import |

What the user sees does not change: the export and the import still list the files they left out.

## Verification

- `storage-log`, `data-transfer`, `data-transfer-import` and `course-certificates` tests: passed. Each of the three events is checked through its route.
- ESLint, Prettier and the backend type check pass. No browser check: no screen changes.

## Limits

- The report lists these errors as `no-id - -`, because they have no request ID. The cause is in the API log.
- Several files failing in one export give one line each, so a revoked key raises the count by the number of files.
