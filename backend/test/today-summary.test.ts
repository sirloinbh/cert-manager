import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTodaySummary } from '../src/today-summary.js';

test('today_summary: nothing recorded', () => {
  const s = formatTodaySummary('2026-12-03', { overdue: 0, dueToday: 0, doneToday: 0 });
  assert.deepEqual(s, {
    date: '2026-12-03',
    headline: 'Nothing due or done today',
    items: [],
    empty: true,
    path: '/',
  });
});

test('today_summary: tasks due and done', () => {
  const s = formatTodaySummary('2026-12-03', { overdue: 0, dueToday: 2, doneToday: 1 });
  assert.equal(s.headline, '1 done, 2 still due');
  assert.deepEqual(s.items, [
    { label: 'Due today', value: '2' },
    { label: 'Done today', value: '1' },
  ]);
  assert.equal(s.empty, false);
});

test('today_summary: only overdue tasks are not an empty day (#406)', () => {
  const s = formatTodaySummary('2026-12-03', { overdue: 3, dueToday: 0, doneToday: 0 });
  assert.equal(s.headline, '3 overdue');
  assert.deepEqual(s.items, [{ label: 'Overdue', value: '3' }]);
  assert.equal(s.empty, false);
});

test('today_summary: overdue comes after the figures of the day', () => {
  const s = formatTodaySummary('2026-12-03', { overdue: 1, dueToday: 2, doneToday: 0 });
  assert.equal(s.headline, '0 done, 2 still due, 1 overdue');
  assert.deepEqual(
    s.items.map((item) => item.label),
    ['Overdue', 'Due today'],
  );
});
