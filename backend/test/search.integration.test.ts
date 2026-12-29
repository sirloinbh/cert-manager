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
      assert.equal(found[0]?.snippet, 'Certification · dev · Acme');
      const both = (await call(`/api/search?q=${tag}%20acme`)).data['results'] as Result[];
      assert.deepEqual(
        both.map((r) => r.title),
        [`${tag} cert`],
      );
      assert.deepEqual((await call('/api/search?q=%25')).data['results'], []);
    });
  },
);

test(
  'a course certificate, a study stage and a study task are found and open their screen (#413)',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const tag = 'zq413';
    const insert = async (text: string, params: unknown[]) =>
      (await pool.query<{ id: string }>(`${text} RETURNING id`, params)).rows[0]?.id;
    const cert = await insert(
      "INSERT INTO certifications (name, category) VALUES ('Goal of 413', 'dev')",
      [],
    );
    const course = await insert(
      `INSERT INTO course_certificates (title, provider, completed_on, memo, updated_at)
       VALUES ($1, 'Udemy', '2026-01-02', 'hooks', now() + interval '3 minutes')`,
      [`${tag} course`],
    );
    t.after(async () => {
      await pool.query('DELETE FROM course_certificates WHERE id = $1', [course]);
      await pool.query('DELETE FROM certifications WHERE id = $1', [cert]);
      await pool.end();
    });
    const stage = await insert(
      `INSERT INTO study_stages (certification_id, title, position, updated_at)
       VALUES ($1, $2, 1, now() + interval '2 minutes')`,
      [cert, `${tag} stage`],
    );
    await insert(
      `INSERT INTO study_tasks (stage_id, title, position, updated_at)
       VALUES ($1, $2, 1, now() + interval '1 minute')`,
      [stage, `${tag} task`],
    );
    await withApi(pool, async (call) => {
      const search = async (q: string) =>
        (await call(`/api/search?q=${encodeURIComponent(q)}`)).data['results'] as Result[];
      const goal = `/certifications/${cert}`;
      assert.deepEqual(await search(tag), [
        {
          title: `${tag} course`,
          href: '/course-certificates',
          kind: 'content',
          snippet: 'Course certificate · Udemy · hooks',
        },
        {
          title: `${tag} stage`,
          href: goal,
          kind: 'content',
          snippet: 'Study stage · Goal of 413',
        },
        {
          title: `${tag} task`,
          href: goal,
          kind: 'content',
          snippet: `Study task · Goal of 413 · ${tag} stage`,
        },
      ]);
      // The provider and the memo are looked up too.
      assert.deepEqual(
        (await search(`${tag} udemy hooks`)).map((r) => r.title),
        [`${tag} course`],
      );
    });
  },
);
