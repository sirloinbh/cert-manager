import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { goalExists } from '../data/goals.js';
import {
  createStage,
  createTask,
  deleteStage,
  deleteTask,
  planOf,
  planProgress,
  reorderTasks,
  setCompleted,
  tasksBetween,
  tasksDue,
  updateStage,
  updateTask,
} from '../data/study-plans.js';
import { HttpError, parseId } from '../standard/http.js';
import { body, calendarDate } from '../validation.js';

// Study plans (#33): a goal's stages and their tasks. Columns and rules: docs/design/scope-and-data-model.md section 5.
// The SQL is in data/study-plans.ts (#281); the routes parse the request and answer.

const title = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .refine((value) => value.length >= 1, `${label} is required`)
    .refine((value) => value.length <= 200, `${label} must be 200 characters or fewer`);

// express.json() accepts an array or a bare value too; the message stays English.
const objectMessage = { error: 'Request body must be a JSON object' };

// PUT replaces the whole stage or task, so POST and PUT share one input.
export const stageInput = z
  .object(
    {
      title: title('Stage name'),
      startDate: calendarDate('Start date').nullable().default(null),
      endDate: calendarDate('End date').nullable().default(null),
    },
    objectMessage,
  )
  .superRefine((input, ctx) => {
    if (input.startDate && input.endDate && input.startDate > input.endDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'End date must be on or after the start date',
      });
    }
  });

export const taskInput = z.object(
  {
    title: title('Task'),
    dueDate: calendarDate('Due date').nullable().default(null),
  },
  objectMessage,
);

// The stage's tasks in their new order: every task of the stage, once (#289).
export const orderInput = z.object(
  {
    taskIds: z
      .array(
        z.number({ error: 'Task ids must be numbers' }).int('Task ids must be whole numbers'),
        {
          error: 'Task ids must be a list',
        },
      )
      .max(500, 'Send at most 500 task ids'),
  },
  objectMessage,
);

export const completionInput = z.object(
  { completed: z.boolean({ error: 'Completed must be true or false' }) },
  objectMessage,
);

// ?from=YYYY-MM-DD&to=YYYY-MM-DD, both required, at most a year apart (the Week and 12 weeks pages ask for 7 and 84 days).
const maxRangeDays = 366;
export const rangeQuery = z
  .object({ from: calendarDate('From date'), to: calendarDate('To date') })
  .superRefine((range, ctx) => {
    if (range.from > range.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'To date must be on or after the from date',
      });
    } else if (
      (Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000 >=
      maxRangeDays
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: `The range must be at most ${maxRangeDays} days`,
      });
    }
  });

const goalNotFound = 'Certification goal not found';
const stageNotFound = 'Study stage not found';
const taskNotFound = 'Task not found';

export function registerStudyPlanRoutes(app: Express, pool: Pool, today: () => string) {
  // Stages in order, each with its tasks in order.
  app.get('/api/certifications/:id/plan', async (req, res) => {
    const id = parseId(req.params.id, 'certification goal');
    const current = today();
    if (!(await goalExists(pool, id))) throw new HttpError(404, goalNotFound);
    const { stages, tasks } = await planOf(pool, id, current);
    res.json({
      today: current,
      stages: stages.map((stage) => ({
        ...stage,
        tasks: tasks.filter((task) => task.stageId === stage.id),
      })),
    });
  });

  // The dashboard's list: not done and due today or earlier, the oldest first.
  app.get('/api/study-tasks/today', async (_req, res) => {
    const current = today();
    res.json({ today: current, tasks: await tasksDue(pool, current) });
  });

  // The Week and 12 weeks pages: every task (done or not) due from one day to another, both included, by due date.
  app.get('/api/study-tasks', async (req, res) => {
    const { from, to } = rangeQuery.parse(req.query);
    const current = today();
    res.json({ today: current, from, to, tasks: await tasksBetween(pool, current, from, to) });
  });

  // The dashboard's plan progress: the tasks of each goal that has any, done and in all.
  app.get('/api/study-tasks/progress', async (_req, res) => {
    res.json({ goals: await planProgress(pool) });
  });

  // A new stage or task goes last, under a row lock (data/study-plans.ts).
  app.post('/api/certifications/:id/stages', async (req, res) => {
    const id = parseId(req.params.id, 'certification goal');
    const input = stageInput.parse(body(req.body));
    const stage = await createStage(pool, id, input);
    if (!stage) throw new HttpError(404, goalNotFound);
    res.status(201).json({ stage: { ...stage, tasks: [] } });
  });

  app.put('/api/study-stages/:id', async (req, res) => {
    const id = parseId(req.params.id, 'study stage');
    const input = stageInput.parse(body(req.body));
    const stage = await updateStage(pool, id, input);
    if (!stage) throw new HttpError(404, stageNotFound);
    res.json({ stage });
  });

  // Its tasks go with it.
  app.delete('/api/study-stages/:id', async (req, res) => {
    const id = parseId(req.params.id, 'study stage');
    if (!(await deleteStage(pool, id))) throw new HttpError(404, stageNotFound);
    res.status(204).end();
  });

  app.post('/api/study-stages/:id/tasks', async (req, res) => {
    const id = parseId(req.params.id, 'study stage');
    const input = taskInput.parse(body(req.body));
    const task = await createTask(pool, id, input, today());
    if (!task) throw new HttpError(404, stageNotFound);
    res.status(201).json({ task });
  });

  // Moves tasks within their stage: send all of the stage's task ids in the new order. 409 when the stage's tasks are not
  // those ids (one was added or deleted elsewhere), so the page reloads instead of guessing.
  app.put('/api/study-stages/:id/tasks/order', async (req, res) => {
    const id = parseId(req.params.id, 'study stage');
    const { taskIds } = orderInput.parse(body(req.body));
    const result = await reorderTasks(pool, id, taskIds);
    if (result === 'missing-stage') throw new HttpError(404, stageNotFound);
    if (result === 'mismatch')
      throw new HttpError(409, 'The tasks of this stage changed. Reload the plan and try again');
    res.status(204).end();
  });

  app.put('/api/study-tasks/:id', async (req, res) => {
    const id = parseId(req.params.id, 'task');
    const input = taskInput.parse(body(req.body));
    const task = await updateTask(pool, id, input, today());
    if (!task) throw new HttpError(404, taskNotFound);
    res.json({ task });
  });

  // Asking for a finished task to be finished again keeps the moment it was first finished.
  app.patch('/api/study-tasks/:id/completion', async (req, res) => {
    const id = parseId(req.params.id, 'task');
    const input = completionInput.parse(body(req.body));
    const task = await setCompleted(pool, id, input.completed, today());
    if (!task) throw new HttpError(404, taskNotFound);
    res.json({ task });
  });

  app.delete('/api/study-tasks/:id', async (req, res) => {
    const id = parseId(req.params.id, 'task');
    if (!(await deleteTask(pool, id))) throw new HttpError(404, taskNotFound);
    res.status(204).end();
  });
}
