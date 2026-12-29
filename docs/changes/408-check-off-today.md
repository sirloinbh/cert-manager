# #408: check tasks off on the Today page

Issue: [#408](https://github.com/sirloinbh/cert-manager/issues/408)

## Purpose

Today is the start page and lists the tasks due, but completing one meant opening its goal and scrolling to the study plan.

## Changes

- `frontend/src/study-plan/today-tasks.tsx`: every row has a checkbox. A checked task leaves the list at once, and its toast offers Undo for 6 seconds. If the save fails the task comes back with the reason. The title is still the link to the goal.
- The write refreshes today's tasks, the week, the progress and the goals with their study plans.
- After a check the focus goes to the "Today's tasks" heading, because the row with the checkbox is gone.

## Verification

- `vitest run src/study-plan.test.tsx`: 26 passed. New: complete and undo on Today, and a failed save.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900. Checking and undoing work, the checkbox can be tapped 20px around its middle, and there is no sideways scroll.
- ESLint, Prettier and the frontend type check on the change: pass. Bundle: entry 177.9 of 184 KiB, total 229.7 of 240 KiB.
- The full suite and the e2e tests run in CI, because this PC is short of memory.
