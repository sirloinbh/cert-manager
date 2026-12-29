import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, expect, test } from 'vitest';

import { App } from './app';
import type { Certification } from './certification-data';
import type { ExamAttempt } from './exam-attempt-data';
import type { GradeScale } from './grade-scale-data';
import { preloadPages } from './pages';
import { type FakeRequest, fakeRoutes, reply } from './test/fake-routes';
import { must } from './test/must';

// The pages are lazy chunks (#279); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

const today = '2026-10-31';

const scales: GradeScale[] = [
  {
    key: 'toeic',
    label: 'TOEIC (CEFR mapping)',
    note: 'CEFR 안내',
    sourceUrl: 'https://example.com/toeic',
    ranked: true,
    levels: [
      { value: 'B1', label: 'B1', minScore: 550, maxScore: 784 },
      { value: 'B2', label: 'B2', minScore: 785, maxScore: 944 },
    ],
  },
  {
    key: 'toeic_speaking',
    label: 'TOEIC Speaking',
    note: 'IM 안내',
    sourceUrl: 'https://example.com/speaking',
    ranked: true,
    levels: [
      { value: 'IM1', label: 'IM1', minScore: 110, maxScore: 130 },
      { value: 'IM2', label: 'IM2', minScore: 110, maxScore: 130 },
      { value: 'IM3', label: 'IM3', minScore: 110, maxScore: 130 },
      { value: 'IH', label: 'IH', minScore: 140, maxScore: 150 },
    ],
  },
  {
    key: 'information_processing',
    label: 'National Technical Qualification (Information Processing)',
    note: 'Information note',
    sourceUrl: 'https://example.com/ip',
    ranked: true,
    levels: [
      { value: '기능사', label: 'Craftsman (Gineungsa)', minScore: null, maxScore: null },
      { value: '기사', label: 'Engineer (Gisa)', minScore: null, maxScore: null },
    ],
  },
  {
    key: 'aws',
    label: 'AWS certifications',
    note: 'AWS note',
    sourceUrl: 'https://example.com/aws',
    ranked: true,
    levels: [
      { value: 'Associate', label: 'Associate', minScore: null, maxScore: null },
      { value: 'Professional', label: 'Professional', minScore: null, maxScore: null },
      {
        value: 'Specialty',
        label: 'Specialty',
        minScore: null,
        maxScore: null,
        offLadder: true,
      },
    ],
  },
  {
    key: 'driver_license',
    label: 'Driver license types',
    note: 'License note',
    sourceUrl: 'https://example.com/driver',
    ranked: false,
    levels: [
      { value: '2종 보통', label: 'Class 2 Regular', minScore: null, maxScore: null },
      { value: '1종 보통', label: 'Class 1 Regular', minScore: null, maxScore: null },
    ],
  },
];

const goal = (fields: Partial<Certification> = {}): Certification => ({
  id: 1,
  name: '토익',
  category: 'english',
  issuer: '',
  status: 'planned',
  goalText: '',
  targetScore: null,
  targetExamDate: null,
  daysUntilExam: null,
  validityKind: 'none',
  validityMonths: null,
  memo: '',
  gradeScale: 'toeic',
  targetGrade: 'B2',
  ...fields,
});

const attempt = (fields: Partial<ExamAttempt>): ExamAttempt => ({
  id: 5,
  certificationId: 1,
  examDate: '2026-03-15',
  outcome: 'scored',
  score: null,
  grade: '',
  expiresOn: null,
  daysUntilExpiry: null,
  memo: '',
  ...fields,
});

