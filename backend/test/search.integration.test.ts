import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];

type Result = { title: string; href: string; kind: string; snippet?: string };

// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test(
  'a word from a saved certification finds it; % matches literally',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const tag = 'zq1217';
    const cert = await pool.query<{ id: string }>(
      "INSERT INTO certifications (name, category, issuer) VALUES ($1, 'dev', 'Acme') RETURNING id",
      [`${tag} cert`],
    );
    t.after(async () => {
      await pool.query('DELETE FROM certifications WHERE id = $1', [cert.rows[0]?.id]);
      await pool.end();
    });
    await withApi(pool, async (call) => {
      const found = (await call(`/api/search?q=${tag.toUpperCase()}`)).data['results'] as Result[];
      assert.deepEqual(
        found.map((r) => r.href),
        [`/certifications/${cert.rows[0]?.id}`],
      );
      assert.equal(found[0]?.snippet, 'dev · Acme');
      const both = (await call(`/api/search?q=${tag}%20acme`)).data['results'] as Result[];
      assert.deepEqual(
        both.map((r) => r.title),
        [`${tag} cert`],
      );
      assert.deepEqual((await call('/api/search?q=%25')).data['results'], []);
    });
  },
);
