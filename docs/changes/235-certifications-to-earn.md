# 235 Show the certifications still to earn

- Issue: #235 (epic #234)
- Branch: `feat/235-certifications-to-earn`

## Purpose

The Certifications page mixed every status by category. The owner wants to see what is still ahead.

## Changes

- `frontend/src/certification-data.ts`: `certificationViews`, `asCertificationView` and `inView`. Earned is status `passed`; To earn is every other status (planned, studying, registered, taken, failed). Server order (category, nearest exam, goals without a date last) is kept.
- `frontend/src/certifications.tsx`: a To earn / Earned switch on the list, kept in the URL as `?view=earned` (To earn is the default and has no query). Each To earn row shows the exam date with days left (or "Exam date not set"), the target score, and study plan progress from `GET /api/study-tasks/progress` ("N of M tasks done" or "No study plan yet"). Each view has its own empty state. If the progress request fails, rows show "No study plan yet" instead of failing the list.
- `frontend/src/certifications.test.tsx`: filtering by status, `?view=` round trip, no-date ordering, row details, both empty states. The first list test no longer expects the passed goal in the default view.
- `frontend/src/grade-scales.test.tsx`: stubs `GET /api/study-tasks/progress`, which the list now requests (the fake `fetch` fails on unknown requests).

No API change.

## Verification

- `npm run check` (format, lint, contract, typecheck, backend and frontend tests, skills test, build): passed locally on 2026-11-29. DB integration tests skip locally (no PostgreSQL on this Mac) and run in CI.

## Limits

- A failed progress request is not reported on the list; the plan line says "No study plan yet".
