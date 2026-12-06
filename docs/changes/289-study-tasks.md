# #289 Reorder study tasks, delete with undo, swipe to delete

- Issue: https://github.com/sirloinbh/cert-manager/issues/289
- Branch: `feat/289-study-tasks`

## Changes

- `backend`: `PUT /api/study-stages/:id/tasks/order` takes `{ taskIds }` (every task of the stage, once) and numbers them again in one transaction under the stage row lock; 409 when the stage has other tasks than these (one was added or deleted elsewhere), 404 for a missing stage, 400 for a bad list. `docs/openapi.json` regenerated; `backend/test/study-plans.test.ts` covers the cases.
- `frontend/src/study-plan/study-plan.tsx`: each stage's tasks are a kit `SortableList` (grip to drag with mouse or touch, or Space and the arrow keys); a drop shows at once (`withTaskOrder`) and goes back if the save fails.
- Delete has no confirm dialog now: the task leaves the list at once and a kit undo toast offers Undo for 6 seconds. The DELETE request is sent when the toast ends, or when the page is left, so Undo restores the task in its old place without any restore endpoint. A failed delete brings the task back with the reason.
- `task-row.tsx`: the row is a kit `SwipeToDelete` (a shortcut on a phone; the trash button stays).
- Checking a task was already optimistic and rolls back on failure (#327), so it is unchanged.
- Tests: `study-plan.test.tsx` (undo, delete when the page is left, keyboard reorder).

## Not done

- Stages cannot be reordered, and deleting a stage keeps its confirm dialog (it deletes its tasks too).
- Progress ring in the stage header: the kit has no ring, only the progress bar the stage already shows.
- A task deleted while another is still waiting for its undo is sent last-in-order; a pending delete is not part of the order request's position of that task (it is kept at the end of the list sent).
- Needs a visual check at 390 px (swipe and grip).
