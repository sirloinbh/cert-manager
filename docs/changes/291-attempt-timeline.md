# #291 Attempts on a timeline with a validity bar

- Issue: https://github.com/sirloinbh/cert-manager/issues/291
- Branch: `feat/291-timeline`

## Changes

- `frontend/src/exam-attempts/attempts.tsx`: a goal's attempts are the kit `Timeline`, newest first, each entry with its date, the outcome badge (also read out as the entry's status), the score or grade, and the edit and delete buttons.
- `frontend/src/exam-attempts/attempt-display.tsx`: `ValidityBar` draws the window from the exam day to the last valid day, filled up to today; `ExpiryLine` (the badge Valid, Expiring soon or Expired, the date and the countdown in words) now includes it. The bar is `aria-hidden`: the words carry the state.
- `frontend/src/exam-attempts/expiring.tsx`: the dashboard's Expiring soon card shows the same bar under each goal's date.
- Test: `exam-attempts.test.tsx` (bar width and that the state stays in words).

## Not done

- The kit has no bullet chart or countdown component; the validity bar and the existing "N days left" text stand in for them.
- Needs a visual check at 390 px.
