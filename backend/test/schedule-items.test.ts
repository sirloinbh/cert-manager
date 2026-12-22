import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scheduleRange, toScheduleItems } from '../src/schedule-items.js';

test('schedule_items: exams are fixed, tasks are flexible, in date order', () => {
  const items = toScheduleItems({
    attempts: [
      { id: 4, certificationId: 2, name: 'SQLD', date: '2026-12-27', waiting: true },
      { id: 3, certificationId: 1, name: 'AWS SAA', date: '2026-12-20', waiting: false },
    ],
    targets: [
      { certificationId: 2, name: 'SQLD', date: '2026-12-27' },
      { certificationId: 5, name: 'TOEIC', date: '2027-01-10' },
    ],
    tasks: [
      {
        id: 9,
        certificationId: 2,
        name: 'SQLD',
        title: 'Mock test 2',
        date: '2026-12-24',
        done: false,
      },
      {
        id: 8,
        certificationId: 2,
        name: 'SQLD',
        title: 'Chapter 1',
        date: '2026-12-21',
        done: true,
      },
    ],
  });
  assert.deepEqual(
    items.map((i) => [i.id, i.kind, i.start, i.title, i.fixed, i.status, i.path]),
    [
      ['exam-attempt-3', 'exam', '2026-12-20', 'AWS SAA exam', true, 'done', '/certifications/1'],
      [
        'study-task-8',
        'study',
        '2026-12-21',
        'SQLD: Chapter 1',
        false,
        'done',
        '/certifications/2',
      ],
      [
        'study-task-9',
        'study',
        '2026-12-24',
        'SQLD: Mock test 2',
        false,
        'planned',
        '/certifications/2',
      ],
      ['exam-attempt-4', 'exam', '2026-12-27', 'SQLD exam', true, 'planned', '/certifications/2'],
      [
        'target-exam-5',
        'exam',
        '2027-01-10',
        'TOEIC exam (target)',
        true,
        'planned',
        '/certifications/5',
      ],
    ],
  );
  assert.ok(items.every((i) => i.minutes === null));
});

test('schedule_items: cuts titles to 60 characters and the list to 200 items', () => {
  const tasks = Array.from({ length: 230 }, (_, n) => ({
    id: n + 1,
    certificationId: 1,
    name: 'A'.repeat(40),
    title: 'B'.repeat(40),
    date: '2026-12-22',
    done: false,
  }));
  const items = toScheduleItems({ attempts: [], targets: [], tasks });
  assert.equal(items.length, 200);
  assert.equal(items[0]?.title.length, 60);
  assert.ok(items[0]?.title.endsWith('…'));
});

test('schedule_items: the range is valid dates, in order, at most 62 days', () => {
  assert.equal(scheduleRange.safeParse({ from: '2026-12-01', to: '2027-01-31' }).success, true);
  assert.equal(scheduleRange.safeParse({ from: '2026-12-01', to: '2027-02-01' }).success, false);
  assert.equal(scheduleRange.safeParse({ from: '2026-12-10', to: '2026-12-09' }).success, false);
  assert.equal(scheduleRange.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success, false);
});
