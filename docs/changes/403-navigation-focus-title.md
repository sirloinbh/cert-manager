# #403: scroll, focus and tab title on navigation

Issue: [#403](https://github.com/sirloinbh/cert-manager/issues/403)

## Purpose

A page change kept the old scroll offset, moved no focus, and left the tab named "Cert Manager" everywhere. After Save the goal page opened mid-page, and a screen reader got no signal.

## Changes

- `frontend/src/route-change.tsx`: on a new path the window scrolls to the top and `<main>` takes the focus. Back and forward keep the browser's scroll position and move no focus. A menu or search dialog hands focus back to its button when it closes, so the page takes the focus after that (at least 50 ms). A dialog that the new page opens keeps the focus.
- `frontend/src/app.tsx`: a title per route, shown as `<page> - Cert Manager`. A goal's page is named "Certification goal", not after the goal.
- A change of the view or a filter (`?view=`) is not a page change, so it moves nothing.

## Verification

- `vitest run src/app.test.tsx src/search.test.tsx src/certifications.test.tsx`: 42 passed. New tests: a followed link, back, a view change, and a page chosen in the More menu.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900. A goal opened from a list scrolled to 400px starts at 0 with focus on `<main>`; back returns to 400px; Save opens the goal at the top; More > Settings ends with focus on `<main>`.
- ESLint, Prettier and the frontend type check on the change: pass. Bundle: entry 177.7 of 184 KiB, total 229.8 of 240 KiB.
- The full suite and the e2e tests run in CI, because this PC is short of memory.
- Review fix: with reduced motion the More menu closes at once and could take the focus back. Checked in Chrome with `prefers-reduced-motion: reduce` too.
