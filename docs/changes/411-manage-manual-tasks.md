# #411: add, edit, delete and undo manual tasks in the app

Issue: [#411](https://github.com/sirloinbh/cert-manager/issues/411)

## Purpose

The bell panel could only list and complete manual tasks. Adding one needed a hand-made API call, nothing could edit one, and a mistaken Done could not be taken back.

## Judgments

| Item                             | Judgment                                                                                                                                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tasks with a future reminder day | The list now answers every open task, and the panel shows these under "Later". Without that, a task added for next month would vanish and could not be corrected. The bell and the opening message count only today's ones |
| Undo                             | The completion is saved at once and Undo sends `completed: false`, so closing the app never loses a completion                                                                                                             |
| Delete                           | Asks first, because the row is gone for good                                                                                                                                                                               |
| Form in its own chunk            | The bell is in the entry bundle, the form is rarely opened. It is loaded with the pages when the browser is idle                                                                                                           |

## Changes

- `backend/src/routes/user-actions.ts`: new `PUT /api/user-actions/:id`; `GET` no longer leaves out future reminder days. `docs/openapi.json` is regenerated.
- `frontend/src/user-actions.tsx`, `user-action-form.tsx`, `user-action-data.ts`: Undo, "Add manual task", edit, delete, "Later".
- `frontend/src/app.tsx`: toasts take clicks while a panel is open. An open panel turns pointer input off outside itself, so a click on Undo went through the toast.

## Verification

- `backend/test/user-actions.test.ts`: 7 passed. `frontend/src/user-actions.test.tsx`: 28 passed (7 new: undo, failed undo, add with a retry, later, edit, delete, failed delete).
- The integration tests (`user-actions`, `user-scope`) are extended and run in CI; they are skipped on this PC.
- Chrome with fake API answers, 390×844 and 1440×900: add, cancel and confirm a delete, and Undo by mouse with the panel staying open. Focus goes back to the button that opened the dialog, and to the panel title after a delete. No horizontal overflow, no console errors.
- Bundle: entry 179.4 of 184 KiB, total 230.8 of 240 KiB.

## Limits

- While the panel is open, the keyboard cannot reach the Undo toast, because focus stays inside the panel. Closing the panel within the 6 seconds makes it reachable.
- A completed task is not listed, so it can be reopened only from the toast.