function fakeApi(
  options: {
    goal?: Certification;
    attempts?: ExamAttempt[];
    scalesFail?: boolean;
    /** Answers the list only once this settles. */
    scalesHold?: Promise<unknown>;
  } = {},
) {
  let current = options.goal ?? goal();
  let attempts = options.attempts ?? [];
  return fakeRoutes([
    ['GET', '/api/health', () => reply(200, { ok: true, today })],
    // #1327: saved settings, so the first-run guide stays out of the way.
    [
      'GET',
      '/api/settings',
      () =>
        reply(200, {
          settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
          saved: true,
        }),
    ],
    ['GET', '/api/user-actions', () => reply(200, { today, actions: [] })],
    [
      'GET',
      '/api/grade-scales',
      () =>
        Promise.resolve(options.scalesHold).then(() =>
          options.scalesFail
            ? reply(500, { error: 'A server error occurred' })
            : reply(200, { scales }),
        ),
    ],
    [
      'POST',
      '/api/certifications',
      ({ body }) => {
        current = goal({ ...(body as Partial<Certification>), id: 1 });
        return reply(201, { certification: current });
      },
    ],
    // The goal list shows each goal's plan progress.
    ['GET', '/api/study-tasks/progress', () => reply(200, { goals: [] })],
    ['GET', '/api/certifications', () => reply(200, { today, certifications: [current] })],
    [
      'PATCH',
      '/api/certifications/1/status',
      ({ body }) => {
        current = { ...current, status: body?.['status'] as Certification['status'] };
        return reply(200, { certification: current });
      },
    ],
    ['GET', '/api/certifications/1', () => reply(200, { today, certification: current })],
    [
      'PUT',
      '/api/certifications/1',
      ({ body }) => {
        current = goal({ ...(body as Partial<Certification>), id: 1 });
        return reply(200, { today, certification: current });
      },
    ],
    ['GET', '/api/certifications/1/plan', () => reply(200, { today, stages: [] })],
    [
      'POST',
      '/api/certifications/1/attempts',
      ({ body }) => {
        const saved = attempt({ ...(body as Partial<ExamAttempt>), id: 9 });
        attempts = [saved, ...attempts];
        return reply(201, { attempt: saved });
      },
    ],
    ['GET', '/api/certifications/1/attempts', () => reply(200, { today, attempts })],
    [
      'PUT',
      /\/api\/certifications\/1\/attempts\/\d+/,
      ({ body }) => {
        const saved = attempt({ ...(body as Partial<ExamAttempt>), id: 5 });
        attempts = [saved];
        return reply(200, { attempt: saved });
      },
    ],
  ]);
}

const openDetail = async (options?: Parameters<typeof fakeApi>[0]) => {
  const api = fakeApi(options);
  window.history.pushState({}, '', '/certifications/1');
  render(<App />);
  await screen.findByRole('heading', { level: 3, name: /grades$/ });
  return api;
};

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const addRecord = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Add attempt' }));
  change('Exam date', '2026-03-15');
  change('Outcome', 'scored');
};

const sentAttempt = (api: { sent: FakeRequest[] }) =>
  api.sent.find((item) => item.method === 'POST' && item.path.endsWith('/attempts'))?.body;

test('the detail page shows the scale from the top with the target and its source', async () => {
  await openDetail();
  const ladder = screen.getByRole('heading', { level: 3, name: 'TOEIC (CEFR mapping) grades' })
    .parentElement as HTMLElement;
  const rows = within(ladder).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('B2');
  expect(rows[0]).toHaveTextContent('Target');
  expect(rows[0]).toHaveTextContent('785-944');
  expect(rows[1]).toHaveTextContent('B1');
  expect(within(ladder).getByRole('link', { name: 'View source' })).toHaveAttribute(
    'href',
    'https://example.com/toeic',
  );
  expect(screen.getByText('Target grade')).toBeInTheDocument();
});

test('AWS Specialty sits outside the ladder, and the levels show English labels', async () => {
  await openDetail({ goal: goal({ gradeScale: 'aws', targetGrade: 'Professional' }) });
  const ladder = screen.getByRole('heading', { level: 3, name: 'AWS certifications grades' })
    .parentElement as HTMLElement;
  const lists = within(ladder).getAllByRole('list');
  const steps = within(must(lists[0])).getAllByRole('listitem');
  expect(steps.map((row) => row.textContent)).toEqual([
    expect.stringContaining('Professional'),
    expect.stringContaining('Associate'),
  ]);
  expect(within(ladder).getByRole('heading', { level: 4 })).toHaveTextContent(
    'Not part of the steps',
  );
  expect(within(must(lists[1])).getByText('Specialty')).toBeInTheDocument();
});

