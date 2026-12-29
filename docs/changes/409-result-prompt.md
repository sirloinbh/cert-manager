# #409: ask for the result once an exam date has passed

Issue: [#409](https://github.com/sirloinbh/cert-manager/issues/409)

## Purpose

When the target exam date passed, a goal still in a preparing status dropped off Upcoming exams and the summary card, and nothing asked for the result. If it was the only dated goal the card said "No exam date set".

## Changes

- `frontend/src/exam-attempts/exam-results.tsx`: the Today page shows "Exam date passed: record the result" for each planned, studying or registered goal whose exam date is before today and that has no attempt on or after that date. Its link opens the goal with the attempt form filled with that date (`?record=result`, taken out of the address at once).
- `frontend/src/dashboard-kpis.tsx`: "No upcoming exam" when a goal has a date but none is ahead.
- `frontend/src/exam-attempts/attempts.tsx`, `frontend/src/certifications/detail.tsx`: after a Pending or Failed attempt is saved, the page offers the goal status Taken or Failed through the existing status route, like Passed before.

## Choices

- The status is offered only when it moves the goal forward (Pending from a preparing status, Failed also from Taken). It is not offered for an attempt still to come, or for one before an exam the goal is still heading for, for example an old failed try.
- The prompt reads the attempts of each past-dated goal, usually none or one, so the API did not change.
- If the goals or attempts cannot be read the prompt is left out.

## Verification

- `vitest run` on `exam-attempts`, `grade-scales`, `study-pace`, `user-actions`, `feedback-states`, `study-plan`, `app`, `search` and `first-run-guide`: 125 passed. Two older tests that saved a Pending attempt now save a score, because Pending asks the new question.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900. The prompt, the prefilled form with the focus inside it, the Taken question and the summary card work, with no sideways scroll.
- ESLint, Prettier and the frontend type check on the change: pass. Bundle: entry 178 of 184 KiB, total 230.3 of 240 KiB.
- The full suite and the e2e tests run in CI, because this PC is short of memory.
