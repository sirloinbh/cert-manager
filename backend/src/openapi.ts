// The API's operation table. The document is built by the managed standard/openapi.ts from Zod schemas
// (z.toJSONSchema). `npm run openapi -w backend` writes docs/openapi.json; a test fails when it is out of date or
// when the table and the registered routes differ.
import { z } from 'zod/v4';

import { exportTables } from './data-transfer.js';
import { importFile } from './data-transfer-file.js';
import {
  actionList,
  actionSaved,
  attemptList,
  attemptSaved,
  certificationDetail,
  certificationList,
  certificationSaved,
  courseCertificateList,
  courseCertificateSaved,
  latestAttemptList,
  stageCreated,
  stageSaved,
  studyPlan,
  taskProgress,
  taskSaved,
  tasksInRange,
  tasksToday,
} from './responses.js';
import { certificationInput, certificationStatusInput } from './routes/certifications.js';
import { courseCertificateInput } from './routes/course-certificates.js';
import { attemptInput } from './routes/exam-attempts.js';
import { searchQuery } from './routes/search.js';
import {
  completionInput as taskCompletionInput,
  orderInput as taskOrderInput,
  rangeQuery,
  stageInput,
  taskInput,
} from './routes/study-plans.js';
import { actionInput, completionInput as actionCompletionInput } from './routes/user-actions.js';
import { levelOperations } from './standard/level.js';
import { buildOpenApi, type Operation } from './standard/openapi.js';

