import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, expect, test } from 'vitest';

import { App } from './app';
import {
  categoryLabels,
  type Certification,
  statusLabels,
  validityLabels,
} from './certification-data';
import { addMonths, seoulToday } from './components/ui/date-fields';
import type { ExamAttempt, LatestAttempt } from './exam-attempt-data';
import { preloadPages } from './pages';
import { fakeRoutes, reply } from './test/fake-routes';
import { must } from './test/must';

// The pages are lazy chunks (#279); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

const today = '2026-10-30';

function days(date: string | null) {
  if (date === null) return null;
  return (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
}

const goal = (
  fields: Partial<Certification> & Pick<Certification, 'id' | 'name' | 'category'>,
) => ({
  issuer: '',
  status: 'planned' as const,
  goalText: '',
  targetScore: null,
  targetExamDate: null,
  validityKind: 'unknown' as const,
  validityMonths: null,
  memo: '',
  gradeScale: 'none',
  targetGrade: null,
  ...fields,
  daysUntilExam: days(fields.targetExamDate ?? null),
});

// An in-memory stand-in for the API. The list is served in the order the test gives it, which is the server's order
// (category, then nearest exam, then id), so the screen is what is tested, not a copy of the server's sort.
function fakeApi(
  initial: Certification[] = [],
  options: {
    deleteFails?: boolean;
    latest?: LatestAttempt[];
    saveFails?: boolean;
    /** Dashboard requests that fail for now (#405). The test empties it to let them work again. */
    failing?: ('week' | 'latest')[];
    attempts?: ExamAttempt[];
    progress?: {
      certificationId: number;
      certificationName: string;
      total: number;
      done: number;
    }[];
  } = {},
) {
  let store = [...initial];
  let nextId = Math.max(0, ...store.map((item) => item.id)) + 1;
  const save = (id: number, body: Record<string, unknown>) =>
    goal({
      ...(body as Partial<Certification>),
      id,
      name: String(body['name']).trim(),
      category: body['category'] as Certification['category'],
    });
  const one = (path: string) => {
    const id = Number(/^\/api\/certifications\/(\d+)$/.exec(path)?.[1]);
    return { id, found: store.find((item) => item.id === id) };
  };
  const notFound = () => reply(404, { error: 'Certification goal not found' });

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
    // The attempt and plan screens have their own tests.
    [
      'GET',
      '/api/exam-attempts/latest',
      () =>
        options.failing?.includes('latest')
          ? reply(500, { error: 'A server error occurred' })
          : reply(200, { today, attempts: options.latest ?? [] }),
    ],
    [
      'GET',
      /\/api\/certifications\/\d+\/attempts/,
      () => reply(200, { today, attempts: options.attempts ?? [] }),
    ],
    // #290 The dashboard summary's "tasks left this week" card asks for the week.
    [
      'GET',
      /\/api\/study-tasks\?from=.*/,
      () =>
        options.failing?.includes('week')
          ? reply(500, { error: 'A server error occurred' })
          : reply(200, { today, from: today, to: today, tasks: [] }),
    ],
    ['GET', '/api/study-tasks/today', () => reply(200, { today, tasks: [] })],
    ['GET', '/api/study-tasks/progress', () => reply(200, { goals: options.progress ?? [] })],
    ['GET', /\/api\/certifications\/\d+\/plan/, () => reply(200, { today, stages: [] })],
    ['GET', '/api/grade-scales', () => reply(200, { scales: [] })],
    ['GET', '/api/user-actions', () => reply(200, { today, actions: [] })],
    ['GET', '/api/certifications', () => reply(200, { today, certifications: store })],
    [
      'POST',
      '/api/certifications',
      ({ body }) => {
        if (body?.['name'] === 'Server refuses')
          return reply(400, { error: 'Certification name is required' });
        const created = save(nextId++, body ?? {});
        store.push(created);
        return reply(201, { certification: created });
      },
    ],
    [
      'GET',
      /\/api\/certifications\/\d+/,
      ({ path }) => {
        const { found } = one(path);
        return found ? reply(200, { today, certification: found }) : notFound();
      },
    ],
    [
      'PUT',
      /\/api\/certifications\/\d+/,
      ({ path, body }) => {
        const { id, found } = one(path);
        if (!found) return notFound();
        if (options.saveFails) return reply(500, { error: 'A server error occurred' });
        const updated = save(id, body ?? {});
        store = store.map((item) => (item.id === id ? updated : item));
        return reply(200, { certification: updated });
      },
    ],
    [
      'DELETE',
      /\/api\/certifications\/\d+/,
      ({ path }) => {
        const { id, found } = one(path);
        if (!found) return notFound();
        if (options.deleteFails) return reply(500, { error: 'A server error occurred' });
        store = store.filter((item) => item.id !== id);
        return reply(204);
      },
    ],
  ]);
}

