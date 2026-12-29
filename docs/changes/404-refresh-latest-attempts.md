# #404: refresh the latest attempts after a goal is edited

Issue: [#404](https://github.com/sirloinbh/cert-manager/issues/404)

## Purpose

Saving a goal can change the expiry dates of its attempts on the server. The Dashboard and "Expiring soon" kept the old dates and the old goal name for up to 30 seconds.

## Changes

- `frontend/src/certifications/form-pages.tsx`: saving a goal also refreshes the latest attempts, as the detail page already does for a status change and a delete.
- `frontend/src/certifications.test.tsx`: opens the Dashboard, edits the validity, goes back and expects a second request for the latest attempts.

## Verification

- `certifications.test.tsx`: passed. The new test fails without the fix.
- ESLint, Prettier and the type check pass. No browser check: the screens do not change, only when they read.
