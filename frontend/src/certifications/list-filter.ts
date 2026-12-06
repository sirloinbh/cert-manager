// #288 The goal list's search, category and status filters and sort. They live in the query string next to `view`
// (q, category, status, sort), so a reload, the back button and a shared link keep the list as it was.
import {
  categories,
  type Category,
  type Certification,
  type Status,
  statuses,
} from '../certification-data';
import {
  formatListQuery,
  isListQueryChanged,
  type ListQuery,
  type ListQueryShape,
  parseListQuery,
} from '../components/list-toolbar/list-query';

export const goalSorts = [
  { value: 'exam', label: 'Exam date' },
  { value: 'name', label: 'Name' },
] as const;
export type GoalSort = (typeof goalSorts)[number]['value'];

// Category and status are comma lists in one query value each ("category=dev,life").
export const goalShape: ListQueryShape = {
  filters: { category: '', status: '' },
  sort: { default: 'exam' },
};

export type GoalFilters = {
  search: string;
  categories: Category[];
  statuses: Status[];
  sort: GoalSort;
};

const pick = <T extends string>(text: string | undefined, allowed: readonly T[]) =>
  (text ?? '').split(',').filter((value): value is T => allowed.includes(value as T));

export function readGoalFilters(params: URLSearchParams): GoalFilters {
  const query = parseListQuery(params, goalShape);
  return {
    search: query.search,
    categories: pick(query.filters['category'], categories),
    statuses: pick(query.filters['status'], statuses),
    sort: query.sort === 'name' ? 'name' : 'exam',
  };
}

const asQuery = (filters: GoalFilters): ListQuery => ({
  search: filters.search,
  filters: { category: filters.categories.join(','), status: filters.statuses.join(',') },
  sort: filters.sort,
});

/** The query string for the filters, keeping the other parameters (such as `view`) of `base`. */
export const writeGoalFilters = (filters: GoalFilters, base: URLSearchParams) =>
  formatListQuery(asQuery(filters), goalShape, base);

export const goalFiltersChanged = (filters: GoalFilters) =>
  isListQueryChanged(asQuery(filters), goalShape);

/** The goals that match, in the sort order. The server's order is the exam date order, which `Array.sort` keeps (it is stable). */
export function filterGoals(list: Certification[], filters: GoalFilters) {
  const needle = filters.search.trim().toLowerCase();
  const matched = list.filter(
    (item) =>
      (filters.categories.length === 0 || filters.categories.includes(item.category)) &&
      (filters.statuses.length === 0 || filters.statuses.includes(item.status)) &&
      (needle === '' ||
        item.name.toLowerCase().includes(needle) ||
        item.issuer.toLowerCase().includes(needle)),
  );
  return filters.sort === 'name'
    ? [...matched].sort((a, b) => a.name.localeCompare(b.name))
    : matched;
}
