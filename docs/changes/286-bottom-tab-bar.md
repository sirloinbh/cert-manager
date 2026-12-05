# #286 Bottom tab bar on the phone, sidebar on the desktop

Issue: https://github.com/sirloinbh/cert-manager/issues/286 (epic #285)

## Purpose

On a phone the six-item menu sat behind a button. Today, Certifications and Dashboard are now one tap away at the bottom, and the other pages are behind a More tab.

## Changes

- `frontend/src/components/bottom-tab-bar/bottom-tab-bar.tsx`: `BottomTabBar` (a "Primary" navigation fixed at the bottom with safe-area padding, three tabs and a More button that opens a bottom sheet built on the shared `Sheet` with `side="bottom"`) and `BottomTabBarSpacer` (keeps page content clear of the bar). Hidden from md (768px).
- `frontend/src/app.tsx`: the nav config is split into `primaryNav` (Today, Certifications, Dashboard) and `moreNav` (Course certificates, Level, Settings). The sidebar and search still use the full `nav` in the old order.
- The active tab comes from the route (`aria-current="page"`); a page behind More marks the More tab. Child routes (`/certifications/12`) keep their parent tab.
- Tabs and sheet links are real links/buttons with a visible focus ring, in DOM order left to right.
- `AppShell` is a centrally managed file, so it was not edited: the sidebar it already shows from md is the desktop navigation, and the bar is mounted next to it in `app.tsx`.

## Verification

- `frontend/src/components/bottom-tab-bar/bottom-tab-bar.test.tsx` (4 tests): tabs and More button, current tab and child routes, More marked for a hidden page, sheet opens/marks current/closes after choosing.
- `e2e/bottom-tab-bar.spec.ts`: 390x844 bar at the bottom + aria-current + More sheet; 1440x900 sidebar with six links and no bar. Not run locally (no PostgreSQL on this Mac); it runs in CI if the e2e job covers it.
- Ran: `npm run test -w frontend -- src/components/bottom-tab-bar src/app.test.tsx`, `npm run typecheck`, `npm run lint`; `npm run check` passed (format, lint, contract, typecheck, tests, skills, build).

## Review round 1 fix

- CI `verify` failed the JS budget (222.7 KiB over 217) because the first version used `Drawer` (vaul). The budget counts every chunk, so lazy loading would not help; the sheet now uses the already bundled `Sheet`. Total is 213.5 KiB (`node .standards/bundle-budget.mjs`).

## Limits

- Not checked by hand in a browser at 390x844 and 1440x900 (no local API/DB on this Mac); the e2e spec covers both sizes in CI.
- The spacer sits after `AppShell` (a managed file), so a short page can scroll by the bar's height on a phone. Fixing it needs a change to the central AppShell template.
- The toast area (lane-1's `sonner`) may overlap the bar at the bottom; check it when #292 lands.
- No browser screenshot was taken at 390 px; layout is verified by the e2e spec in CI only.
- A navigation-rail variant for tablet width was not added; the existing sidebar covers md and up.
