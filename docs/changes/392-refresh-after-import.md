# Refresh the screens after an import and count course certificates (#392)

Issue: [#392](https://github.com/sirloinbh/cert-manager/issues/392)

## Problem

Lists that were already loaded stay fresh for 30 seconds, and the import did not tell them that anything had changed, so the restored records were missing. The Settings page also had its own table list without course certificates: a backup with only those showed "has 0 rows" and "Added 0 rows".

## Changes

| File                                 | Change                                                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/data-transfer.tsx`     | The import is a `useWrite` mutation that refreshes every query when it ends, also after an error                       |
| `frontend/src/query-keys.ts`         | `queryKeys.all`, the key every other key starts with                                                                   |
| `frontend/src/data-transfer-data.ts` | Course certificates are in the table list, so they are counted and have a CSV link. An answer without them still works |

## Verification

- `frontend/src/data-transfer.test.tsx`: the CSV links, the course certificate counts, and a list on screen that loads again after a finished and after a failed import.
- The full `npm run check` was left to CI, because this PC is short of memory. The Settings page was not checked by hand in a browser; it gets one more link in a row that wraps, and the e2e menu page check covers its width.

## Limits

- After an error the lists load again once, at that moment. If the server finishes later than that, the rows appear with the next refresh.