test('Information Processing levels show English labels and keep their saved values', async () => {
  await openDetail({
    goal: goal({ gradeScale: 'information_processing', targetGrade: '기사' }),
    attempts: [attempt({ outcome: 'passed', grade: '기능사' })],
  });
  const ladder = screen.getByRole('heading', {
    level: 3,
    name: 'National Technical Qualification (Information Processing) grades',
  }).parentElement as HTMLElement;
  const rows = within(ladder).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('Engineer (Gisa)');
  expect(rows[0]).toHaveTextContent('Target');
  expect(rows[1]).toHaveTextContent('Craftsman (Gineungsa)');
  expect(ladder).not.toHaveTextContent('기사');
  // The goal's target grade and a saved result show the label too, not the saved Korean value.
  expect(screen.getByText('Target grade').nextElementSibling).toHaveTextContent('Engineer (Gisa)');
  // Once in the ladder and once as the saved result.
  await waitFor(() => expect(screen.getAllByText('Craftsman (Gineungsa)')).toHaveLength(2));
  expect(document.body).not.toHaveTextContent('기능사');
});

test('license types are a plain list in their own order, headed without "grades"', async () => {
  fakeApi({ goal: goal({ gradeScale: 'driver_license', targetGrade: null }) });
  window.history.pushState({}, '', '/certifications/1');
  render(<App />);
  const ladder = (await screen.findByRole('heading', { level: 3, name: 'Driver license types' }))
    .parentElement as HTMLElement;
  const rows = within(ladder).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('Class 2 Regular');
  expect(rows[1]).toHaveTextContent('Class 1 Regular');
});

test('a score fills its grade, and the saved record reaches the target', async () => {
  const api = await openDetail();
  await addRecord();
  change('Score', '800');
  expect(screen.getByLabelText('Grade')).toHaveValue('B2');
  expect(screen.getByText('The standard grade for a score of 800 is B2.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Goal reached')).toBeInTheDocument();
  expect(sentAttempt(api)).toMatchObject({ score: 800, grade: 'B2' });
  expect(await screen.findByText('Latest result')).toBeInTheDocument();
});

test('a score below the target does not reach it', async () => {
  await openDetail();
  await addRecord();
  change('Score', '600');
  expect(screen.getByLabelText('Grade')).toHaveValue('B1');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('600 · B1')).toBeInTheDocument();
  expect(screen.queryByText('Goal reached')).not.toBeInTheDocument();
});

test('a score shared by several levels asks the user to choose', async () => {
  const api = await openDetail({
    goal: goal({ gradeScale: 'toeic_speaking', targetGrade: 'IM2' }),
  });
  await addRecord();
  change('Score', '120');
  expect(screen.getByLabelText('Grade')).toHaveValue('');
  expect(screen.getByText(/is one of IM1, IM2, IM3/)).toBeInTheDocument();
  change('Grade', 'IM3');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Goal reached')).toBeInTheDocument();
  expect(sentAttempt(api)).toMatchObject({ grade: 'IM3' });
});

test('a chosen grade stays when the score changes afterwards', async () => {
  await openDetail();
  await addRecord();
  change('Score', '800');
  change('Grade', 'B1');
  change('Score', '900');
  expect(screen.getByLabelText('Grade')).toHaveValue('B1');
});

test('a saved grade from an older format stays selectable', async () => {
  await openDetail({ attempts: [attempt({ score: 170, grade: 'Level 7' })] });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit attempt on Mar 15, 2026' }));
  expect(screen.getByLabelText('Grade')).toHaveValue('Level 7');
});

test('a failed attempt names a level but does not reach it', async () => {
  await openDetail({
    attempts: [attempt({ outcome: 'failed', score: 800, grade: 'B2' })],
  });
  expect(await screen.findByText('800 · B2')).toBeInTheDocument();
  expect(screen.queryByText('Goal reached')).not.toBeInTheDocument();
});

test('a goal with both targets needs both', async () => {
  await openDetail({
    goal: goal({ targetScore: 900 }),
    attempts: [attempt({ score: 800, grade: 'B2' })],
  });
  expect(await screen.findByText('800 · B2')).toBeInTheDocument();
  expect(screen.queryByText('Goal reached')).not.toBeInTheDocument();
});

test('a waiting attempt fills its grade once the result and score are in', async () => {
  await openDetail({ attempts: [attempt({ outcome: 'waiting', grade: null })] });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit attempt on Mar 15, 2026' }));
  change('Outcome', 'scored');
  change('Score', '800');
  expect(screen.getByLabelText('Grade')).toHaveValue('B2');
  change('Score', '');
  expect(screen.getByLabelText('Grade')).toHaveValue('');
});

