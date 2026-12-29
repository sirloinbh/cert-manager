# Cover the hidden Delete button fully on study task rows (#397)

Issue: [#397](https://github.com/sirloinbh/cert-manager/issues/397)

## Problem

A study task row can be swiped open to a Delete button that lies behind it and deletes at once. The row's vertical padding was on the outer box, which only the button fills, so two 8px red strips stayed visible and could be tapped on a closed row.

## Changes

| File                                   | Change                                                                                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/study-plan/task-row.tsx` | The padding is on the row that covers the button. It is 10px instead of 8px, so the 44px tap height of the checkbox is not cut on a task with a date |
| `e2e/study-task-row.spec.ts`           | At 390 and 1440px, no point of the Delete button's area can be hit on a closed row, and the checkbox keeps its tap height                            |

## Verification

- Typecheck, ESLint and Prettier on the changed files, and `frontend/src/study-plan.test.tsx`.
- The new e2e check needs a database and the dev servers, so it runs only in CI: this PC is short of memory and its PostgreSQL is stopped. The row was not looked at by hand.
- CI ran the check on the old row first (the commit with only the test, PR #427): it failed at both widths, because the button could be tapped along the row's edge.

## Limits

- The left edge of the checkbox tap area is still cut by the swipe box, as before; the reorder grip starts right beside it. Moving the checkbox in would take 14px from the title on a phone.
