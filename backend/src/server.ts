import { Pool } from 'pg';

import { createApp } from './app.js';
import { listenHost, sharedAuth } from './standard/auth.js';
import { createPool } from './standard/db.js';
import { schedulePurge } from './standard/idempotency.js';
import { storageFromEnv } from './storage-s3.js';
import { accessFromEnv } from './user-scope.js';

const port = Number(process.env['PORT'] ?? 3106);
// #139: fail fast with a clear message instead of a late connection error.
if (!process.env['DATABASE_URL']) throw new Error('DATABASE_URL is required');
const pool = createPool(new Pool({ connectionString: process.env['DATABASE_URL'] }));
// #139: an idle client error (for example a DB restart) is logged; without a listener it would crash Node.
pool.on('error', (error) => console.error('Idle database client error:', error.message));
// Without the sign-in (local development) the API listens on 127.0.0.1 only; with it, on every interface (#866, #898).
// #1471 Stored Idempotency-Key answers expire after a day; this deletes them every few hours.
schedulePurge(pool);
const auth = sharedAuth();
// Who may use the API while the database role does not keep users apart (#276); refuses to start without OWNER_USER_ID.
const access = auth ? await accessFromEnv(pool) : undefined;
const server = createApp(pool, {
  auth,
  access,
  toolsPublicKey: process.env['AI_TOOLS_PUBLIC_KEY'],
  meSummaryToken: process.env['ME_SUMMARY_TOKEN'],
  // #238 Without FILE_BUCKET the file calls answer 503 and the rest works.
  storage: storageFromEnv(),
}).listen(port, listenHost(auth !== undefined), () => console.log(`API http://localhost:${port}`));
process.on('SIGTERM', () =>
  server.close(() => {
    void pool.end();
  }),
);
