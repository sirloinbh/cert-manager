import { z } from 'zod/v4';

import { certificationInput, certificationStatusInput } from './routes/certifications.js';
import { attemptInput } from './routes/exam-attempts.js';

// What the routes send (#419), for `response` in openapi.ts. The API tests check every answer against these, so a new
// field, or one that must stay on the server (a storage key), has to be added here before a test passes.

const id = z.int().min(1);
const day = z.iso.date();
const time = z.iso.datetime();
const days = z.int().nullable();
const { category, validityKind } = certificationInput.shape;

const certification = z.object({
  id,
  name: z.string(),
  category,
  issuer: z.string(),
  status: certificationStatusInput.shape.status,
  goalText: z.string(),
  targetScore: z.int().nullable(),
  targetExamDate: day.nullable(),
  daysUntilExam: days,
  validityKind: validityKind.unwrap(),
  validityMonths: z.int().nullable(),
  memo: z.string(),
  gradeScale: z.string(),
  targetGrade: z.string().nullable(),
});
export const certificationList = z.object({ today: day, certifications: z.array(certification) });
export const certificationDetail = z.object({ today: day, certification });
export const certificationSaved = z.object({ certification });

const attempt = z.object({
  id,
  certificationId: id,
  examDate: day,
  outcome: attemptInput.shape.outcome.unwrap(),
  score: z.int().nullable(),
  grade: z.string().nullable(),
  expiresOn: day.nullable(),
  daysUntilExpiry: days,
  memo: z.string(),
});
export const attemptList = z.object({ today: day, attempts: z.array(attempt) });
export const attemptSaved = z.object({ attempt });
export const latestAttemptList = z.object({
  today: day,
  attempts: z.array(attempt.extend({ name: z.string(), validityKind: validityKind.unwrap() })),
});

const task = z.object({
  id,
  stageId: id,
  title: z.string(),
  position: z.int(),
  dueDate: day.nullable(),
  daysUntilDue: days,
  completedAt: time.nullable(),
});
const stage = z.object({
  id,
  certificationId: id,
  title: z.string(),
  position: z.int(),
  startDate: day.nullable(),
  endDate: day.nullable(),
});
const stageWithTasks = stage.extend({ tasks: z.array(task) });
const goalTasks = z.array(task.extend({ certificationId: id, certificationName: z.string() }));
export const studyPlan = z.object({ today: day, stages: z.array(stageWithTasks) });
export const stageCreated = z.object({ stage: stageWithTasks });
export const stageSaved = z.object({ stage });
export const taskSaved = z.object({ task });
export const tasksToday = z.object({ today: day, tasks: goalTasks });
export const tasksInRange = z.object({ today: day, from: day, to: day, tasks: goalTasks });
export const taskProgress = z.object({
  goals: z.array(
    z.object({ certificationId: id, certificationName: z.string(), total: z.int(), done: z.int() }),
  ),
});

const courseCertificate = z.object({
  id,
  title: z.string(),
  provider: z.string(),
  courseUrl: z.string(),
  credentialUrl: z.string(),
  completedOn: day,
  hours: z.int().nullable(),
  memo: z.string(),
  fileType: z.string().nullable(),
  fileVersion: z.string().nullable(),
});
export const courseCertificateList = z.object({ courseCertificates: z.array(courseCertificate) });
export const courseCertificateSaved = z.object({ courseCertificate });

const action = z.object({
  id,
  title: z.string(),
  note: z.string(),
  linkUrl: z.string(),
  remindFrom: day,
  dueDate: day.nullable(),
  daysUntilDue: days,
  completedAt: time.nullable(),
});
export const actionList = z.object({ today: day, actions: z.array(action) });
export const actionSaved = z.object({ action });
