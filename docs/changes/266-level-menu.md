# Level menu (#266)

The app has a "Level" menu at `/level`. It shows the long-term goal of this app ("Certifications and English") as levels Lv0 to Lv11 (project-standards ADR-0032). The routes, tables, page, and tests come from the central Level module (project-standards#1268, `docs/level-menu.md`), which sync delivered. This change only wires the module in. Nothing in it holds a goal value: the owner enters the metrics and targets on the Lv0 setup screen.

## Change

| File                                                | Content                                                                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/016_level_tables.sql`          | An unchanged copy of `backend/src/standard/level-tables.sql`; `backend/test/standard-level.test.ts` checks that the two match |
| `backend/src/app.ts`                                | `registerLevelRoutes(app, pool)` after the sign-in guard, with the other routes                                               |
| `backend/src/openapi.ts`, `docs/openapi.json`       | `...levelOperations` in the route table; regenerated with `npm run openapi`                                                   |
| `frontend/src/app.tsx`, `frontend/src/app.test.tsx` | The `/level` page (its own header) and the "Level" menu item before Settings; the menu test lists it                          |

## Checks

See the PR for the commands and their results.
