# Idempotent creates (#282)

Part of the "Raise the engineering level" epic (project-standards#1329). Uses the shared module (project-standards#1466, docs/idempotency.md): the managed `backend/src/standard/idempotency.ts` (`features.idempotency`) and the synced `frontend/src/lib/retry-keys.ts`.

- `database/migrations/017_idempotency_keys.sql`: the shared `idempotency_keys` table (`backend/test/idempotency.test.ts` checks it equals `IDEMPOTENCY_SQL`).
- `backend/src/app.ts`: `idempotent(pool)` on `/api/certifications`, `/api/course-certificates`, `/api/study-stages` and `/api/user-actions`, which covers the goal, attempt, stage, task and course-certificate creates. Only a POST with an `Idempotency-Key` header is touched.
- `frontend/src/lib/create-key.ts` (`useCreateKey`, on `createRetryKeys`): the five create screens send the header and reset the key after success.
- Tests: `backend/test/idempotency.integration.test.ts` (same key twice: one row, same answer, `Idempotent-Replay`; another body 422; needs the database, so CI runs it), the migration test, a hook test.

Not done: the data import route and the nightly `purgeExpiredKeys` call.
