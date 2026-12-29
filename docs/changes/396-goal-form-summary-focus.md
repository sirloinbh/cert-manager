# Stop the goal form from showing an empty error summary on the first keystroke (#396)

Issue: [#396](https://github.com/sirloinbh/cert-manager/issues/396)

## Problem

Typing in the name or validity months field clears that field's problem by setting its key to `undefined`. The form built the error summary from the keys, so a clean form got a summary with one empty entry. The summary takes focus when it appears, so everything after the first character was lost.

## Changes

| File                                   | Change                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/certifications/form.tsx` | The summary gets only problems that have a message. Changing the validity choice clears the months problem, because the months field leaves with it |
| `frontend/src/certifications.test.tsx` | Typing with real key events keeps focus and shows no summary; a corrected field leaves the summary after a failed submit                            |

## Verification

- Both new tests fail on the old form (the name field loses its focus and text) and pass with the change. `frontend/src/certifications.test.tsx`: 24 passed.
- Frontend typecheck, ESLint and Prettier on the changed files: pass.
- The full `npm run check` was left to CI, because this PC is short of memory. The screen was not checked by hand in a browser.