test('a saved grade stays when the score changes, and an empty one follows the score', async () => {
  await openDetail({
    attempts: [
      attempt({ id: 5, score: 800, grade: 'B1' }),
      attempt({ id: 6, examDate: '2026-01-10', score: 800, grade: '' }),
    ],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit attempt on Mar 15, 2026' }));
  change('Score', '900');
  expect(screen.getByLabelText('Grade')).toHaveValue('B1');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  // The changed score was not saved, so Cancel asks first (#412).
  fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  fireEvent.click(screen.getByRole('button', { name: 'Edit attempt on Jan 10, 2026' }));
  expect(screen.getByLabelText('Grade')).toHaveValue('B2');
});

test('a grade typed before the list arrives stays afterwards', async () => {
  let release = () => {};
  const scalesHold = new Promise<void>((resolve) => {
    release = resolve;
  });
  fakeApi({ scalesHold });
  window.history.pushState({}, '', '/certifications/1');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add attempt' }));
  change('Outcome', 'scored');
  change('Grade', 'B1');
  release();
  await waitFor(() => expect(screen.getByLabelText('Grade').tagName).toBe('SELECT'));
  expect(screen.getByLabelText('Grade')).toHaveValue('B1');
});

test('marking the goal passed sends only the status, so its scale and target stay', async () => {
  const api = await openDetail();
  await addRecord();
  change('Outcome', 'passed');
  change('Grade', 'B2');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const dialog = await screen.findByRole('dialog', { name: 'Change the goal status to Passed?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Change' }));
  await waitFor(() =>
    expect(api.sent.find((item) => item.path === '/api/certifications/1/status')?.body).toEqual({
      status: 'passed',
    }),
  );
  // Only the status is sent, so the stored scale and target are never rewritten.
  expect(
    api.sent.some((item) => item.path === '/api/certifications/1' && item.method === 'PUT'),
  ).toBe(false);
});

test('the detail page says so when the list cannot load', async () => {
  fakeApi({ scalesFail: true });
  window.history.pushState({}, '', '/certifications/1');
  render(<App />);
  expect(await screen.findByText(/grade table cannot be shown/)).toBeInTheDocument();
  expect(screen.getByText('Target grade')).toBeInTheDocument();
});

test('a goal without a scale keeps the free text field and no ladder', async () => {
  fakeApi({ goal: goal({ gradeScale: 'none', targetGrade: null }) });
  window.history.pushState({}, '', '/certifications/1');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add attempt' }));
  change('Outcome', 'scored');
  expect(screen.getByLabelText('Grade').tagName).toBe('INPUT');
  expect(screen.queryByText(/ grades$/, { selector: 'h3' })).not.toBeInTheDocument();
});

test('the goal form picks a scale and target, and a new scale clears the target', async () => {
  const api = fakeApi({ goal: goal({ gradeScale: 'none', targetGrade: null }) });
  window.history.pushState({}, '', '/certifications/new');
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Certification name'), {
    target: { value: '토익' },
  });
  await waitFor(() => expect(screen.getByLabelText('Grade scale')).toBeEnabled());
  expect(screen.queryByLabelText('Target grade')).not.toBeInTheDocument();

  change('Grade scale', 'toeic');
  change('Target grade', 'B2');
  change('Grade scale', 'toeic_speaking');
  expect(screen.getByLabelText('Target grade')).toHaveValue('');
  change('Target grade', 'IH');

  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() =>
    expect(
      api.sent.find((item) => item.method === 'POST' && item.path === '/api/certifications')?.body,
    ).toMatchObject({ gradeScale: 'toeic_speaking', targetGrade: 'IH' }),
  );
});

test('the goal form keeps the saved scale when the list cannot load', async () => {
  const api = fakeApi({ scalesFail: true });
  window.history.pushState({}, '', '/certifications/1/edit');
  render(<App />);
  expect(await screen.findByText(/already chosen is saved as it is/)).toBeInTheDocument();
  expect(screen.getByLabelText('Grade scale')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(
      api.sent.find((item) => item.method === 'PUT' && item.path === '/api/certifications/1')?.body,
    ).toMatchObject({ gradeScale: 'toeic', targetGrade: 'B2' }),
  );
});

test('the goal list shows the target grade', async () => {
  fakeApi();
  window.history.pushState({}, '', '/certifications');
  render(<App />);
  expect(await screen.findByText('Target grade B2')).toBeInTheDocument();
});
