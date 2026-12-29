# #407: show the expiry dates a validity change replaces before saving

Issue: [#407](https://github.com/sirloinbh/cert-manager/issues/407)

## Purpose

Changing a goal's validity rewrites the expiry date of every passed or scored attempt, also a date typed by hand ([#140](140-named-sql-params-expiry.md)). The form gave no warning and only said "Saved".

## Changes

- `frontend/src/exam-attempt-data.ts`: `expiryChanges` lists the attempts whose date the server will rewrite, with the old and the new date.
- `frontend/src/certifications/form-pages.tsx`: when the validity differs from the saved goal, Save reads the attempts again and, if a date changes, asks first and lists each one. The success toast names the number of attempts changed.
- `frontend/src/certifications/form.tsx`: a submit that sent nothing (the question was cancelled) leaves the form usable.

The server rule is unchanged.

## Choices

- A validity change that alters no date (for example no passed attempt, or the same dates) is saved without a question.
- If the attempts cannot be read, nothing is saved and the form shows the error, so a date is never replaced unseen.

## Verification

- `vitest run src/exam-attempt-data.test.ts src/certifications.test.tsx`: 58 passed. Covered: the list of changes, the question, cancel, save, no question without a validity change, and a failed save.
- ESLint, Prettier and the frontend type check on the change: pass. `vite build` and the bundle budget: entry 177.5 of 184 KiB, total 230.1 of 240 KiB.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900. The question lists both dates, Cancel returns focus to Save, saving shows the toast, there is no sideways scroll and no page error.
- The full suite and the e2e tests run in CI, because this PC is short of memory.
