# Lazy-load the pages (#279)

Part of the "Raise the engineering level" epic (project-standards#1329). Certifications, Course certificates, the plan weeks, Level and the Settings cards are separate chunks now; the start page stays in the entry bundle.

- `frontend/src/lib/lazy-page.tsx`: `lazyPage(load)` wraps `React.lazy`; after `preload()` has run the page renders at once.
- `frontend/src/pages.tsx`: the lazy pages and `preloadPages()`. `app.tsx` calls it when the browser is idle (a 2 s timer where `requestIdleCallback` is missing) and shows a loading skeleton inside `Suspense` meanwhile.
- The tests that open pages through the app preload the chunks once.
- Entry bundle: 563 kB (175 kB gzip) after; about 100 kB moved into separate chunks (665 kB in total). Today (the study plan tasks) stays in the entry bundle. Not done: splitting the three 600-800 line screens into per-page files (the other half of #279, so the card stays open).
- Not done: a retry UI for a chunk that fails to load (the next navigation imports it again).
