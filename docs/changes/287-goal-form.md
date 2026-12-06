# #287 Goal form with segmented choices, quick dates, steppers and a sticky save bar

- Issue: https://github.com/sirloinbh/cert-manager/issues/287
- Branch: `feat/287-goal-form`

## Changes

- `frontend/src/certifications/form.tsx`:
  - Category, status and validity are the kit `SegmentedControl` (3, 6 and 3 choices) instead of select boxes.
  - Target exam date is the kit `DateField` (text or calendar) with chips In 1 month, In 3 months and In 6 months.
  - Target score and validity months are the kit `NumberInput` (− and +).
  - The form checks the certification name and the validity months before sending: each problem shows under its field (`FieldError`, `aria-invalid`) and all are listed in the kit `ErrorSummary`, which takes focus; editing a field clears its message. Server errors still show in the notice.
  - Save and Cancel are in the kit `StickyActionBar`, above the bottom tab bar on a phone.
- Tests: `certifications.test.tsx` (segmented choices, summary and marked fields, quick chips, stepper, server error kept).

## Not done

- The kit `QuickDateChips` has only past ranges (Today, Last 7 days...), so the future chips are local buttons using `addMonths`.
- The grade scale and target grade selects stay native: they list the grade scales from the server (not a fixed 3 to 6 choices).
- Needs a visual check at 390 px.
