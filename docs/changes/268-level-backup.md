# Level data in the app backup (#268)

The JSON backup ("Export data (JSON)" on the Settings page) now carries the Level menu data, so the plan, results, plan changes, sub-goals and links survive a restore. It uses the central helper `backend/src/standard/level.ts` (project-standards#1283, #1285), which sync delivered. Nothing here holds a goal value.

## Format

The file keeps its version (1). It gains an optional top-level `level` section made by `exportLevel`: every Level table with its rows, ids included. Files made before this change have no `level` and still load. The per-table CSV export does not include Level.

## Restore (merge, keep existing)

`POST /api/data-transfer/import` restores the section with `restoreLevel(client, level, 'merge')` in the same transaction as the other tables:

- Into an empty Level menu the section is restored.
- When the Level menu already has data, the existing plan is kept and the section is skipped.
- A file without `level` leaves the Level data unchanged.
- A broken `level` section (for example `{ version: 9, tables: {} }`) is a 400 before anything changes.

The result carries a `level` entry (`restored`, `deleted`, `added` per table) only when the file had the section. The Settings screen adds "Level plan and results: restored." or "kept the existing plan." to its summary.

## Change

| File                                                    | Change                                                                                                                                 |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/data-transfer.ts`                          | `readExport` adds `level` from `exportLevel` in the same snapshot                                                                      |
| `backend/src/data-transfer-file.ts`                     | `level: levelBackup.optional()` in the import schema                                                                                   |
| `backend/src/data-transfer-import.ts`                   | Restores `level` in merge mode and reports it                                                                                          |
| `backend/src/openapi.ts`, `docs/openapi.json`           | Summaries mention the `level` section                                                                                                  |
| `frontend/src/data-transfer-data.ts`                    | Summary text for the Level result                                                                                                      |
| `backend/test/*`, `frontend/src/data-transfer.test.tsx` | Unit tests and a DB integration test (restore into an empty menu, file without `level`, broken section, a second merge keeps the plan) |

## Checks

See the PR for the commands and their results.