const toeic = goal({
  id: 1,
  name: '토익',
  category: 'english',
  issuer: 'YBM',
  goalText: '900점 이상',
  targetScore: 900,
  targetExamDate: '2026-12-13',
  validityKind: 'months',
  validityMonths: 24,
});
const awsCp = goal({
  id: 2,
  name: 'AWS Cloud Practitioner',
  category: 'dev',
  targetExamDate: '2026-11-20',
  status: 'studying',
});
const engineer = goal({ id: 3, name: '정보처리기사', category: 'dev' });
const license = goal({
  id: 4,
  name: '운전면허',
  category: 'life',
  targetExamDate: '2026-10-25',
  status: 'passed',
});

const open = (path: string) => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

test('the list groups the goals still to earn by category with counts, nearest exam first and days left', async () => {
  fakeApi([toeic, awsCp, engineer, license]);
  open('/certifications');
  const groups = await screen.findAllByRole('heading', { level: 2 });
  expect(groups.map((heading) => heading.textContent)).toEqual(['English1', 'Development2']);
  const dev = screen.getByRole('heading', { level: 2, name: /Development/ }).closest('section')!;
  const items = within(dev).getAllByRole('listitem');
  expect(items.map((item) => within(item).getByRole('heading', { level: 3 }).textContent)).toEqual([
    'AWS Cloud Practitioner',
    '정보처리기사',
  ]);
  expect(items[0]).toHaveTextContent('Nov 20, 2026 · 21 days left');
  expect(items[0]).toHaveTextContent('Studying');
  expect(items[1]).toHaveTextContent('Exam date not set');
  expect(screen.getByRole('link', { name: '토익' }).closest('li')).toHaveTextContent(
    'YBM · 900점 이상',
  );
});

test('the list and the add form share one goals request and one grade-scales request', async () => {
  const { sent } = fakeApi([toeic]);
  open('/certifications');
  await screen.findByRole('link', { name: '토익' });
  fireEvent.click(screen.getByRole('link', { name: 'Add goal' }));
  await screen.findByRole('heading', { name: 'Add goal', level: 1 });
  const gets = (path: string) =>
    sent.filter((request) => request.method === 'GET' && request.path === path).length;
  expect(gets('/api/certifications')).toBe(1);
  expect(gets('/api/grade-scales')).toBe(1);
});

test('To earn lists every status but passed, and Earned lists passed ones only', async () => {
  const failed = goal({ id: 5, name: 'OPIc', category: 'english', status: 'failed' });
  fakeApi([toeic, awsCp, engineer, license, failed]);
  open('/certifications');
  await screen.findByRole('link', { name: '토익' });
  expect(screen.queryByRole('link', { name: '운전면허' })).toBeNull();
  expect(screen.getByRole('link', { name: 'OPIc' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '정보처리기사' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'Earned' }));
  expect(await screen.findByRole('link', { name: '운전면허' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '토익' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'OPIc' })).toBeNull();
  expect(window.location.search).toBe('?view=earned');
  // The old target exam date says nothing about an earned certificate (#410).
  const row = screen.getByRole('link', { name: '운전면허' }).closest('li')!;
  await waitFor(() => expect(row).toHaveTextContent('No result recorded'));
  expect(row).not.toHaveTextContent('5 days ago');
});

