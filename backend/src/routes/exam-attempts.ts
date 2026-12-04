import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import {
  createAttempt,
  deleteAttempt,
  latestAttempts,
  listAttempts,
  updateAttempt,
} from '../data/exam-attempts.js';
import { goalExists } from '../data/goals.js';
import { HttpError, parseId } from '../standard/http.js';
import { body, calendarDate, shortText } from '../validation.js';

// Exam attempts and earned certifications (#32). Columns and rules: docs/design/scope-and-data-model.md section 5.
// The SQL is in data/exam-attempts.ts (#281); the routes parse the request and answer.

const outcomes = ['waiting', 'passed', 'failed', 'scored'] as const;

// PUT replaces the whole attempt, so POST and PUT share one input.
// expiresOn: a date is the user's value, null means "not known", and omitting it asks for the goal's default.
export const attemptInput = z
  .object(
    {
      examDate: calendarDate('Exam date'),
      outcome: z
        .enum(outcomes, { error: 'Outcome must be Pending, Passed, Failed, or Score/grade' })
        .default('waiting'),
      score: z
        .number({ error: 'Score must be a number' })
        .int('Score must be a whole number')
        .min(0, 'Score must be 0 or more')
        .max(100000, 'Score must be 100000 or less')
        .nullable()
        .default(null),
      grade: shortText('Grade').nullable().default(null),
      expiresOn: calendarDate('Expiry date').nullable().optional(),
      memo: z.string({ error: 'Memo must be text' }).default(''),
    },
    // express.json() accepts an array or a bare value too; the message stays English.
    { error: 'Request body must be a JSON object' },
  )
  .superRefine((input, ctx) => {
    if (input.outcome === 'waiting' && (input.score !== null || input.grade)) {
      ctx.addIssue({
        code: 'custom',
        path: ['outcome'],
        message: 'Leave the score and grade empty while the outcome is Pending',
      });
    }
    if (input.expiresOn && (input.outcome === 'waiting' || input.outcome === 'failed')) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiresOn'],
        message: 'Only a passed or scored attempt can have an expiry date',
      });
    }
    if (input.expiresOn && input.expiresOn < input.examDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiresOn'],
        message: 'Expiry date must be on or after the exam date',
      });
    }
  });

const goalNotFound = 'Certification goal not found';
const attemptNotFound = 'Exam attempt not found';

export function registerExamAttemptRoutes(app: Express, pool: Pool, today: () => string) {
  // The newest passed or scored attempt of each goal, which decides that goal's expiry on the dashboard.
  app.get('/api/exam-attempts/latest', async (_req, res) => {
    const current = today();
    res.json({ today: current, attempts: await latestAttempts(pool, current) });
  });

  // Newest exam first.
  app.get('/api/certifications/:id/attempts', async (req, res) => {
    const id = parseId(req.params.id, 'certification goal');
    const current = today();
    if (!(await goalExists(pool, id))) throw new HttpError(404, goalNotFound);
    res.json({ today: current, attempts: await listAttempts(pool, id, current) });
  });

  app.post('/api/certifications/:id/attempts', async (req, res) => {
    const id = parseId(req.params.id, 'certification goal');
    const input = attemptInput.parse(body(req.body));
    const attempt = await createAttempt(pool, id, input, today());
    if (!attempt) throw new HttpError(404, goalNotFound);
    res.status(201).json({ attempt });
  });

  app.put('/api/certifications/:id/attempts/:attemptId', async (req, res) => {
    const id = parseId(req.params.id, 'certification goal');
    const attemptId = parseId(req.params.attemptId, 'exam attempt');
    const input = attemptInput.parse(body(req.body));
    const attempt = await updateAttempt(pool, id, attemptId, input, today());
    if (!attempt) throw new HttpError(404, attemptNotFound);
    res.json({ attempt });
  });

  app.delete('/api/certifications/:id/attempts/:attemptId', async (req, res) => {
    const id = parseId(req.params.id, 'certification goal');
    const attemptId = parseId(req.params.attemptId, 'exam attempt');
    if (!(await deleteAttempt(pool, id, attemptId))) throw new HttpError(404, attemptNotFound);
    res.status(204).end();
  });
}