// Every registered route must appear here exactly once (checked when building).
// Every route that reads an id, a body or a query also answers 400 when validation fails.
const routes: Record<string, Operation> = {
  'GET /api/health': {
    summary: 'Check the server and database connection',
    status: [200, 500],
    public: true,
  },
  'GET /api/me': { summary: 'Get the signed-in user', status: [200, 401, 503] },
  'GET /api/me/summary': {
    summary: 'Count the signed-in user’s records for the account center',
    status: [200, 401, 503],
  },

  'GET /api/settings': {
    summary:
      "Read the signed-in user's time zone, weight unit and currency (saved: false until they save)",
    status: [200],
  },
  'PUT /api/settings': {
    summary: "Save the signed-in user's time zone, weight unit and currency",
    status: [200, 400],
  },
  'GET /api/grade-scales': { summary: 'List the grade scales a goal can use', status: [200] },
  'GET /api/certifications': {
    summary: 'List certification goals, grouped by category and nearest exam date first',
    response: ['CertificationList', certificationList],
    status: [200],
  },
  'GET /api/certifications/:id': {
    summary: 'Get one certification goal',
    response: ['CertificationDetail', certificationDetail],
    status: [200, 400, 404],
  },
  'POST /api/certifications': {
    summary: 'Add a certification goal; a validity type of months needs the validity months',
    body: ['Certification', certificationInput],
    response: ['CertificationSaved', certificationSaved],
    status: [201, 400],
  },
  'PUT /api/certifications/:id': {
    summary: 'Replace a certification goal; the same cross-field rules as adding apply',
    body: ['Certification', certificationInput],
    response: ['CertificationSaved', certificationSaved],
    status: [200, 400, 404],
  },
  'PATCH /api/certifications/:id/status': {
    summary: 'Change only the status of a certification goal; other fields stay as stored',
    body: ['CertificationStatus', certificationStatusInput],
    response: ['CertificationSaved', certificationSaved],
    status: [200, 400, 404],
  },
  'DELETE /api/certifications/:id': {
    summary: 'Delete a certification goal',
    status: [204, 400, 404],
  },

  'GET /api/exam-attempts/latest': {
    summary: 'Get the latest exam attempt of each goal, with its expiry',
    response: ['LatestExamAttemptList', latestAttemptList],
    status: [200],
  },
  'GET /api/certifications/:id/attempts': {
    summary: 'List the exam attempts of a goal',
    response: ['ExamAttemptList', attemptList],
    status: [200, 400, 404],
  },
  'POST /api/certifications/:id/attempts': {
    summary:
      'Add an exam attempt; a pending outcome takes no score or grade, and a left-out expiry date asks for the goal default',
    body: ['ExamAttempt', attemptInput],
    response: ['ExamAttemptSaved', attemptSaved],
    status: [201, 400, 404],
  },
  'PUT /api/certifications/:id/attempts/:attemptId': {
    summary: 'Replace an exam attempt; the same cross-field rules as adding apply',
    body: ['ExamAttempt', attemptInput],
    response: ['ExamAttemptSaved', attemptSaved],
    status: [200, 400, 404],
  },
  'DELETE /api/certifications/:id/attempts/:attemptId': {
    summary: 'Delete an exam attempt',
    status: [204, 400, 404],
  },

  'GET /api/certifications/:id/plan': {
    summary: 'Get the study plan of a goal: its stages with their tasks',
    response: ['StudyPlan', studyPlan],
    status: [200, 400, 404],
  },
  'GET /api/study-tasks/today': {
    summary: 'List the open study tasks due today or earlier',
    response: ['StudyTasksToday', tasksToday],
    status: [200],
  },
  'GET /api/study-tasks': {
    summary: 'List the study tasks due from one day to another, both included (at most 366 days)',
    query: rangeQuery,
    response: ['StudyTasksInRange', tasksInRange],
    status: [200, 400],
  },
  'GET /api/study-tasks/progress': {
    summary: 'List the goals that have study tasks with how many tasks are done and in all',
    response: ['StudyTaskProgress', taskProgress],
    status: [200],
  },
  'POST /api/certifications/:id/stages': {
    summary: 'Add a study stage to a goal, last among its stages',
    body: ['StudyStage', stageInput],
    response: ['StudyStageCreated', stageCreated],
    status: [201, 400, 404],
  },
  'PUT /api/study-stages/:id': {
    summary: 'Replace a study stage; the end date must not be before the start date',
    body: ['StudyStage', stageInput],
    response: ['StudyStageSaved', stageSaved],
    status: [200, 400, 404],
  },
  'DELETE /api/study-stages/:id': {
    summary: 'Delete a study stage with its tasks',
    status: [204, 400, 404],
  },
  'POST /api/study-stages/:id/tasks': {
    summary: 'Add a task to a study stage',
    body: ['StudyTask', taskInput],
    response: ['StudyTaskSaved', taskSaved],
    status: [201, 400, 404],
  },
  'PUT /api/study-stages/:id/tasks/order': {
    summary: 'Put the tasks of a study stage in a new order (send every task id of the stage)',
    body: ['StudyTaskOrder', taskOrderInput],
    status: [204, 400, 404, 409],
  },
  'PUT /api/study-tasks/:id': {
    summary: 'Replace a study task',
    body: ['StudyTask', taskInput],
    response: ['StudyTaskSaved', taskSaved],
    status: [200, 400, 404],
  },
  'PATCH /api/study-tasks/:id/completion': {
    summary: 'Mark a study task completed or open again',
    body: ['StudyTaskCompletion', taskCompletionInput],
    response: ['StudyTaskSaved', taskSaved],
    status: [200, 400, 404],
  },
  'DELETE /api/study-tasks/:id': { summary: 'Delete a study task', status: [204, 400, 404] },

  'GET /api/course-certificates': {
    summary: 'List online course certificates, newest completion first',
    response: ['CourseCertificateList', courseCertificateList],
    status: [200],
  },
  'GET /api/course-certificates/:id': {
    summary: 'Get one online course certificate',
    response: ['CourseCertificateSaved', courseCertificateSaved],
    status: [200, 400, 404],
  },
  'POST /api/course-certificates': {
    summary:
      'Add an online course certificate; the links must be http or https and the hours a whole number from 1 to 10000',
    body: ['CourseCertificate', courseCertificateInput],
    response: ['CourseCertificateSaved', courseCertificateSaved],
    status: [201, 400],
  },
  'PUT /api/course-certificates/:id': {
    summary: 'Replace an online course certificate; the same rules as adding apply',
    body: ['CourseCertificate', courseCertificateInput],
    response: ['CourseCertificateSaved', courseCertificateSaved],
    status: [200, 400, 404],
  },
  'DELETE /api/course-certificates/:id': {
    summary: 'Delete an online course certificate and its file',
    status: [204, 400, 404],
  },
  'PUT /api/course-certificates/:id/file': {
    summary:
      'Attach or replace the certificate file: send the raw PNG, JPEG or PDF bytes (up to 5 MB) with its content type',
    response: ['CourseCertificateSaved', courseCertificateSaved],
    status: [200, 400, 404, 413, 415, 503],
  },
  'GET /api/course-certificates/:id/file': {
    summary: 'Download the certificate file',
    status: [200, 400, 404, 503],
    produces: 'application/octet-stream',
  },
  'DELETE /api/course-certificates/:id/file': {
    summary: 'Remove the certificate file; the record stays',
    response: ['CourseCertificateSaved', courseCertificateSaved],
    status: [200, 400, 404, 503],
  },

  'GET /api/user-actions': {
    summary: 'List the open custom tasks, including those whose reminder day is still to come',
    response: ['UserActionList', actionList],
    status: [200],
  },
  'POST /api/user-actions': {
    summary:
      'Add a custom task; the due date must not be before the reminder start date and a link must be http or https',
    body: ['UserAction', actionInput],
    response: ['UserActionSaved', actionSaved],
    status: [201, 400],
  },
  'PUT /api/user-actions/:id': {
    summary: 'Replace a custom task; the same rules as adding one apply',
    body: ['UserAction', actionInput],
    response: ['UserActionSaved', actionSaved],
    status: [200, 400, 404],
  },
  'PUT /api/user-actions/:id/completion': {
    summary: 'Mark a custom task completed or open again',
    body: ['UserActionCompletion', actionCompletionInput],
    response: ['UserActionSaved', actionSaved],
    status: [200, 400, 404],
  },
  'DELETE /api/user-actions/:id': { summary: 'Delete a custom task', status: [204, 400, 404] },

  'GET /api/search': {
    summary:
      'Search certification goals, course certificates, study stages and study tasks for every word of q (1-100 characters, ignoring case); at most 20 records, newest first; answers { results } of { title, href, kind, snippet }',
    query: searchQuery,
    status: [200, 400],
  },
  'GET /api/data-transfer/export': {
    summary:
      'Download all personal data as one JSON file (version, export time, and the certifications, exam attempts, study stages, study tasks, custom tasks and course certificates, and the Level menu data as a `level` section)',
    status: [200],
  },
  'GET /api/data-transfer/export/:table': {
    summary:
      'Download one table of the export as a CSV file for a spreadsheet; the table is certifications, examAttempts, studyStages, studyTasks, userActions or courseCertificates',
    params: { table: z.enum(exportTables.map((table) => table.name) as [string, ...string[]]) },
    produces: 'text/csv',
    status: [200, 404],
  },
  'POST /api/data-transfer/import': {
    summary:
      'Merge an export file into the database, keeping what exists: rows whose natural key is already stored are skipped and never overwritten, the rest are added in one transaction; a stored course certificate without a file gets the one in the backup; a bad file changes nothing. The optional `level` section is restored only into an empty Level menu; otherwise the existing plan is kept (result.level.restored is false)',
    body: ['DataExport', importFile],
    status: [200, 400],
  },
  // #266: the Level menu routes come with the central module (project-standards#1268).
  ...levelOperations,
};

// #143: the shared sign-in can answer 503 (unavailable or not configured) on every guarded route; the builder adds 401.
export const operations: Record<string, Operation> = Object.fromEntries(
  Object.entries(routes).map(([route, op]) => [
    route,
    op.public || op.status.includes(503)
      ? op
      : { ...op, status: [...op.status, 503] as Operation['status'] },
  ]),
);

const statusText: Record<number, string> = {
  200: 'Success',
  201: 'Created',
  204: 'Success, no content',
  400: 'Input validation failed',
  401: 'Sign-in required (no session from the shared sign-in)',
  404: 'No target',
  500: 'Server error',
  503: 'The shared sign-in is unavailable or not configured',
};

export const document = buildOpenApi({
  title: 'Cert Manager API',
  description:
    'Dates are YYYY-MM-DD (Asia/Seoul). Every route can also answer 429 when the API rate limit is exceeded. Every error response is { error: English message }.',
  errorDescription: 'English error message',
  operations,
  statusText,
});
