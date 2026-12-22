# #372 The `schedule_items` tool for the personal assistant

project-standards#1722 (parent project-standards#1712). Contract: project-standards `docs/ai-tools.md`, "The `schedule_items` tool".

| File                                        | Change                                                                                                                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/schedule-items.ts`             | `scheduleRange` (two dates, in order, at most 62 days), `toScheduleItems` (pure mapping, date order, titles cut to 60 characters, at most 200 items) and `scheduleItems` (three indexed queries, one after another) |
| `backend/src/ai-tools.ts`                   | Registers the read-only `schedule_items` tool                                                                                                                                                                       |
| `backend/test/schedule-items.test.ts`       | Mapping, order, the target and attempt de-duplication, cuts, range rules                                                                                                                                            |
| `backend/test/ai-tools.integration.test.ts` | The tool list includes `schedule_items`                                                                                                                                                                             |

## What is returned

| Source                                                                                  | `id`                             | `kind`  | `fixed` | `status`                                              |
| --------------------------------------------------------------------------------------- | -------------------------------- | ------- | ------- | ----------------------------------------------------- |
| Exam attempts                                                                           | `exam-attempt-<id>`              | `exam`  | `true`  | `planned` while the outcome is `waiting`, else `done` |
| Target exam dates without an attempt that day, of goals not yet taken, passed or failed | `target-exam-<certification id>` | `exam`  | `true`  | `planned`                                             |
| Study tasks with a due date                                                             | `study-task-<id>`                | `study` | `false` | `done` when completed                                 |

Titles: `<certification> exam`, `<certification> exam (target)`, `<certification>: <task>`. The attempt memo is never read. Every item links to `/certifications/<id>`; `minutes` is `null` (the app keeps no lengths). The app keeps no application or result dates, so none are returned.

## Checks

- `npm test -w backend`: 143 pass, 0 fail (DB integration tests run in CI)
- `npm run lint`, `npm run typecheck -w backend`, Prettier
