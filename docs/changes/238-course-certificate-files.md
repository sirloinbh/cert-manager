# 238 Attach a certificate image or PDF to a course certificate

- Issue: #238 (epic #234). Storage decision: S3 like Money Ledger (comment on #238). Bucket and key work: sirloinbh/shared-aws-infrastructure#136 (`[Manual]`).
- Branch: `feat/238-course-certificate-files`

## Purpose

A link can break; the owner may want the certificate itself on display.

## Changes

- `database/migrations/015_course_certificate_files.sql`: nullable `file_key` and `file_type` on `course_certificates`, set together, type limited to PNG, JPEG, PDF.
- `backend/src/storage.ts`: `ObjectStorage` interface and an in-memory implementation (same shape as Money Ledger's).
- `backend/src/routes/course-certificates.ts`: `PUT/GET/DELETE /api/course-certificates/:id/file`. Upload takes the raw bytes with a PNG, JPEG or PDF content type, up to 5 MB, and also checks the first bytes against the type. A replaced file and the file of a deleted record are removed from storage. The record answers `fileType` (null: no file). Downloads are served with the stored type, `nosniff` and a sandboxing CSP. No storage configured: the file calls answer 503 "File storage is not set up".
- `backend/src/app.ts`: `createApp` option `storage`. `backend/src/openapi.ts` and `docs/openapi.json`: the three routes.
- `frontend`: the form has a certificate file field (type and size checked in the browser, the server checks again) and a "Remove the current file" choice. Cards show an image preview or a "View PDF" link. If the file step fails, the record stays saved and a message says the file was not changed.
- `frontend/src/test/fake-routes.ts`: the fake `fetch` no longer parses a non-string body, so a file upload can be tested.
- Tests: backend `course-certificates.test.ts` (upload of each type, replacement, refusals: type, size, empty, mismatching content, missing record, no storage, delete with the file) and an integration test for CI; frontend `course-certificates.test.tsx`.
- `docs/design/scope-and-data-model.md`: the columns and the file rules.

## Verification

- `npm run check` (format, lint, contract, typecheck, tests, skills test, build): passed locally on 2026-11-29. DB integration tests (including the new file test and migration 015) skip locally (no PostgreSQL on this Mac) and run in CI.

## S3 adapter (added after the user approved the package)

- `npm install -w backend --ignore-scripts @aws-sdk/client-s3@3.1178.0` (approved by the user, relayed by the coordinator and confirmed in the terminal). `backend/package.json` and `package-lock.json` changed; npm also sorted the dependency keys.
- `backend/src/storage-s3.ts`: S3 storage (private bucket, AES256), made from `FILE_BUCKET`; region and credentials from the standard AWS variables. `backend/src/server.ts` wires it; without `FILE_BUCKET` the file calls answer 503. `.env.example` and `compose.yaml` pass the four variables through.
- `backend/test/storage-s3.test.ts`: the env switch (no AWS call).

## User steps after merge

- Bucket, IAM user and key, server env values and the backup decision: sirloinbh/shared-aws-infrastructure#136. Until then the app answers 503 on file calls and everything else works.

## Limits

- Files are not in the data export. Bucket, IAM, env vars and backup: sirloinbh/shared-aws-infrastructure#136.

## Fix after CI

- CI's `knip` step flagged the `maxFileBytes` exports as unused; they are no longer exported.
