# #413 and #405: search more records, and failed number cards

Issues: [#413](https://github.com/sirloinbh/cert-manager/issues/413), [#405](https://github.com/sirloinbh/cert-manager/issues/405). Two small cards in one pull request, because the shared CI queue is slow.

## Purpose

- The top bar search found only certification goals, although the README promised a search across the records.
- The dashboard's number cards said "Loading" after a failed request, and nothing in the Summary view could load the week again.

## Changes

- `backend/src/routes/search.ts`: also searches course certificates (title, provider, memo), study stages and study tasks (title). A course certificate opens the gallery; a stage or a task opens its goal. Each snippet starts with the record type, for example "Study task · CKA · Week 1".
- `frontend/src/dashboard-kpis.tsx`: a card whose request failed says "Could not load". The week card also has a "Try again" button; the lists below already offer one for the other two requests.
- `README.md` and the API document name the searched records.

Row-level security keeps every branch to the signed-in user's rows, as before.

## Verification

- `backend/test/search.test.ts` and `openapi.test.ts`: 13 passed.
- `frontend/src/certifications.test.tsx`: 30 passed. New: two failed cards say so, and the week card loads again and takes the focus.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900: the failed card and its button, loading again, search results of the new types, no sideways scroll.
- Type checks, ESLint and Prettier on the change: pass. Bundle: entry 180.5 of 184 KiB, total 236.1 of 240 KiB.
- Not run here: the integration tests, because PostgreSQL is not running on this PC, and the full suite. CI runs them: `search.integration.test.ts` finds each new record type on real tables, and `user-scope.integration.test.ts` checks that a second user finds none of them.
