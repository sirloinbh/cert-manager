# #406: count overdue tasks in the today_summary tool

Issue: [#406](https://github.com/sirloinbh/cert-manager/issues/406)

## Purpose

The home screen's `today_summary` ([#296](296-today-summary.md)) counted only tasks due exactly today. With nothing but overdue tasks it said "Nothing due or done today", while the Today page it links to lists them.

## Changes

- `backend/src/today-summary.ts`: open tasks due before the date are counted as "Overdue" in the items and at the end of the headline, and they make the day not empty. The answer still holds counts only, no name or title.
- `backend/test/today-summary.test.ts`: only overdue tasks, and overdue together with tasks due today.
- `backend/test/today-summary.integration.test.ts`: one overdue task in the database, on its own day, and after it is done.

## Verification

- `today-summary.test.ts`: 4 passed. `today-summary.integration.test.ts` was skipped here because the local PostgreSQL is stopped; it runs in CI with the rest of the suite.
- ESLint, Prettier and the backend type check on the change: pass.
- No browser check: no screen of this app changes.
