# #400: a version for each certificate file

Issue: [#400](https://github.com/sirloinbh/cert-manager/issues/400)

## Purpose

The image address depended only on the record, so a replaced image kept showing the old one. The answer had no validator either, so every load read the whole file from S3 and sent it again.

## Changes

- `backend/src/data/course-certificates.ts`: a course certificate answers `fileVersion`, a hash of the storage key (null without a file). Every upload gets a new key, so also a new version. The key itself still never leaves the server.
- `backend/src/routes/course-certificates.ts`: the file is sent with the version as its `ETag`. A request that already has that version gets a 304 without a read from storage. An error answer carries no version, so a browser does not keep it.
- `frontend/src/course-certificate-data.ts`, `frontend/src/course-certificates.tsx`: the image and the View PDF link add `?v=<version>`. The preview has a fixed height, so the cards do not jump while images load.

No migration: the version is computed from the stored key.

## Verification

- `course-certificates.test.ts` (backend): 15 passed. New: the 304 without a storage read, a replaced file sent again, and no version on a missing file or a storage failure.
- `course-certificates.integration.test.ts`: extended with the version from the database. Skipped here because the local PostgreSQL is stopped; it runs in CI.
- `vitest run src/course-certificates.test.tsx`: 15 passed. New: a replaced image gets a new address.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900. The card shows the new image after a replace without a reload, and a wide and a tall image both take 192px.
- ESLint, Prettier and both type checks on the change: pass. The full suite and the e2e tests run in CI, because this PC is short of memory.
