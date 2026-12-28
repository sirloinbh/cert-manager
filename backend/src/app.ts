import { meHandler } from '@sirloinbh/auth-client';
import express from 'express';
import type { Pool } from 'pg';
import { types } from 'pg';

import { tools } from './ai-tools.js';
import { registerCertificationRoutes } from './routes/certifications.js';
import { registerCourseCertificateRoutes } from './routes/course-certificates.js';
import { importPath, registerDataTransferRoutes } from './routes/data-transfer.js';
import { registerExamAttemptRoutes } from './routes/exam-attempts.js';
import { registerSearchRoutes } from './routes/search.js';
import { registerStudyPlanRoutes } from './routes/study-plans.js';
import { registerUserActionRoutes } from './routes/user-actions.js';
import { setInt8Parser } from './standard/db.js';
import { appCommit } from './standard/health.js';
import { errorHandler, notFound, requestLog, serviceDate } from './standard/http.js';
import { idempotent } from './standard/idempotency.js';
import { registerLevelRoutes } from './standard/level.js';
import { registerMeSummary } from './standard/me-summary.js';
import { apiRateLimit } from './standard/rate-limit.js';
import { registerToolRoutes } from './standard/tools.js';
import { settingsHandlers } from './standard/user-settings.js';
import type { ObjectStorage } from './storage.js';
import { type Access, scopedPool, toolsAsCaller, userScope } from './user-scope.js';

// DATE columns stay YYYY-MM-DD strings so the service time zone never shifts them.
types.setTypeParser(1082, (value) => value);
setInt8Parser(types);

export function createApp(
  basePool: Pool,
  options: {
    today?: () => string;
    requestsPerMinute?: number | undefined;
    auth?: express.RequestHandler | undefined;
    // Who may use the API while the database does not keep users apart (#276); see user-scope.ts. Unset: everyone.
    access?: Access | undefined;
    // shared-ai's public key (project-standards#711). None by default: /internal/tools is then a JSON 404.
    toolsPublicKey?: string | undefined;
    // The token shared-auth sends to read a user's summary (#1600). None: only the signed-in route exists.
    meSummaryToken?: string | undefined;
    // #238 Where certificate files live. None: uploads and downloads answer 503, everything else works.
    storage?: ObjectStorage | undefined;
  } = {},
) {
  // With the sign-in on, every request's queries run as the signed-in user (#276). Jobs started outside the app
  // and a local run without sign-in use the plain pool.
  const pool = options.auth ? scopedPool(basePool) : basePool;
  const today = options.today ?? (() => serviceDate());
  const app = express();
  app.disable('x-powered-by');
  // project-standards#552: a request ID and one JSON log line for every request, a refused one included.
  app.use(requestLog);
  // Before the body parser and every route, so a refused request costs neither parsing nor a query.
  apiRateLimit(
    app,
    options.requestsPerMinute === undefined ? {} : { limitPerMinute: options.requestsPerMinute },
  );
  const smallJson = express.json({ limit: '256kb' });
  // The data import takes a whole backup file, so its route reads its own body with a larger limit.
  app.use((req, res, next) => (req.path === importPath ? next() : smallJson(req, res, next)));
  // #139: health is registered before the guard, so it is public by route order, not by the guard's skip list.
  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'cert-manager', today: today(), commit: appCommit() });
  });
  // #116: the shared sign-in guards every /api route except /api/health, before any route registers.
  if (options.auth) {
    app.use('/api', options.auth);
    app.use('/api', userScope(options.access));
  }
  app.get('/api/me', meHandler);
  // The create routes take an Idempotency-Key (#282): a repeated key answers with the first result.
  app.use(
    ['/api/certifications', '/api/course-certificates', '/api/study-stages', '/api/user-actions'],
    idempotent(pool),
  );
  registerCertificationRoutes(app, pool, today);
  registerExamAttemptRoutes(app, pool, today);
  registerCourseCertificateRoutes(app, pool, options.storage);
  registerStudyPlanRoutes(app, pool, today);
  registerUserActionRoutes(app, pool, today);
  registerSearchRoutes(app, pool);
  registerDataTransferRoutes(app, pool, today, options.storage);
  // #1327: per-user time zone, weight unit and currency; `saved: false` tells the first-run guide to show.
  const settings = settingsHandlers(pool);
  app.get('/api/settings', settings.get);
  app.put('/api/settings', settings.put);
  // #266: the Level menu (central module, project-standards#1268).
  registerLevelRoutes(app, pool);
  // #1600: what the account center shows for "my apps": counts and last activity of the user's records, no content.
  registerMeSummary(app, {
    app: 'cert-manager',
    pool,
    tables: [
      ['certifications', 'updated_at'],
      ['exam_attempts', 'updated_at'],
      ['study_stages', 'updated_at'],
      ['study_tasks', 'updated_at'],
      ['course_certificates', 'updated_at'],
    ],
    serviceToken: options.meSummaryToken,
  });
  // AI tools for shared-ai on /internal/tools: outside /api, so nginx never forwards them and the signed call
  // token, not the session, is the check. shared-ai signs the tool and jti claims, so the app requires them.
  registerToolRoutes(app, {
    app: 'cert-manager',
    // With the sign-in on, a tool call runs as the user its signed token names (#276).
    tools: options.auth ? toolsAsCaller(tools, options.access) : tools,
    pool,
    publicKey: options.toolsPublicKey,
    requireBinding: true,
  });
  app.use('/api', notFound);
  app.use(errorHandler);
  return app;
}
