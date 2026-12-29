import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type express from 'express';
import { Client, Pool } from 'pg';

import { migrate, readMigrations } from '../src/standard/migrations.js';
import { dbIsolated } from '../src/user-scope.js';
import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const SCHEMA = 'test_user_scope';

// The sign-in stand-in: the test names the user in a header.
const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};
const as = (id: string) => ({ 'x-test-user': id });

// A new table must either hold user data (user_id and a forced policy) or be listed here as shared on purpose.
const sharedTables = new Set([
  'schema_migrations',
  'app_settings',
  'idempotency_keys',
  'goal_settings',
  'goal_metrics',
  'level_plans',
  'level_results',
  'plan_revisions',
  'sub_goals',
  'goal_links',
]);

// All migrations in a schema of their own, so other test files cannot touch these rows.
async function scratchSchema(t: { after: (fn: () => Promise<void>) => void }) {
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await admin.query(`CREATE SCHEMA ${SCHEMA}`);
  await admin.query(`SET search_path TO ${SCHEMA}, public`);
  const dir = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
  await migrate(admin, await readMigrations(dir), 276_900);
  const cleanups: (() => Promise<void>)[] = [];
  t.after(async () => {
    for (const cleanup of cleanups) await cleanup();
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.end();
  });
  return Object.assign(admin, { cleanups });
}

// #276, project-standards#1321 and #1631: with the database role that row-level security applies to, one user
// cannot read, change, export or restore over another user's rows. Needs a test DB where this role may create roles.
test(
  'one user cannot reach another user’s rows, and a non-owner is refused while the role skips row-level security',
  { skip: !url },
  async (t) => {
    const admin = await scratchSchema(t);
    const role = `ul_${process.pid}`;
    await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
    await admin.query(`DROP ROLE IF EXISTS ${role}`);
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
    await admin.query(`GRANT USAGE ON SCHEMA ${SCHEMA}, public TO ${role}`);
    await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA ${SCHEMA} TO ${role}`);
    await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${SCHEMA} TO ${role}`);
    const options = `-c search_path=${SCHEMA},public`;
    const roleUrl = new URL(url ?? '');
    roleUrl.username = role;
    roleUrl.password = 'pw';
    const rolePool = new Pool({ connectionString: roleUrl.toString(), options });
    const ownerPool = new Pool({ connectionString: url, options });
    admin.cleanups.push(async () => {
      await rolePool.end();
      await ownerPool.end();
      await admin.query(`DROP OWNED BY ${role}`);
      await admin.query(`DROP ROLE ${role}`);
    });

    assert.equal(await dbIsolated(rolePool as Pool), true);
    assert.equal(await dbIsolated(ownerPool as Pool), false);

    // Isolated database: every user is let in and sees only their own rows.
    const access = { ownerUserId: 'owner', isolated: true };
    await withApi(
      rolePool,
      async (call) => {
        const created = await call('/api/certifications', {
          method: 'POST',
          headers: as('user-a'),
          body: { name: 'A only', category: 'dev' },
        });
        assert.equal(created.status, 201, JSON.stringify(created.data));
        const id = (created.data['certification'] as { id: number }).id;

        const listB = await call('/api/certifications', { headers: as('user-b') });
        assert.equal(JSON.stringify(listB.data).includes('A only'), false, 'B sees nothing of A');
        const read = await call(`/api/certifications/${String(id)}`, { headers: as('user-b') });
        assert.equal(read.status, 404, 'user B cannot read user A’s certification');
        const deleted = await call(`/api/certifications/${String(id)}`, {
          method: 'DELETE',
          headers: as('user-b'),
        });
        assert.equal(deleted.status, 404, 'user B cannot delete user A’s certification');
        const readA = await call(`/api/certifications/${String(id)}`, { headers: as('user-a') });
        assert.equal(readA.status, 200);

        const exportB = await call('/api/data-transfer/export', { headers: as('user-b') });
        assert.equal(exportB.status, 200);
        const tablesB = exportB.data['tables'] as Record<string, unknown[]>;
        assert.deepEqual(
          tablesB['certifications'],
          [],
          'user B’s file holds none of user A’s rows',
        );
        assert.equal(exportB.data['level'], undefined, 'the owner’s Level data is not in it');
        const exportA = await call('/api/data-transfer/export', { headers: as('user-a') });
        assert.equal(
          (exportA.data['tables'] as Record<string, unknown[]>)['certifications']?.length,
          1,
        );

        for (const path of ['/api/LEVEL', '/api/Level/setup']) {
          assert.equal((await call(path, { headers: as('user-b') })).status, 403, path);
        }
        const level = await call('/api/level', { headers: as('user-b') });
        assert.equal(level.status, 403, 'the single-owner Level module is closed to other users');
      },
      { auth: asHeader, access },
    );

    // A role that skips row-level security: only the owner is let in.
    await withApi(
      ownerPool,
      async (call) => {
        assert.equal((await call('/api/certifications', { headers: as('user-b') })).status, 403);
        assert.equal((await call('/api/certifications', { headers: as('owner') })).status, 200);
      },
      { auth: asHeader, access: { ownerUserId: 'owner', isolated: false } },
    );
  },
);

