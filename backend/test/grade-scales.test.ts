import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { gradeScales } from '../src/grade-scales.js';
import { withApi } from './helpers.js';

// Every field the API sends; the saved values themselves are read from the query.
const saved = {
  id: 8,
  name: '토익',
  category: 'english',
  issuer: '',
  status: 'planned',
  goalText: '',
  targetScore: null,
  targetExamDate: null,
  daysUntilExam: null,
  validityKind: 'unknown',
  validityMonths: null,
  memo: '',
  gradeScale: 'toeic',
  targetGrade: null,
};

function fakePool() {
  const queries: { values: unknown[] }[] = [];
  const pool = {
    query: async (_text: string, values: unknown[] = []) => {
      queries.push({ values });
      return { rows: [saved] };
    },
  } as unknown as Pool;
  return { pool, queries };
}

const toeicGoal = { name: '토익', category: 'english', gradeScale: 'toeic' };

test('the API lists every scale with its levels and source', async () => {
  const { pool, queries } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/grade-scales');
    assert.equal(status, 200);
    const scales = data['scales'] as { key: string; sourceUrl: string; levels: unknown[] }[];
    assert.deepEqual(
      scales.map((scale) => scale.key),
      ['toeic', 'toeic_speaking', 'information_processing', 'aws', 'driver_license'],
    );
    for (const scale of scales) {
      assert.match(scale.sourceUrl, /^https:\/\//);
      assert.ok(scale.levels.length > 0);
    }
  });
  assert.equal(queries.length, 0);
});

test('every level has a stable value and an English label', () => {
  for (const scale of gradeScales) {
    for (const level of scale.levels) {
      assert.ok(level.label.length > 0, `${scale.key} ${level.value}`);
      assert.doesNotMatch(level.label, /[가-힣]/, `${scale.key} ${level.value} label is English`);
    }
    assert.doesNotMatch(scale.note, /[가-힣]/, `${scale.key} note is English`);
  }
  const labelOf = (key: string, value: string) =>
    gradeScales.find((scale) => scale.key === key)?.levels.find((level) => level.value === value)
      ?.label;
  assert.equal(labelOf('information_processing', '기능사'), 'Craftsman (Gineungsa)');
  assert.equal(labelOf('driver_license', '1종 특수'), 'Class 1 Special');
});

test('a goal saves its scale and a target grade from that scale', async () => {
  const { pool, queries } = fakePool();
  await withApi(pool, async (call) => {
    const { status } = await call('/api/certifications', {
      method: 'POST',
      body: { ...toeicGoal, targetGrade: 'B2' },
    });
    assert.equal(status, 201);
  });
  assert.deepEqual(queries[0]?.values.slice(-3, -1), ['toeic', 'B2']);
});

test('a scale without a target is allowed: the target is not decided yet', async () => {
  const { pool, queries } = fakePool();
  await withApi(pool, async (call) => {
    assert.equal(
      (await call('/api/certifications', { method: 'POST', body: toeicGoal })).status,
      201,
    );
  });
  assert.deepEqual(queries[0]?.values.slice(-3, -1), ['toeic', null]);
});

test('an unknown scale or a target outside the scale is a Korean 400', async () => {
  const { pool, queries } = fakePool();
  const cases: [object, string][] = [
    [{ ...toeicGoal, gradeScale: 'jlpt' }, 'Grade scale must be one of the listed values'],
    [{ ...toeicGoal, targetGrade: 'AL' }, 'Target grade must be a level of the chosen grade scale'],
    [
      { name: '토익', category: 'english', targetGrade: 'B2' },
      'Target grade must be a level of the chosen grade scale',
    ],
  ];
  await withApi(pool, async (call) => {
    for (const [body, message] of cases) {
      const { status, data } = await call('/api/certifications', { method: 'POST', body });
      assert.equal(status, 400, JSON.stringify(body));
      assert.equal(data['error'], message);
    }
  });
  assert.equal(queries.length, 0);
});

test('the published scores are the ones in the table', () => {
  const levels = (key: string) => gradeScales.find((scale) => scale.key === key)?.levels ?? [];
  const fit = (key: string, score: number) =>
    levels(key)
      .filter((level) => score >= Number(level.minScore) && score <= Number(level.maxScore))
      .filter((level) => level.minScore !== null)
      .map((level) => level.value);
  assert.deepEqual(fit('toeic', 800), ['B2']);
  assert.deepEqual(fit('toeic', 945), ['C1']);
  assert.deepEqual(fit('toeic', 944), ['B2']);
  assert.deepEqual(fit('toeic', 119), []);
  assert.deepEqual(fit('toeic_speaking', 120), ['IM1', 'IM2', 'IM3']);
  assert.deepEqual(fit('toeic_speaking', 170), ['AL']);
  assert.deepEqual(fit('toeic_speaking', 200), ['AH']);
  assert.equal(levels('aws').find((level) => level.value === 'Specialty')?.offLadder, true);
});

test('score ranges rise from the lowest level and only IM1~IM3 share one', () => {
  for (const scale of gradeScales) {
    const ranges = scale.levels.filter((level) => level.minScore !== null);
    for (const [index, level] of ranges.entries()) {
      assert.ok(Number(level.minScore) <= Number(level.maxScore), level.value);
      const next = ranges[index + 1];
      if (!next) continue;
      const shared = level.minScore === next.minScore && level.maxScore === next.maxScore;
      if (shared) assert.match(level.value + next.value, /^IM\dIM\d$/);
      else assert.ok(Number(level.maxScore) < Number(next.minScore), level.value);
    }
  }
});
