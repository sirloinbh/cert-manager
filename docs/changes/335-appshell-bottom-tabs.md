# #335 AppShell bottom-tabs

design-system 1.5.0 (project-standards#1487, #1497).

- `AppShell navigation="bottom-tabs"`: the header menu button is hidden under md and the shell reserves the bar's 3.5rem plus the bottom inset, so a short phone page is exactly one screen tall.
- Removed `BottomTabBarSpacer`; it made every phone page scroll by about 3.5rem (#324).

Verification: `npm run check`.