// #276 stage 3: every route family, with two users. User A creates a record in each family; user B must not read,
// change or delete it, and B's own records stay B's. The import is a merge into the signed-in user's account only.
test('two users keep every route family apart, import included', { skip: !url }, async (t) => {
  const admin = await scratchSchema(t);
  const role = `ur_${process.pid}`;
  await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
  await admin.query(`DROP ROLE IF EXISTS ${role}`);
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
  await admin.query(`GRANT USAGE ON SCHEMA ${SCHEMA}, public TO ${role}`);
  await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA ${SCHEMA} TO ${role}`);
  await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${SCHEMA} TO ${role}`);
  const roleUrl = new URL(url ?? '');
  roleUrl.username = role;
  roleUrl.password = 'pw';
  const rolePool = new Pool({
    connectionString: roleUrl.toString(),
    options: `-c search_path=${SCHEMA},public`,
  });
  admin.cleanups.push(async () => {
    await rolePool.end();
    await admin.query(`DROP OWNED BY ${role}`);
    await admin.query(`DROP ROLE ${role}`);
  });

  await withApi(
    rolePool,
    async (call) => {
      const a = as('user-a');
      const b = as('user-b');
      const made = async (path: string, body: object, key: string) => {
        const res = await call(path, { method: 'POST', headers: a, body });
        assert.equal(res.status, 201, `${path}: ${JSON.stringify(res.data)}`);
        return (res.data[key] as { id: number }).id;
      };
      const refused = async (method: string, path: string, body?: object) => {
        const res = await call(path, { method, headers: b, ...(body ? { body } : {}) });
        assert.equal(res.status, 404, `${method} ${path} by user B: ${JSON.stringify(res.data)}`);
      };

      const cert = await made(
        '/api/certifications',
        { name: 'Zeta Only', category: 'dev' },
        'certification',
      );
      const stage = await made(
        `/api/certifications/${String(cert)}/stages`,
        { title: 'Stage A', startDate: '2027-01-01', endDate: '2027-01-31' },
        'stage',
      );
      const task = await made(
        `/api/study-stages/${String(stage)}/tasks`,
        { title: 'Task A' },
        'task',
      );
      const attempt = await made(
        `/api/certifications/${String(cert)}/attempts`,
        { examDate: '2027-02-01', outcome: 'waiting' },
        'attempt',
      );
      const action = await made(
        '/api/user-actions',
        { title: 'Action A', remindFrom: '2027-01-01' },
        'action',
      );
      const course = await made(
        '/api/course-certificates',
        { title: 'Course A', completedOn: '2027-01-02', hours: 3 },
        'courseCertificate',
      );

      // B cannot reach A's records by id, or write to A's parents.
      await refused('PUT', `/api/certifications/${String(cert)}`, {
        name: 'Hijack',
        category: 'dev',
      });
      await refused('PATCH', `/api/certifications/${String(cert)}/status`, { status: 'studying' });
      await refused('GET', `/api/certifications/${String(cert)}/attempts`);
      await refused('POST', `/api/certifications/${String(cert)}/attempts`, {
        examDate: '2027-03-01',
        outcome: 'waiting',
      });
      await refused('PUT', `/api/certifications/${String(cert)}/attempts/${String(attempt)}`, {
        examDate: '2027-03-01',
        outcome: 'waiting',
      });
      await refused('DELETE', `/api/certifications/${String(cert)}/attempts/${String(attempt)}`);
      await refused('GET', `/api/certifications/${String(cert)}/plan`);
      await refused('POST', `/api/certifications/${String(cert)}/stages`, {
        title: 'B stage',
        startDate: '2027-01-01',
        endDate: '2027-01-31',
      });
      await refused('PUT', `/api/study-stages/${String(stage)}`, {
        title: 'Hijack',
        startDate: '2027-01-01',
        endDate: '2027-01-31',
      });
      await refused('POST', `/api/study-stages/${String(stage)}/tasks`, { title: 'B task' });
      await refused('PUT', `/api/study-tasks/${String(task)}`, { title: 'Hijack' });
      await refused('PATCH', `/api/study-tasks/${String(task)}/completion`, { completed: true });
      await refused('DELETE', `/api/study-tasks/${String(task)}`);
      await refused('DELETE', `/api/study-stages/${String(stage)}`);
      await refused('PUT', `/api/user-actions/${String(action)}`, {
        title: 'Hijack',
        remindFrom: '2027-01-01',
      });
      await refused('PUT', `/api/user-actions/${String(action)}/completion`, { completed: true });
      await refused('DELETE', `/api/user-actions/${String(action)}`);
      await refused('GET', `/api/course-certificates/${String(course)}`);
      await refused('PUT', `/api/course-certificates/${String(course)}`, {
        title: 'Hijack',
        completedOn: '2027-01-02',
        hours: 3,
      });
      await refused('DELETE', `/api/course-certificates/${String(course)}`);

      // B's lists, search and summaries hold nothing of A's.
      for (const path of [
        '/api/certifications',
        '/api/exam-attempts/latest',
        '/api/study-tasks/today',
        '/api/study-tasks?from=2027-01-01&to=2027-12-31',
        '/api/study-tasks/progress',
        '/api/user-actions',
        '/api/course-certificates',
        '/api/search?q=Zeta',
        '/api/search?q=Action',
        '/api/search?q=Course',
        '/api/search?q=Stage',
        '/api/search?q=Task',
      ]) {
        const res = await call(path, { headers: b });
        assert.equal(res.status, 200, `${path}: ${JSON.stringify(res.data)}`);
        assert.equal(
          /Zeta|Stage A|Task A|Action A|Course A/.test(JSON.stringify(res.data)),
          false,
          `${path} shows user A's data to user B`,
        );
      }
      const searchA = await call('/api/search?q=Zeta', { headers: a });
      assert.match(JSON.stringify(searchA.data), /Zeta Only/);
      for (const title of ['Course A', 'Stage A', 'Task A']) {
        const res = await call(`/api/search?q=${encodeURIComponent(title)}`, { headers: a });
        assert.match(JSON.stringify(res.data), new RegExp(`"title":"${title}"`));
      }

      // The import merges the file into the signed-in user's account only: B imports A's export and gets their
      // own copies; A's records stay one each.
      const fileA = await call('/api/data-transfer/export', { headers: a });
      const imported = await call('/api/data-transfer/import', {
        method: 'POST',
        headers: b,
        body: fileA.data,
      });
      assert.equal(imported.status, 200, JSON.stringify(imported.data));
      const listB = await call('/api/certifications', { headers: b });
      assert.equal(
        JSON.stringify(listB.data).split('Zeta Only').length - 1,
        1,
        'B holds their own copy',
      );
      const listA = await call('/api/certifications', { headers: a });
      assert.equal(
        JSON.stringify(listA.data).split('Zeta Only').length - 1,
        1,
        'A still holds one',
      );
      const again = await call(`/api/certifications/${String(cert)}`, { headers: a });
      assert.equal(again.status, 200, 'A’s record was not replaced or removed by B’s import');
    },
    { auth: asHeader, access: { ownerUserId: 'owner', isolated: true } },
  );
});

