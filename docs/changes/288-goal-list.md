# #288 Search, filter and sort the goal list, with a badge on earned goals

- Issue: https://github.com/sirloinbh/cert-manager/issues/288
- Branch: `feat/288-goal-list`

## Changes

- `frontend/src/certifications/list.tsx`: the kit `ListToolbar` (search by name or issuer, sort by exam date or name, result count, Reset) and `SearchFilters` chips for category and, in the To earn view, status. Filtering to nothing shows the kit `NoFilterResults` with Reset filters. In the Earned view each goal shows the kit `AchievementBadge` ("Passed") in place of the status badge.
- `frontend/src/certifications/list-filter.ts`: reads and writes the state in the address (`q`, `category`, `status`, `sort`, next to `view`) with the kit `list-query` helpers, and filters and sorts the goals. A reload keeps the list as it was.
- Tests: `list-filter.test.ts`; `certifications.test.tsx` (search, no results and reset, category chip in the address, opened with a search, badge).

## Not done

- The category sections stay as headings over card grids; the kit `GroupedList` is a row list, which does not fit the cards, and a sticky heading would sit under the app bar. Goals are still grouped by category.
- The achievement badge has no earned date, because the server stores no passed date.
- Needs a visual check at 390 px.
