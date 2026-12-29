# Restore every row when a backup holds rows with the same natural key (#390)

Issue: [#390](https://github.com/sirloinbh/cert-manager/issues/390)

## Problem

The import looked up every file row in the live table inside the loop that also inserted, so a row added a moment earlier from the same file counted as already existing. Two valid rows with one key (two tasks with the same title in a stage, two attempts on one date) became one, even on an empty database, and the lost row was reported as "already existed".

## Rule

The natural keys of [#211](211-import-data.md) stay. What changes is that rows now pair **one to one**, in all six tables:

- A file row matches only a row that was in the database before the import wrote to that table, and only one that no other file row has matched.
- Rows that share a key pair by creation time first, which export and import both keep. Twins therefore stay apart when their order changed, and when one of them was deleted, that one comes back.
- What is left pairs in order: by position for stages and tasks, by id for the rest.
- A file row without a partner is added. Existing rows are still never overwritten.

## Changes

| File                                                          | Change                                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `backend/src/data-transfer-import.ts`                         | `matchExisting` pairs a whole table before its first insert; the six tables use it |
| `backend/test/data-transfer-import-twins.integration.test.ts` | Twins in every table: full restore, second import, reorder, one twin deleted       |

## Verification

- Backend typecheck and ESLint on the changed files: pass. `backend/test/data-transfer-import.test.ts` (fake pool): 20 passed.
- DB integration tests, including the new ones: not run locally (PostgreSQL is stopped on this PC and memory is short), so CI runs them. The full `npm run check` was left to CI for the same reason.

## Limits

Rows a past import already dropped are not recovered by themselves; importing the same backup file again now adds them.
