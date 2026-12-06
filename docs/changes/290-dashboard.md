# #290 Dashboard number cards and a 12-week heatmap

- Issue: https://github.com/sirloinbh/cert-manager/issues/290
- Branch: `feat/290-dashboard`

## Changes

- `frontend/src/dashboard-kpis.tsx`: the Summary view leads with a kit `BentoGrid` of three kit `KpiCard`s: days to the next exam, study tasks left this week (with how many are done) and certificates expiring soon. Each card is a link: to the next exam's goal, to the Week view, and to the first expiring goal (or the goal list). A card whose data is still loading shows a dash and "Loading"; the cards below keep their own loading and error states.
- `frontend/src/plan-weeks.tsx`: the 12 weeks view shows the kit `Heatmap` of study tasks due per day with its legend; every square is labelled with its day and count, and the week list under it stays as the text version.
- The view switch (`?view=`) is unchanged.
- Tests: `certifications.test.tsx` (number cards and links), `plan-weeks.test.tsx` (heatmap labels); the fakes of the dashboard tests answer the new week request.

## Not done

- Plan progress as a bullet chart: the kit has no bullet chart, so the per-goal bars with their "x of y tasks done" text stay.
- A countdown component: exam countdowns stay as the existing "N days left" text.
- Needs a visual check of the heatmap at 390 px (it scrolls sideways in its frame).
