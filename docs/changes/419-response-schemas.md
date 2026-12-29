# #419: describe what the API sends, and check it in the API tests

Issue: [#419](https://github.com/sirloinbh/cert-manager/issues/419)

## Purpose

`docs/openapi.json` described no success body, and no test compared an answer with it. A changed or leaked field, for example the storage key of a certificate file, would have passed every contract test.

## Changes

- `backend/src/responses.ts`: Zod schemas of the answers of the certification, exam attempt, study plan, course certificate and manual task routes.
- `backend/src/openapi.ts`: 28 of the operations name their answer with `response`. `docs/openapi.json` is regenerated.
- `backend/test/helpers.ts`: `withApi` checks every success answer with `expectResponse`. So all API tests, unit and integration, check the contract, and a new test does so without extra code.

## Limits

- Not described yet: `/api/health`, `/api/me`, `/api/me/summary`, `/api/settings`, `/api/grade-scales`, `/api/search`, and the export and import. The Level routes come from the central module.
- Only answers read through `withApi` are checked. The file upload tests use `fetch` directly.

## Verification

- All 16 API unit test files and `helpers.test.ts`: passed. A test shows that a `fileKey` in the answer, and a number sent as text, fail.
- ESLint, Prettier and the type check pass. The integration tests, which check real database rows against the schemas, run in CI.
