import { expect, test } from 'vitest';

import type { Certification } from '../certification-data';
import {
  filterGoals,
  type GoalFilters,
  goalFiltersChanged,
  readGoalFilters,
  writeGoalFilters,
} from './list-filter';

const goal = (
  id: number,
  name: string,
  category: Certification['category'],
  status: Certification['status'],
  issuer = '',
): Certification => ({ id, name, category, status, issuer }) as Certification;
const list = [
  goal(1, 'TOEIC', 'english', 'studying', 'ETS'),
  goal(2, 'AWS SAA', 'dev', 'planned', 'Amazon'),
  goal(3, 'Driver licence', 'life', 'registered'),
];

test('filters read from and write to the query string, keeping the view', () => {
  const filters = readGoalFilters(
    new URLSearchParams('view=earned&q=aws&category=dev,life,nope&status=planned&sort=name'),
  );
  expect(filters).toEqual({
    search: 'aws',
    categories: ['dev', 'life'],
    statuses: ['planned'],
    sort: 'name',
  });
  expect(writeGoalFilters(filters, new URLSearchParams('view=earned'))).toBe(
    'view=earned&q=aws&category=dev%2Clife&status=planned&sort=name',
  );
  const none = readGoalFilters(new URLSearchParams('sort=oops'));
  expect(none).toEqual({ search: '', categories: [], statuses: [], sort: 'exam' });
  expect(goalFiltersChanged(none)).toBe(false);
  expect(goalFiltersChanged(filters)).toBe(true);
});

test('search matches the name or issuer, filters combine, and name sort is alphabetical', () => {
  const base: GoalFilters = { search: '', categories: [], statuses: [], sort: 'exam' };
  expect(filterGoals(list, { ...base, search: 'amaz' }).map((g) => g.id)).toEqual([2]);
  expect(
    filterGoals(list, { ...base, categories: ['dev', 'life'], statuses: ['registered'] }).map(
      (g) => g.id,
    ),
  ).toEqual([3]);
  expect(filterGoals(list, base).map((g) => g.id)).toEqual([1, 2, 3]);
  expect(filterGoals(list, { ...base, sort: 'name' }).map((g) => g.id)).toEqual([2, 3, 1]);
});
