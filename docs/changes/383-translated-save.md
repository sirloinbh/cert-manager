# #383 Keep the page when a translated form is saved

Issue: https://github.com/sirloinbh/cert-manager/issues/383

## Why

Saving a course certificate on the deployed app, on a page Chrome had translated, saved the data but left a blank page. `SaveButton` inserted its spinner in front of a bare text label. Translation replaces that text node with a `<font>` element, so React's `insertBefore` threw `NotFoundError` and the app unmounted. Found on 2026-12-26 during the file test for sirloinbh/shared-aws-infrastructure#136.

## Changes

- `frontend/src/components/save-button/save-button.tsx`: the label sits in its own `<span>`, which translation keeps.
- `frontend/src/components/save-button/save-button.test.tsx`: a regression test swaps the label text for `<font>` before the spinner appears.

## Verification

- The new test failed before the fix with `NotFoundError: The child can not be found in the parent.` and passes with it.
- `npm run check` passed locally. The DB integration tests need `TEST_DATABASE_URL`, which was not set, so they run in CI.

## Limits and follow-up

- `ConfirmDialog` and five other shared components have the same pattern. They are centrally managed: sirloinbh/design-system#339. Until that reaches this app, confirming a delete on a translated page can still blank it.
