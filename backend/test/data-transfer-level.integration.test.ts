import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { LEVEL_TABLES } from '../src/standard/level.js';
import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];

type Call = Parameters<Parameters<typeof withApi>[1]>[0];
type Backup = { version: number; exportedAt: string; tables: object; level?: { tables: object } };

const setup = {
  lv0Start: '2020-01-01',
  lv1Start: '2021-01-01',
  metrics: [
    {
      key: 'lift',
      label: 'Lift total',
      kind: 'curve',
      unit: 'kg',
      roundingUnit: 5,
      curve: 'linear',
      baseline: 100,
      final: 210,
    },
  ],
};

// The Level tables are cleared first and last. No other test in this suite writes them (the Level route tests
// use their own schemas), and this is the only test in this file, so nothing else touches them meanwhile.
// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test(
  'the backup carries the Level data; a file without it changes nothing and a second merge keeps the plan',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const clear = async () => {
      for (const table of [...LEVEL_TABLES].reverse()) await pool.query(`DELETE FROM ${table}`);
    };
    t.after(async () => {
      await clear();
      await pool.end();
    });
    await clear();

    // The Level view apart from today, which moves with the clock.
    const view = async (call: Call) => {
      const { today, ...rest } = (await call('/api/level')).data;
      void today;
      return rest;
    };

    await withApi(pool, async (call) => {
      assert.equal((await call('/api/level/setup', { method: 'PUT', body: setup })).status, 200);
      assert.equal((await call('/api/level/plan', { method: 'POST' })).status, 200);
      const metrics = (await call('/api/level')).data['metrics'] as { id: number }[];
      const result = {
        metricId: metrics[0]!.id,
        level: 1,
        value: 112.5,
        measuredOn: '2021-02-01',
      };
      assert.equal(
        (await call('/api/level/results', { method: 'POST', body: result })).status,
        201,
      );

      const backup = (await call('/api/data-transfer/export')).data as unknown as Backup;
      assert.equal(backup.version, 2);
      assert.ok(backup.level, 'the export has a level section');
      const before = await view(call);

      // A file without the section leaves the Level data as it is.
      const { level, ...without } = backup;
      void level;
      const same = await call('/api/data-transfer/import', { method: 'POST', body: without });
      assert.equal(same.status, 200, JSON.stringify(same.data));
      assert.equal((same.data['result'] as Record<string, unknown>)['level'], undefined);
      assert.deepEqual(await view(call), before);

      // A broken section is refused and nothing changes.
      const broken = await call('/api/data-transfer/import', {
        method: 'POST',
        body: { ...backup, level: { version: 9, tables: {} } },
      });
      assert.equal(broken.status, 400, JSON.stringify(broken.data));
      assert.deepEqual(await view(call), before);

      // Into an empty Level menu the section is restored: the same view comes back.
      await clear();
      assert.equal((await call('/api/level')).data['fixed'], false);
      const restored = await call('/api/data-transfer/import', { method: 'POST', body: backup });
      assert.equal(restored.status, 200, JSON.stringify(restored.data));
      const summary = (restored.data['result'] as { level: { restored: boolean } }).level;
      assert.equal(summary.restored, true);
      assert.deepEqual(await view(call), before);

      // A second merge keeps the existing plan, even after the plan has moved on.
      const more = { ...result, value: 120, measuredOn: '2021-03-01' };
      assert.equal((await call('/api/level/results', { method: 'POST', body: more })).status, 201);
      const grown = await view(call);
      const again = await call('/api/data-transfer/import', { method: 'POST', body: backup });
      assert.equal(again.status, 200, JSON.stringify(again.data));
      assert.equal(
        (again.data['result'] as { level: { restored: boolean } }).level.restored,
        false,
      );
      assert.deepEqual(await view(call), grown);
    });
  },
);
