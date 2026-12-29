# Let a large restore finish and run one import at a time (#391)

Issue: [#391](https://github.com/sirloinbh/cert-manager/issues/391)

## Problem

The import request was cancelled after the default 30 seconds, although the server accepts 64 MB and keeps working after the browser gives up. The page then reported a timeout, and a second try ran beside the first one. Neither saw the other's rows, so everything was added twice.

## Changes

| File                                  | Change                                                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/data-transfer-data.ts`  | The import has no client timeout, like the export. The proxy's 300 seconds is the limit                                                      |
| `backend/src/data-transfer-import.ts` | `mergeImport` first takes a transaction lock for the signed-in user. A second import waits for the first, then finds its rows and skips them |

## Verification

- `frontend/src/data-transfer.test.tsx`: neither the export nor the import request is cancelled after 10 minutes. The import case fails without the change.
- `backend/test/data-transfer-import.test.ts` (fake pool): the lock is taken before anything is read.
- `backend/test/data-transfer-import-concurrent.integration.test.ts`: the first import is held inside its transaction until the second waits for the lock; each row and the file exist once. PostgreSQL is stopped on this PC, so this one runs only in CI.
- The full `npm run check` was left to CI, because this PC is short of memory.

## Limits

- The lock covers imports only. A record typed in by hand during an import can still have the same name as an imported one, which is valid data.
- An import longer than the proxy's 300 seconds still shows an error. The server finishes it, and trying again adds nothing twice.