test('an opened ?view=earned address shows Earned, and a goal with no exam date comes after dated ones', async () => {
  fakeApi([toeic, engineer, license]);
  open('/certifications?view=earned');
  expect(await screen.findByRole('link', { name: '운전면허' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Earned' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: 'To earn' }));
  const links = await screen.findAllByRole('link', { name: /토익|정보처리기사/ });
  expect(links.map((link) => link.textContent)).toEqual(['토익', '정보처리기사']);
  expect(window.location.search).toBe('');
});

test('a goal to earn shows its target score and study plan progress', async () => {
  fakeApi([toeic, awsCp], {
    progress: [{ certificationId: 1, certificationName: '토익', total: 4, done: 1 }],
  });
  open('/certifications');
  const toeicRow = (await screen.findByRole('link', { name: '토익' })).closest('li')!;
  await waitFor(() => expect(toeicRow).toHaveTextContent('1 of 4 tasks done'));
  expect(toeicRow).toHaveTextContent('Target score900');
  expect(toeicRow).toHaveTextContent('Dec 13, 2026 · 44 days left');
  const awsRow = screen.getByRole('link', { name: 'AWS Cloud Practitioner' }).closest('li')!;
  expect(awsRow).toHaveTextContent('Target scoreNot set');
  expect(awsRow).toHaveTextContent('No study plan yet');
});

test('an Earned card shows the attempt date, the result and whether it is still valid (#410)', async () => {
  const earned = (id: number, name: string) =>
    goal({
      id,
      name,
      category: 'dev',
      status: 'passed',
      validityKind: 'months',
      validityMonths: 24,
    });
  const latest = (certificationId: number, fields: Partial<LatestAttempt>): LatestAttempt => ({
    id: certificationId + 100,
    certificationId,
    name: '',
    validityKind: 'months',
    examDate: '2025-05-10',
    outcome: 'passed',
    score: null,
    grade: null,
    expiresOn: null,
    daysUntilExpiry: null,
    memo: '',
    ...fields,
  });
  const { sent } = fakeApi(
    [earned(1, 'Valid'), earned(2, 'Expiring'), earned(3, 'Lapsed'), license],
    {
      latest: [
        latest(1, { score: 905, expiresOn: '2027-05-10', daysUntilExpiry: 192 }),
        latest(2, { expiresOn: '2026-11-19', daysUntilExpiry: 20 }),
        latest(3, { outcome: 'scored', score: 700, expiresOn: '2026-10-20', daysUntilExpiry: -10 }),
      ],
    },
  );
  open('/certifications?view=earned');
  const card = async (name: string) => (await screen.findByRole('link', { name })).closest('li')!;
  await waitFor(async () =>
    expect(await card('Valid')).toHaveTextContent('May 10, 2025 · 905ValidMay 10, 2027'),
  );
  expect(await card('Expiring')).toHaveTextContent(
    'May 10, 2025 · PassedExpiring soonNov 19, 2026 · 20 days left',
  );
  expect(await card('Lapsed')).toHaveTextContent('May 10, 2025 · 700ExpiredOct 20, 2026');
  expect(await card('운전면허')).toHaveTextContent('No result recorded');
  expect(sent.filter((call) => call.path === '/api/exam-attempts/latest')).toHaveLength(1);
});

test('each view has its own empty state', async () => {
  fakeApi([license]);
  open('/certifications');
  expect(await screen.findByRole('heading', { name: 'Nothing left to earn' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Earned' }));
  expect(await screen.findByRole('link', { name: '운전면허' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Nothing left to earn' })).toBeNull();
});

test('the Earned view says so when no goal has passed', async () => {
  fakeApi([toeic]);
  open('/certifications?view=earned');
  expect(
    await screen.findByRole('heading', { name: 'No earned certifications yet' }),
  ).toBeInTheDocument();
});

test('with no goals the list offers to add the first one', async () => {
  fakeApi();
  open('/certifications');
  expect(
    await screen.findByRole('heading', { name: 'No certification goals yet' }),
  ).toBeInTheDocument();
  fireEvent.click(must(screen.getAllByRole('link', { name: 'Add goal' })[0]));
  expect(window.location.pathname).toBe('/certifications/new');
});

test('a new goal is saved with typed values, opens its detail and appears in the list', async () => {
  const { sent } = fakeApi([toeic]);
  open('/certifications/new');
  fireEvent.change(await screen.findByLabelText('Certification name'), {
    target: { value: 'AWS Solutions Architect – Associate' },
  });
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Category' })).getByRole('radio', {
      name: categoryLabels.dev,
    }),
  );
  fireEvent.change(screen.getByLabelText('Issuer'), { target: { value: 'AWS' } });
  fireEvent.change(screen.getByLabelText('Target score'), { target: { value: '720' } });
  fireEvent.change(screen.getByLabelText('Target exam date'), { target: { value: '2027-03-01' } });
  expect(screen.queryByLabelText('Validity months')).toBeNull();
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Validity' })).getByRole('radio', {
      name: validityLabels.months,
    }),
  );
  fireEvent.change(screen.getByLabelText('Validity months'), { target: { value: '36' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  expect(
    await screen.findByRole('heading', { level: 1, name: 'AWS Solutions Architect – Associate' }),
  ).toBeInTheDocument();
  expect(window.location.pathname).toBe('/certifications/2');
  expect(sent.find((call) => call.method === 'POST')?.body).toEqual({
    name: 'AWS Solutions Architect – Associate',
    category: 'dev',
    issuer: 'AWS',
    status: 'planned',
    goalText: '',
    targetScore: 720,
    targetExamDate: '2027-03-01',
    validityKind: 'months',
    validityMonths: 36,
    memo: '',
    gradeScale: 'none',
    targetGrade: null,
  });
  expect(screen.getByText('36 months')).toBeInTheDocument();
  expect(screen.getByText('122 days left')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('link', { name: 'Certification list' }));
  expect(
    await screen.findByRole('link', { name: 'AWS Solutions Architect – Associate' }),
  ).toBeInTheDocument();
});

test('empty optional fields are sent as not decided, and a server error keeps the form open', async () => {
  const { sent } = fakeApi();
  open('/certifications/new');
  fireEvent.change(await screen.findByLabelText('Certification name'), {
    target: { value: 'Server refuses' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Certification name is required');
  expect(window.location.pathname).toBe('/certifications/new');
  expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  expect(sent.find((call) => call.method === 'POST')?.body).toMatchObject({
    targetScore: null,
    targetExamDate: null,
    validityKind: 'unknown',
    validityMonths: null,
  });
});

test('an empty grade list says so instead of loading forever', async () => {
  fakeApi([]);
  open('/certifications/new');
  expect(await screen.findByText('No grade scales are available.')).toBeInTheDocument();
  expect(screen.queryByText('Loading the grade list.')).toBeNull();
  expect(screen.getByLabelText('Grade scale')).toBeDisabled();
});

test('editing replaces the goal and the detail shows the new values', async () => {
  const { sent } = fakeApi([toeic]);
  open('/certifications/1');
  fireEvent.click(await screen.findByRole('link', { name: 'Edit' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Edit goal' })).toBeInTheDocument();
  expect(screen.getByLabelText('Certification name')).toHaveValue('토익');
  expect(screen.getByLabelText('Validity months')).toHaveValue('24');
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Status' })).getByRole('radio', {
      name: statusLabels.registered,
    }),
  );
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Validity' })).getByRole('radio', {
      name: validityLabels.none,
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByRole('heading', { level: 1, name: '토익' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/certifications/1');
  expect(sent.find((call) => call.method === 'PUT')).toMatchObject({
    path: '/api/certifications/1',
    body: { status: 'registered', validityKind: 'none', validityMonths: null, targetScore: 900 },
  });
  const details = screen.getByText('No expiry').closest('dl')!;
  expect(details).toHaveTextContent('Registered');
});

const passedAttempt: ExamAttempt = {
  id: 11,
  certificationId: 1,
  examDate: '2025-05-10',
  outcome: 'passed',
  score: null,
  grade: null,
  expiresOn: '2027-06-30',
  daysUntilExpiry: 243,
  memo: '',
};
const pickNoExpiry = () =>
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Validity' })).getByRole('radio', {
      name: validityLabels.none,
    }),
  );

test('a new validity shows the expiry dates it replaces before it is saved (#407)', async () => {
  const { sent } = fakeApi([toeic], { attempts: [passedAttempt] });
  open('/certifications/1/edit');
  await screen.findByLabelText('Certification name');
  pickNoExpiry();
  const saveButton = screen.getByRole('button', { name: 'Save' });
  saveButton.focus();
  fireEvent.click(saveButton);
  const dialog = await screen.findByRole('dialog', { name: 'Change the expiry dates?' });
  expect(dialog).toHaveTextContent('Exam on May 10, 2025: Jun 30, 2027 → no date');
  expect(sent.some((call) => call.method === 'PUT')).toBe(false);

  // Cancelling sends nothing and leaves the form as typed, ready to save again.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(sent.some((call) => call.method === 'PUT')).toBe(false);
  expect(screen.getByRole('radio', { name: validityLabels.none })).toBeChecked();
  await waitFor(() => expect(saveButton).toHaveFocus());

  fireEvent.click(saveButton);
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', {
      name: 'Save and change dates',
    }),
  );
  expect(
    await screen.findByText('Saved. Changed the expiry date of 1 attempt'),
  ).toBeInTheDocument();
  expect(sent.filter((call) => call.method === 'PUT')).toHaveLength(1);
  expect(window.location.pathname).toBe('/certifications/1');
});

test('the dashboard asks for the latest attempts again after a goal is edited (#404)', async () => {
  const { sent } = fakeApi([toeic]);
  const asked = () => sent.filter((call) => call.path === '/api/exam-attempts/latest').length;
  // Moves inside the app, as the browser's back button does, so what was loaded stays cached.
  const go = (path: string) =>
    act(() => {
      window.history.pushState(null, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
  open('/dashboard');
  await waitFor(() => expect(asked()).toBe(1));
  go('/certifications/1/edit');
  await screen.findByLabelText('Certification name');
  pickNoExpiry();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { level: 1, name: '토익' });
  go('/dashboard');
  await waitFor(() => expect(asked()).toBe(2));
});

test('a goal saved without a new validity is not asked about (#407)', async () => {
  const { sent } = fakeApi([toeic], { attempts: [passedAttempt] });
  open('/certifications/1/edit');
  fireEvent.change(await screen.findByLabelText('Certification name'), {
    target: { value: '토익 스피킹' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent.some((call) => call.method === 'PUT')).toBe(true));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a validity change that cannot be saved keeps the question open and says why (#407)', async () => {
  fakeApi([toeic], { attempts: [passedAttempt], saveFails: true });
  open('/certifications/1/edit');
  await screen.findByLabelText('Certification name');
  pickNoExpiry();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const dialog = await screen.findByRole('dialog', { name: 'Change the expiry dates?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save and change dates' }));
  expect(await screen.findByText('A server error occurred')).toBeInTheDocument();
  expect(dialog).toBeInTheDocument();
});

test('deleting asks first, says what goes with it, and the goal leaves the list', async () => {
  const { sent } = fakeApi([toeic, awsCp]);
  open('/certifications/1');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  const dialog = screen.getByRole('dialog', { name: 'Delete this goal?' });
  expect(dialog).toHaveTextContent('Its exam attempts and study plan are deleted too');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(sent.some((call) => call.method === 'DELETE')).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(window.location.pathname).toBe('/certifications'));
  expect(await screen.findByRole('link', { name: 'AWS Cloud Practitioner' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '토익' })).toBeNull();
  expect(sent.find((call) => call.method === 'DELETE')?.path).toBe('/api/certifications/1');
});

test('a failed delete keeps the dialog open and says why above it', async () => {
  fakeApi([toeic], { deleteFails: true });
  open('/certifications/1');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('A server error occurred')).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Delete this goal?' })).toBeInTheDocument();
  await waitFor(() =>
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
    ).toBeEnabled(),
  );
  expect(window.location.pathname).toBe('/certifications/1');
});

test('a goal that no longer exists says so instead of an empty page', async () => {
  fakeApi();
  open('/certifications/9');
  expect(await screen.findByRole('heading', { name: 'Goal not found' })).toBeInTheDocument();
  expect(
    screen.getByText('Certification goal not found. It may have been deleted already.'),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Back to the certification list' })).toHaveAttribute(
    'href',
    '/certifications',
  );
});

test('the dashboard card lists the nearest exams still ahead and links to each goal', async () => {
  fakeApi([toeic, awsCp, engineer, license]);
  open('/dashboard');
  const card = (await screen.findByRole('heading', { level: 2, name: 'Upcoming exams' })).closest(
    '[data-slot="card"]',
  )!;
  const rows = await within(card as HTMLElement).findAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual([
    'AWS Cloud PractitionerNov 20, 202621 days left',
    '토익Dec 13, 202644 days left',
  ]);
  fireEvent.click(within(card as HTMLElement).getByRole('link', { name: '토익' }));
  expect(window.location.pathname).toBe('/certifications/1');
});

test('the summary leads with number cards that link to their detail (#290)', async () => {
  fakeApi([toeic, awsCp, engineer, license]);
  open('/dashboard');
  const numbers = await screen.findByRole('group', { name: 'Summary numbers' });
  const days = await within(numbers).findByRole('link', { name: /Days to the next exam/ });
  expect(days).toHaveTextContent('21');
  expect(days).toHaveTextContent('AWS Cloud Practitioner');
  expect(days).toHaveAttribute('href', '/certifications/2');
  expect(within(numbers).getByRole('link', { name: /Study tasks left this week/ })).toHaveAttribute(
    'href',
    '/dashboard?view=week',
  );
  expect(
    within(numbers).getByRole('link', { name: /Certificates expiring soon/ }),
  ).toBeInTheDocument();
});

test('a number card whose request failed says so, and the week card loads again (#405)', async () => {
  const failing: ('week' | 'latest')[] = ['week', 'latest'];
  fakeApi([toeic], { failing });
  open('/dashboard');
  const numbers = await screen.findByRole('group', { name: 'Summary numbers' });
  const week = within(numbers).getByRole('link', { name: /Study tasks left this week/ });
  await waitFor(() => expect(week).toHaveTextContent('Could not load'));
  await waitFor(() =>
    expect(
      within(numbers).getByRole('link', { name: /Certificates expiring soon/ }),
    ).toHaveTextContent('Could not load'),
  );
  expect(within(numbers).queryByText('Loading')).not.toBeInTheDocument();

  failing.length = 0;
  fireEvent.click(within(numbers).getByRole('button', { name: /^Try again/ }));
  await waitFor(() => expect(week).toHaveTextContent('0 of 0 tasks done'));
  expect(within(numbers).queryByRole('button')).not.toBeInTheDocument();
  expect(week).toHaveFocus();
});

test('the issuer field offers the issuers already used and still takes a new one', async () => {
  fakeApi([toeic]);
  open('/certifications/new');
  const field = await screen.findByLabelText('Issuer');
  fireEvent.focus(field);
  // The used issuers load after the form, and the arrow key opens the list only once they are there.
  const option = await waitFor(() => {
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    return screen.getByRole('option', { name: 'YBM' });
  });
  fireEvent.click(option);
  expect(field).toHaveValue('YBM');
  fireEvent.change(field, { target: { value: 'Pearson' } });
  expect(field).toHaveValue('Pearson');
});

test('the goal list is searched, filtered and sorted, and it stays in the address (#288)', async () => {
  fakeApi([toeic, awsCp, engineer]);
  open('/certifications');
  await screen.findByRole('link', { name: '토익' });
  fireEvent.change(screen.getByLabelText('Search goals'), { target: { value: '토익' } });
  expect(window.location.search).toBe('?q=%ED%86%A0%EC%9D%B5');
  expect(screen.queryByRole('link', { name: '정보처리기사' })).toBeNull();
  // Nothing matches: the no-filter-results state offers Reset filters.
  fireEvent.change(screen.getByLabelText('Search goals'), { target: { value: 'zzzz' } });
  expect(await screen.findByText('No goals match these filters')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(window.location.search).toBe('');
  expect(await screen.findByRole('link', { name: '토익' })).toBeInTheDocument();
  // A category chip filters and is kept in the address.
  const chips = must(screen.getAllByRole('group', { name: 'Category' })[0]);
  fireEvent.click(within(chips).getByRole('button', { name: 'Development' }));
  expect(window.location.search).toContain('category=dev');
});

test('an address with a search opens the list already filtered, and Earned goals show the badge (#288)', async () => {
  const failed = goal({ id: 5, name: 'OPIc', category: 'english', status: 'failed' });
  fakeApi([toeic, failed, license]);
  open('/certifications?q=opic');
  await screen.findByRole('link', { name: 'OPIc' });
  expect(screen.queryByRole('link', { name: '토익' })).toBeNull();
  expect(screen.getByLabelText('Search goals')).toHaveValue('opic');
  fireEvent.click(screen.getByRole('radio', { name: 'Earned' }));
  const row = (await screen.findByRole('link', { name: '운전면허' })).closest('li')!;
  expect(within(row).getByRole('heading', { name: 'Passed' })).toBeInTheDocument();
});

test('a form with problems lists them above, marks the fields and sends nothing (#287)', async () => {
  const { sent } = fakeApi();
  open('/certifications/new');
  fireEvent.change(await screen.findByLabelText('Certification name'), {
    target: { value: '   ' },
  });
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Validity' })).getByRole('radio', {
      name: validityLabels.months,
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  const summary = await screen.findByRole('region', { name: 'Fix these before saving' });
  expect(summary).toHaveFocus();
  expect(summary).toHaveTextContent('Certification name: Enter the certification name');
  expect(summary).toHaveTextContent('Validity months: Enter the validity in whole months');
  expect(screen.getByLabelText('Certification name')).toHaveAttribute('aria-invalid', 'true');
  expect(sent.some((call) => call.method === 'POST')).toBe(false);
  // Typing clears that field's message.
  fireEvent.change(screen.getByLabelText('Certification name'), { target: { value: 'AWS' } });
  expect(screen.getByLabelText('Certification name')).not.toHaveAttribute('aria-invalid');
});

const summaryName = { name: 'Fix these before saving' };
const chooseValidity = (label: string) =>
  within(screen.getByRole('radiogroup', { name: 'Validity' })).getByRole('radio', { name: label });

test('typing on a clean form keeps the focus and shows no summary (#396)', async () => {
  fakeApi();
  const user = userEvent.setup();
  open('/certifications/new');
  const name = await screen.findByLabelText('Certification name');
  await user.click(name);
  // The keyboard types into whatever has focus, so a stolen focus loses the rest of the text.
  await user.keyboard('AWS SAA');
  expect(name).toHaveValue('AWS SAA');
  expect(name).toHaveFocus();
  expect(screen.queryByRole('region', summaryName)).toBeNull();

  await user.click(chooseValidity(validityLabels.months));
  const months = screen.getByLabelText('Validity months');
  await user.click(months);
  await user.keyboard('24');
  expect(months).toHaveValue('24');
  expect(months).toHaveFocus();
  expect(screen.queryByRole('region', summaryName)).toBeNull();
});

test('a corrected field leaves the summary, and the last one closes it (#396)', async () => {
  fakeApi();
  const user = userEvent.setup();
  open('/certifications/new');
  const name = await screen.findByLabelText('Certification name');
  await user.click(chooseValidity(validityLabels.months));
  await user.click(screen.getByRole('button', { name: 'Add' }));
  const links = () =>
    within(screen.getByRole('region', summaryName))
      .getAllByRole('link')
      .map((link) => link.textContent);
  expect(links()).toHaveLength(2);

  await user.click(name);
  await user.keyboard('AWS');
  expect(name).toHaveValue('AWS');
  expect(name).toHaveFocus();
  expect(links()).toEqual(['Validity months: Enter the validity in whole months, 1 or more']);

  // Without the months field there is nothing left to fix.
  await user.click(chooseValidity(validityLabels.none));
  expect(screen.queryByRole('region', summaryName)).toBeNull();
});

test('the quick chips fill the exam date and the months field steps (#287)', async () => {
  fakeApi();
  open('/certifications/new');
  fireEvent.click(await screen.findByRole('button', { name: 'In 3 months' }));
  expect(screen.getByLabelText('Target exam date')).toHaveValue(addMonths(seoulToday(), 3));
  expect(screen.getByRole('button', { name: 'In 3 months' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Increase target score' }));
  expect(screen.getByLabelText('Target score')).toHaveValue('1');
});

test('leaving a changed goal form asks first, by a link, Back or a reload (#412)', async () => {
  fakeApi([toeic]);
  open('/certifications');
  fireEvent.click(must((await screen.findAllByRole('link', { name: 'Add goal' }))[0]));
  const name = await screen.findByLabelText('Certification name');
  const reload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(reload()).toBe(false);
  fireEvent.change(name, { target: { value: 'CKA' } });
  expect(reload()).toBe(true);

  const keepEditing = async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
    await waitFor(() => expect(window.location.pathname).toBe('/certifications/new'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(name).toHaveValue('CKA');
  };
  fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
  await keepEditing();
  fireEvent.click(must(screen.getAllByRole('link', { name: 'Dashboard' })[0]));
  await keepEditing();
  act(() => window.history.back());
  await keepEditing();

  act(() => window.history.back());
  fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(name).not.toBeInTheDocument());
  expect(window.location.pathname).toBe('/certifications');
  expect(reload()).toBe(false);
});

test('a goal form changed back to what it was closes without a question (#412)', async () => {
  fakeApi([toeic]);
  open('/certifications/1/edit');
  const name = await screen.findByLabelText('Certification name');
  fireEvent.change(name, { target: { value: 'X' } });
  fireEvent.change(name, { target: { value: toeic.name } });
  fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
  expect(window.location.pathname).toBe('/certifications/1');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
