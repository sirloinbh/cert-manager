import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { withApi } from './helpers.js';

const url = process.env.TEST_DATABASE_URL;

type Result = { title: string; href: string; kind: string; snippet?: string };

// Requires a dedicated test DB with database/migrations applied. Skipped (not passed) without it.
test(
  'a word from a saved certification, song and word finds it; % matches literally',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const tag = 'zq1217';
    const cert = await pool.query<{ id: string }>(
      "INSERT INTO certifications (name, category, issuer) VALUES ($1, 'dev', 'Acme') RETURNING id",
      [`${tag} cert`],
    );
    const artist = await pool.query<{ id: string }>(
      'INSERT INTO artists (name) VALUES ($1) RETURNING id',
      [`${tag} singer`],
    );
    const song = await pool.query<{ id: string }>(
      "INSERT INTO songs (artist_id, title, note) VALUES ($1, $2, 'late night') RETURNING id",
      [artist.rows[0]?.id, `${tag} song`],
    );
    t.after(async () => {
      await pool.query('DELETE FROM songs WHERE id = $1', [song.rows[0]?.id]);
      await pool.query('DELETE FROM artists WHERE id = $1', [artist.rows[0]?.id]);
      await pool.query('DELETE FROM certifications WHERE id = $1', [cert.rows[0]?.id]);
      await pool.end();
    });
    await withApi(pool, async (call) => {
      const found = (await call(`/api/search?q=${tag.toUpperCase()}`)).data.results as Result[];
      assert.deepEqual(found.map((r) => r.href).sort(), [
        `/certifications/${cert.rows[0]?.id}`,
        `/songs/${song.rows[0]?.id}`,
      ]);
      assert.equal(
        found.find((r) => r.href.startsWith('/songs'))?.snippet,
        `${tag} singer · late night`,
      );
      const both = (await call(`/api/search?q=${tag}%20night`)).data.results as Result[];
      assert.deepEqual(
        both.map((r) => r.title),
        [`${tag} song`],
      );
      assert.deepEqual((await call('/api/search?q=%25')).data.results, []);
    });
  },
);
