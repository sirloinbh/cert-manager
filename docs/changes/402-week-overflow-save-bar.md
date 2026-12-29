# #402: Week exam line overflow and the hidden Save bar

Issue: [#402](https://github.com/sirloinbh/cert-manager/issues/402)

## Purpose

A long exam name in the Dashboard Week view pushed the page sideways on a phone. The goal form's sticky Save bar lay behind the bottom tab bar between 640 and 767px, because the bar moved down at `sm` while the tab bar is hidden only from `md`.

## Changes

- `frontend/src/plan-weeks.tsx`: the exam line is a flex row like the task line, so the name is shortened with an ellipsis.
- `frontend/src/certifications/form.tsx`: the Save bar moves to the bottom edge at `md`.
- `e2e/long-goal-name.spec.ts`: the Week view at 360px with a 50 character goal name, and Save and Cancel of the goal form at 390, 700 and 900px.

## Verification

- Browser: the built app in headless Chrome with fake API answers at 360, 390×844, 700 and 1440×900. Before the change the Week view was 6px too wide at 360px and Save was covered at 700px; after it neither happens at any of these sizes.
- ESLint, Prettier and the frontend and e2e type checks on the change: pass.
- The new e2e test and the full suite run in CI: the local PostgreSQL is stopped and this PC is short of memory.
