import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTodaySummary } from '../src/today-summary.js';

test('today_summary: nothing recorded', () => {
  const s = formatTodaySummary('2026-12-03', { dueToday: 0, doneToday: 0 });
  assert.deepEqual(s, {
    date: '2026-12-03',
    headline: 'Nothing due or done today',
    items: [],
    empty: true,
    path: '/',
  });
});

test('today_summary: tasks due and done', () => {
  const s = formatTodaySummary('2026-12-03', { dueToday: 2, doneToday: 1 });
  assert.equal(s.headline, '1 done, 2 still due');
  assert.deepEqual(s.items, [
    { label: 'Due today', value: '2' },
    { label: 'Done today', value: '1' },
  ]);
  assert.equal(s.empty, false);
});
