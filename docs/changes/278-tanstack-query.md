# #278 Data loading moves to TanStack Query

`use-load.ts` (`useLoad`, `useReloading`) and its tests are deleted. Screens now read through the shared QueryClient that `app.tsx` already mounted.

- `query-keys.ts`: one place for every key. Keys start with the API path, so `queryKeys.goals` also covers one goal, its attempts and its plan.
- `use-data.ts`: `useData` (read), `useEditableData` (a list that is edited on the page: `reload(change)` shows the saved row at once, then refetches; a failed refresh keeps the rows and reports the error) and `useInvalidate` (refresh keys after a write).
- Goals are one key, so the list, the dashboard card, the weekly pages and the goal form share one `GET /api/certifications` (test in `certifications.test.tsx`).
- Grade scales have a one-day `staleTime`, so they load once per session, not once per form.
- Writes invalidate only what they touch: goal create/update/status/delete refresh goals, tasks and latest attempts; plan edits refresh the plan and tasks; attempt edits refresh the attempts and latest attempts.
- Test setup turns query retries off so a failed load shows its error at once (`lib/query.test.tsx` keeps the real defaults).

Not done: the write calls are still plain async functions followed by invalidation, not `useMutation`. Their dialogs already handle pending/error state, and moving them is better done together with the toast work in #292.

Not checked in a real browser (no local PostgreSQL on this Mac); covered by the screen tests.
