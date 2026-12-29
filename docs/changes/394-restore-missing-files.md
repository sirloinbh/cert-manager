# #394: restore a missing certificate file when the backup is imported again

Issue: [#394](https://github.com/sirloinbh/cert-manager/issues/394)

## Purpose

When storage refused a file during an import, the certificate was saved without it. A second import skipped the certificate as existing and never tried the file again.

## Changes

- `backend/src/data-transfer-import.ts`: an existing certificate that has no file gets the one in the backup. The row still counts as skipped, nothing else in it changes, and the file counts in `files.restored`.
- A file that exists is never replaced or deleted. The row is asked before the upload and again in the write (`file_key IS NULL`). If the owner uploads a file in between, theirs stays and the import removes only the copy it has just made.
- The import dialog on the Settings page, the API document and the data model say so.

## Limits

- A certificate whose file the owner removed on purpose looks the same as one whose upload failed, so importing an older backup brings that file back.
- Only certificates without a stored file are covered. A row that names a file which is gone from storage is left alone.

## Verification

- `data-transfer-import.test.ts` and `openapi.test.ts`: 27 passed. `frontend/src/data-transfer.test.tsx`: passed.
- Type checks, ESLint and Prettier on the change: pass. Bundle: entry 180.5 of 184 KiB, total 237.5 of 240 KiB, unchanged.
- Not run here: the integration tests, because PostgreSQL is not running on this PC, and the full suite. CI runs the new `data-transfer-import-files.integration.test.ts`: failing storage and then a working one, a different file that is kept, and an upload during the import.
- No browser check: one sentence in an existing dialog changed.
