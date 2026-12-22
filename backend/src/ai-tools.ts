// The first AI tool of Cert Manager (project-standards#711, ADR-0017). shared-ai lists and calls it over
// /internal/tools; standard/tools.ts checks the signed call, the scope, and writes the audit row.
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { listEarned } from './earned-certifications.js';
import { listCertifications } from './routes/certifications.js';
import { scheduleItems, scheduleRange } from './schedule-items.js';
import { serviceDate } from './standard/http.js';
import { defineTool } from './standard/tools.js';
import { todaySummary } from './today-summary.js';

type Db = Pick<Pool, 'query'>;

// The goals are listed in the route's order; a call returns at most one page, never the whole table.
const listInput = z.object({ limit: z.number().int().min(1).max(200).default(50) });

export const tools = [
  defineTool({
    name: 'today_summary',
    description:
      "Today's figures of this app for the home screen: a headline, up to 4 label/value pairs, whether anything was recorded, and the app path to open. Counts only; no names, titles or notes.",
    input: z.object({ date: z.iso.date().optional() }),
    access: 'read',
    action: 'read',
    entity: 'summary',
    run: async ({ date }, { db }: { db: Pick<Pool, 'query'> }) => ({
      result: await todaySummary(db, date ?? serviceDate()),
    }),
  }),
  defineTool({
    name: 'schedule_items',
    description:
      'Exam dates and study tasks between two Asia/Seoul dates (YYYY-MM-DD, at most 62 days), in date order, done or not. Titles are certification and task names; no memos.',
    input: scheduleRange,
    access: 'read',
    action: 'read',
    entity: 'schedule',
    run: async (range, { db }: { db: Db }) => ({ result: await scheduleItems(db, range) }),
  }),
  defineTool({
    name: 'list_certifications',
    description:
      'List the certification goals, grouped by category (english, dev, life) and then by the nearest target exam date: name, status, goal, target score or grade, exam date, days until the exam, validity and memo. `limit` is the most goals returned (default 50, at most 200).',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'certification',
    run: async ({ limit }, { db }: { db: Db }) => ({
      result: await listCertifications(db, limit),
    }),
  }),
  defineTool({
    name: 'list_earned_certifications',
    description:
      'List what the user has earned, for a portfolio: the certifications passed (name, issuer, category, pass date, score or grade, expiry date and days until expiry, from the newest passed or scored attempt of each goal) and the online course certificates (title, provider, completion date, certificate link). Newest first. `limit` is the most rows returned in each list (default 50, at most 200).',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'certification',
    run: async ({ limit }, { db }: { db: Db }) => ({
      result: await listEarned(db, limit),
    }),
  }),
];
