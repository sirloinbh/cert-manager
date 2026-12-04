# Use the kit ProgressBar in the study plan (#280)

Part of the "Raise the engineering level" epic (project-standards#1329).

- `frontend/src/study-plan.tsx`: the private `ProgressBar` is gone; `ProgressLine` uses the kit `components/progress-bar` with the label above the bar and `1/3 · 33%` as its value text. The bar is still `role="progressbar"` with the same name; the kit adds `aria-valuetext`.
- `frontend/src/study-plan.test.tsx`: six checks that looked for the text `Overall progress 1/3 · 33%` now read the bar's `aria-valuetext`, because the kit puts the label and the value in two elements.
- Found while checking the card: `plan-weeks.tsx` has no bar of its own (it renders `ProgressLine`), and `StatusBadge` is defined once, in `certifications.tsx`, with no copy in another screen. So there is nothing to move for those two tasks; the card's "one ProgressBar and one StatusBadge definition" already holds.
