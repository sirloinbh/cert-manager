# #314 Run the backend tests one file at a time

## Why

Two DB integration tests failed at random: "the backup carries the Level data" (the import answered 400 with "A related item does not exist or is still in use") and "the export holds every row of each included table" (a table's rows differed from the expected set). Both read or re-import whole tables, while `tsx --test` runs the test files in parallel on one database and other files create and delete certifications, attempts and tasks at the same time. The sync PR #313 failed once on the first test and passed on a re-run; main was green before and after.

## Changes

| File                   | Change                                                                    |
| ---------------------- | ------------------------------------------------------------------------- |
| `backend/package.json` | The test script runs `--test-concurrency=1`, as plan-routine already does |

## Verification

With a PostgreSQL 17 container and the migrations applied: before the change, 3 full runs gave 1 pass and 2 failures (one on the export test, one on a different table of the same test); after it, 5 runs in a row gave 147 passed, 0 failed, about 22 s each.
