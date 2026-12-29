# #412: ask before dropping unsaved input

Issue: [#412](https://github.com/sirloinbh/cert-manager/issues/412)

## Purpose

A tap beside a dialog, Escape, a bottom tab, Back or a reload dropped everything typed in a form without a word. The shared leave guard was in the repo, but no form used it.

## Changes

- `frontend/src/use-leave-guard.ts`: the kit's `useUnsavedChanges` plus this app's router. While a form holds changed input, links, `navigate()`, Back and Forward ask "Discard unsaved changes?" first; a reload or closing the tab shows the browser's own question.
- The goal page form, and the dialogs for an exam attempt, a study stage or task and a course certificate use it. A form that is unchanged, or changed back to what it was, closes without a question.
- `frontend/src/certifications/form-pages.tsx`: the page change after a save carries `savedState`, so a saved form is not asked about.

## Decisions

- React Router's `useBlocker` needs its data router. This app uses `BrowserRouter`, and the JavaScript budget has only a few KiB left, so the hook wraps the router's navigator (`UNSAFE_NavigationContext`) and `frontend/src/back-guard.ts` listens for Back before the router does. A React Router major update must check this hook; its tests cover links and Back.
- The manual task form in the bell panel and the level page forms are not in the issue and stay as they were.

## Verification

- `vitest run` on the four form test files (`certifications`, `course-certificates`, `exam-attempts`, `study-plan`): pass. New: links, Back, a reload and Discard on the goal form; a form changed back to its start; Escape, Cancel, Keep editing and Discard on the dialogs. One older attempt test now confirms the question, because its input was not saved. Only `certifications` ran again after `back-guard.ts` was added; CI runs all of them.
- CI found one more older test that closes a changed form without saving, in `grade-scales.test.tsx`; it confirms the question now too.
- Browser: the built app in headless Chrome with fake API answers at 390×844 and 1440×900, 52 checks pass: menu link, back link, Back, Forward and reload on the goal form; a tap beside, Escape, Back, Cancel and Discard on the three dialogs, with focus back on the button that opened them. This check found that Chrome ignores `capture` for `popstate` on the window, which jsdom does not; `back-guard.ts` is the fix.
- Type check, ESLint and Prettier on the change: pass. Bundle: entry 180.4 of 184 KiB, total 237.4 of 240 KiB with main merged (this change adds 0.1 and 1.5).
- Not run here: the full suite and the e2e tests, because this PC is short of memory. CI runs them.
