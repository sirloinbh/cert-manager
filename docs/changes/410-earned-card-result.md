# #410: result and validity on Earned cards

Issue: [#410](https://github.com/sirloinbh/cert-manager/issues/410)

## Purpose

An Earned card showed "Passed" and the old target exam date, so a lapsed score and a valid certificate looked the same.

## Changes

- `frontend/src/certifications/earned-details.tsx`: each Earned card shows the date and the score or grade of the newest passed or scored attempt, and the validity line of the goal page (state, last valid day, days left and the bar). Without a score or grade it names the outcome. A goal without such an attempt says "No result recorded".
- `frontend/src/certifications/list.tsx`: uses it in the Earned view instead of the target exam date. To earn cards are unchanged.

All cards share the request that the dashboard already uses.

## Verification

- `vitest run src/certifications.test.tsx`: 25 passed. New: a valid, an expiring and an expired certificate, and one without a result, from one request.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900: the four kinds of card, no sideways scroll.
- ESLint, Prettier and the frontend type check on the change: pass. Bundle: entry 177.4 of 184 KiB, total 229.9 of 240 KiB.
- The full suite and the e2e tests run in CI, because this PC is short of memory.
