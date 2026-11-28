# 237 Show earned course certificates as a gallery

- Issue: #237 (epic #234); API from #236 (PR #250)
- Branch: `feat/237-course-certificate-gallery`

## Purpose

The owner wants to display the certificates earned on the web. The API had no screen.

## Changes

- `frontend/src/course-certificate-data.ts`: types, API calls, `hoursText`, `newestFirst`.
- `frontend/src/course-certificates.tsx`: the Course certificates page. Cards (newest first, as the server orders them) show title, provider, hours, completion date, memo, and the certificate and course links (new tab, `noopener noreferrer`). Add and edit use a dialog with the shared `DateField` picker; delete uses the shared `ConfirmDialog`. Empty, loading and load-error states. A save error stays in the dialog with what was typed.
- `frontend/src/app.tsx`: `/course-certificates` page entry and a "Course certificates" menu item after Certifications.
- `frontend/src/app.test.tsx`: the menu order includes the new item.
- `frontend/src/course-certificates.test.tsx`: card order and details, links, empty and error states, create, edit, rejected save, delete and failed delete.
- `docs/design/scope-and-data-model.md`: screen added to section 3.

No API change.

## Verification

- `npm run check` (format, lint, contract, typecheck, tests, skills test, build): passed locally on 2026-11-29. DB integration tests skip locally and run in CI.

## Limits

- No certificate image or PDF upload yet (#238).
