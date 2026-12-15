# #276 Stage 2: user_id and row-level security on the tables of user data

- Issue: https://github.com/sirloinbh/cert-manager/issues/276 (epic sirloinbh/project-standards#1321; also project-standards#1631)
- Branch: `feat/276-user-scope-tables`

## Purpose

Every table of user data gets a `user_id` and a row-level security policy, so one user cannot read, change or export another's rows. Builds on stage 1 (`app.user_id` set per request).

## Changes

- `database/migrations/018_user_scope.sql`: for `certifications`, `exam_attempts`, `study_stages`, `study_tasks`, `user_actions`, `audit_log` and `course_certificates`: `user_id` (default: the connection's `app.user_id`, else `'local'`), existing rows to the owner (database setting `app.owner_id`; the file fails and changes nothing when rows exist and it is not set), `NOT NULL`, index, `ENABLE` and `FORCE ROW LEVEL SECURITY`, policy `<table>_user_isolation`. No unique key spans people, so none changes.
- Shared on purpose, no `user_id`: `app_settings`, the central Level module tables; `idempotency_keys` already holds the user id the API gives it.
- `backend/src/user-scope.ts`: `dbIsolated`, `accessFromEnv` (refuses to start without `OWNER_USER_ID` while the role skips row-level security), `userScope(access)`: while the role skips row-level security only the owner is let in; `/level` is the owner's alone either way.
- `backend/src/data-transfer.ts`, `data-transfer-import.ts` (project-standards#1631): another user's file has no Level section and their import never touches the Level tables.
- `backend/src/app.ts`, `server.ts`, `compose.yaml`: the access rule and `OWNER_USER_ID`.
- Tests: `user-scope.integration.test.ts` (a real non-superuser role: user B cannot read, delete or export user A's rows; a non-owner gets 403 on a role that skips row-level security; every table is shared on purpose or scoped with a forced policy).

## Before the merge (user steps, in this order)

1. On the server: `ALTER DATABASE <the app database> SET app.owner_id = '<owner's shared-auth user id>'`.
2. In the app's `.env` on the server: `OWNER_USER_ID=<the same id>`. Without it the new API refuses to start and the deploy rolls back.

## Not done (stage 3)

- The AI tools run without a request user. Until they get one, the database role must stay one that skips row-level security (the current compose user). The non-owner role is a user step after stage 3.

## Verification

- Local Postgres 17: `tsx --test test/*.test.ts`: 166 tests, all pass.
- `tsc -p tsconfig.check.json`, eslint (src and test), prettier: clean. CI runs the full suite and e2e.
