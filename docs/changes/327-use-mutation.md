# #327 Writes as mutations with targeted invalidation

- `use-data.ts`: new `useWrite` (a `useMutation`): `mutateAsync(variables)` resolves with the server's answer and throws its error, so dialogs still stay open with the reason. Options: `applied` patches the cached list with the saved row when the server answered, `optimistic` patches it before the answer and rolls back on failure, `invalidate` lists the other keys to refresh. The list key itself is always refreshed in the background (not awaited).
- Converted to `useWrite`: goal create, update, mark passed and delete; exam attempt save and delete; study plan stage/task save, delete and completion; course certificate save (including the file request) and delete; manual task completion.
- `optimistic` with rollback is used for deletes (attempt, stage/task, course certificate). Task completion keeps the synchronous `checking` overlay (`withChoices`) so the check and the progress move on the click, and goes back by itself when the save fails; a cache-level optimistic update would only start after a tick. Manual task completion stays visible and busy until the server answers (one completion at a time), then leaves the list.
- `useInvalidate` and `useEditableData`'s `reload(change)`/`also` are gone; `useEditableData` now only reads (`reload()` refetches).
- A mutation starts its request a tick after the click, so `study-plan.test.tsx` waits for both completion requests.
- Toasts: the default ones are at the top and do not touch the bottom tab bar. Bottom toasts (the manual task alert) now sit above it: `app.tsx` gives the Toaster a bottom offset of 3.5rem + safe area + 0.75rem (`feedback-states.test.tsx`).

Not checked in a real browser (no local DB on this Mac); covered by the screen tests.
