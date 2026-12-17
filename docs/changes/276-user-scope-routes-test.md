# #276 Stage 3: a two-user test for every route family

- Issue: https://github.com/sirloinbh/cert-manager/issues/276 (epic sirloinbh/project-standards#1321)
- Branch: `feat/276-two-user-route-tests`

## Purpose

Stages 1 and 2 scoped every table and the AI tools. This stage proves it for every route family with two users, and records what was checked in stage 3: the unique keys, the in-app restore and the jobs.

## Changes

- `backend/test/user-scope.integration.test.ts`: a new test with the non-superuser role. User A creates a certification, a study stage and task, an exam attempt, an alert and a course certificate. User B gets 404 on every read, write and delete of A's records and of A's parents (stages, tasks, attempts, plan), sees nothing of A in the lists, the search, the study-task summaries and the alerts, and when B imports A's export file the records land in B's account only; A keeps exactly one of each.

## Checked, no change needed

- Unique keys: no table has a key that spans people (018 notes this); `idempotency_keys` already holds the user id.
- Restore (project-standards#1631): the import is a merge ("keep existing") into the signed-in user's account. It inserts new rows with a new id and the `user_id` of the connection, deletes nothing and never takes ids from the file, so it cannot touch another user's rows.
- Jobs: cert-manager has no background job.
- Owner-only on purpose: the Level module (`/level`), whose tables are central.

## Verification

- Local Postgres 17: `tsx --test test/user-scope.integration.test.ts`, 4 pass; the other backend tests ran in CI.
- `tsc -p tsconfig.check.json`, eslint, prettier on the file: clean.
