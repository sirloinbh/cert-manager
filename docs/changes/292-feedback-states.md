# #292 Loading, error, offline and not-found states

- `components/error-state`: a failed load shows the server's reason and a Try again button (built on `LoadFailed`) on the goal list, the goal detail and edit pages, and every dashboard card (upcoming exams, expiring, today's tasks, plan progress, week and weeks pages). `useData` and `useEditableData` now give `retry` on the error state.
- `components/offline-banner` + `lib/use-online.ts`: a banner at the top of the page while the browser is offline, driven by the `online`/`offline` events (mounted in `app.tsx`).
- `components/save-button`: the submit button of the goal, attempt, plan item and course certificate forms. It is disabled while saving and shows its spinner only after 300 ms (no flash on a quick save). While offline it ignores clicks, keeps focus and says why ("You are offline. Saving is paused.").
- `components/not-found`: an unknown goal id (detail and edit pages) shows "Goal not found" with a link back to the list.
- Toasts: create, update and delete already confirm with a toast on goals, attempts, plan stages and tasks, course certificates and manual tasks; nothing was missing.

Not checked in a real browser at 390x844 / 1440x900 (no local DB on this Mac); covered by `feedback-states.test.tsx` and the existing screen tests.
