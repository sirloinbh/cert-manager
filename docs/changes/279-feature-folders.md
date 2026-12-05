# #279 Feature folders for the three long screens

`certifications.tsx` (814 lines), `study-plan.tsx` (598) and `exam-attempts.tsx` (605) are now the folders `certifications/`, `study-plan/` and `exam-attempts/`, one file per page or section plus pure `*-data.ts` helpers. No file is longer than 318 lines (study-plan.tsx is the one over 300: the plan section itself is one component).

- `pages.tsx` imports each page from its own file, so the build has a chunk per route (`list`, `detail`, `form-pages`, `upcoming`, `expiring`, ...).
- `app.tsx` imports only `study-plan/today-tasks` for the dashboard card.
- Behavior is unchanged; the existing tests ran without edits (90 files, 602 tests).
- Entry bundle after: `index-*.js` 546 KB (minified). Per-route chunks: detail 24 KB, form-pages 10 KB, list 3 KB.
