# #398: take the Undo toast away when its delete is sent

Issue: [#398](https://github.com/sirloinbh/cert-manager/issues/398)

## Purpose

Leaving a goal page sends every task delete that was still waiting, but the Undo toast stayed on the next page for up to 6 seconds, and its button did nothing.

## Changes

- `frontend/src/study-plan/study-plan.tsx`: each waiting delete keeps the id of its toast. When the page is left, the delete is sent and the toast is dismissed.
- `frontend/src/study-plan.test.tsx`: deletes a task, goes to the certification list with the toaster still mounted, and expects one delete request and no Undo button.

## Verification

- `vitest run src/study-plan.test.tsx`: 24 passed. The new test fails without the fix: the Undo button is still there after 2 seconds.
- ESLint, Prettier and the frontend type check on the change: pass. The full suite, the build and the e2e tests run in CI, because this PC is short of memory.
- No browser check: the change only removes a toast, and the screen test mounts the whole app with its toaster.