test(
  'every table is either shared on purpose or scoped to a user with a forced policy',
  { skip: !url },
  async (t) => {
    const admin = await scratchSchema(t);
    const { rows } = await admin.query<{
      table: string;
      scoped: boolean;
      forced: boolean;
      policy: boolean;
    }>(
      `SELECT c.relname AS table,
            EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'user_id' AND NOT a.attisdropped) AS scoped,
            c.relforcerowsecurity AS forced,
            EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid) AS policy
       FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = $1::regnamespace`,
      [SCHEMA],
    );
    const problems = rows.flatMap((row) =>
      sharedTables.has(row.table) || (row.scoped && row.forced && row.policy)
        ? []
        : [
            `${row.table}: no user_id, forced row-level security and policy (add it to 027 or to sharedTables)`,
          ],
    );
    assert.deepEqual(problems, []);
  },
);

test('without OWNER_USER_ID the API refuses to start on a role that skips row-level security', async () => {
  const { accessFromEnv } = await import('../src/user-scope.js');
  const pool = (isolated: boolean) => ({ query: async () => ({ rows: [{ isolated }] }) });
  await assert.rejects(accessFromEnv(pool(false) as never, {}), /OWNER_USER_ID is required/);
  assert.deepEqual(await accessFromEnv(pool(false) as never, { OWNER_USER_ID: 'owner' }), {
    ownerUserId: 'owner',
    isolated: false,
  });
  assert.deepEqual(await accessFromEnv(pool(true) as never, {}), {
    ownerUserId: undefined,
    isolated: true,
  });
});
