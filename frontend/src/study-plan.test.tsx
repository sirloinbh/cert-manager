import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, test } from 'vitest';

import { App } from './app';
import type { Certification } from './certification-data';
import { toast } from './components/ui/sonner';
import { preloadPages } from './pages';
import type { StudyStage, StudyTask, TodayTask } from './study-plan-data';
import { fakeRoutes, reply } from './test/fake-routes';
import { must } from './test/must';

// The pages are lazy chunks (#279); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Toasts are kept outside the page, so an Undo left by one test must not show in the next.
afterEach(() => {
  toast.dismiss();
});

const today = '2026-10-30';

const toeic: Certification = {
  id: 1,
  name: '토익',
  category: 'english',
  issuer: 'YBM',
  status: 'studying',
  goalText: '',
  targetScore: null,
  targetExamDate: '2026-12-13',
  daysUntilExam: 44,
  validityKind: 'unknown',
  validityMonths: null,
  memo: '',
  gradeScale: 'none',
  targetGrade: null,
};

const task = (fields: Partial<StudyTask> & Pick<StudyTask, 'id' | 'title'>): StudyTask => ({
  stageId: 1,
  position: 1,
  dueDate: null,
  daysUntilDue: null,
  completedAt: null,
  ...fields,
});

const stage = (fields: Partial<StudyStage> & Pick<StudyStage, 'id' | 'title'>): StudyStage => ({
  certificationId: 1,
  position: 1,
  startDate: null,
  endDate: null,
  tasks: [],
  ...fields,
});

// A stand-in for the API that keeps a plan in memory, in the shape the server answers.
function fakeApi(
  options: {
    goal?: Certification;
    stages?: StudyStage[];
    todayTasks?: TodayTask[];
    completionFails?: boolean;
    /** Answers completion requests only once this settles. */
    completionHold?: Promise<unknown>;
    createHold?: Promise<unknown>;
    createFails?: string;
    reloadFails?: boolean;
  } = {},
) {
  const goal = options.goal ?? toeic;
  let stages = options.stages ?? [];
  let nextId = 100;
  // Tasks completed here leave the Today list, as on the server.
  const completed = new Set<number>();
  let planned = 0;
  const updateTasks = (change: (item: StudyTask) => StudyTask | null) => {
    stages = stages.map((row) => ({
      ...row,
      tasks: row.tasks.flatMap((item) => change(item) ?? []),
    }));
  };
  const idIn = (path: string, pattern: RegExp) => Number(pattern.exec(path)?.[1]);
  const stagePath = /^\/api\/study-stages\/(\d+)$/;
  const stageTasksPath = /^\/api\/study-stages\/(\d+)\/tasks$/;
  const taskPath = /^\/api\/study-tasks\/(\d+)$/;
  const completionPath = /^\/api\/study-tasks\/(\d+)\/completion$/;
  const orderPath = /^\/api\/study-stages\/(\d+)\/tasks\/order$/;

  return fakeRoutes([
    [
      'PUT',
      orderPath,
      ({ path, body }) => {
        const stageId = idIn(path, orderPath);
        const ids = (body?.['taskIds'] as number[]) ?? [];
        stages = stages.map((row) =>
          row.id === stageId
            ? {
                ...row,
                tasks: ids.flatMap((id) => row.tasks.find((item) => item.id === id) ?? []),
              }
            : row,
        );
        return reply(204);
      },
    ],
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
    ['GET', '/api/grade-scales', () => reply(200, { scales: [] })],
    ['GET', '/api/user-actions', () => reply(200, { today, actions: [] })],
    ['GET', '/api/exam-attempts/latest', () => reply(200, { today, attempts: [] })],
    [
      'GET',
      '/api/study-tasks/today',
      () =>
        reply(200, {
          today,
          tasks: (options.todayTasks ?? []).filter((item) => !completed.has(item.id)),
        }),
    ],
    ['GET', '/api/study-tasks/progress', () => reply(200, { goals: [] })],
    ['GET', '/api/certifications', () => reply(200, { today, certifications: [goal] })],
    ['GET', '/api/certifications/1', () => reply(200, { today, certification: goal })],
    ['GET', '/api/certifications/1/attempts', () => reply(200, { today, attempts: [] })],
    [
      'GET',
      '/api/certifications/1/plan',
      () => {
        planned += 1;
        if (options.reloadFails && planned > 1) return reply(500, { error: 'Could not reload' });
        return reply(200, { today, stages });
      },
    ],
    [
      'POST',
      '/api/certifications/1/stages',
      async ({ body }) => {
        await options.createHold;
        if (options.createFails) return reply(400, { error: options.createFails });
        const created = stage({
          ...(body as Partial<StudyStage>),
          id: nextId++,
          title: String(body?.['title']),
          position: stages.length + 1,
        });
        stages = [...stages, created];
        return reply(201, { stage: created });
      },
    ],
    [
      'POST',
      stageTasksPath,
      ({ path, body }) => {
        const stageId = idIn(path, stageTasksPath);
        const created = task({
          ...(body as Partial<StudyTask>),
          id: nextId++,
          stageId,
          title: String(body?.['title']),
        });
        stages = stages.map((row) =>
          row.id === stageId ? { ...row, tasks: [...row.tasks, created] } : row,
        );
        return reply(201, { task: created });
      },
    ],
    [
      'PUT',
      stagePath,
      ({ path, body }) => {
        const stageId = idIn(path, stagePath);
        stages = stages.map((row) =>
          row.id === stageId ? { ...row, ...(body as Partial<StudyStage>) } : row,
        );
        // The server answers a stage without its tasks.
        const { tasks: _tasks, ...saved } = stages.find((row) => row.id === stageId) as StudyStage;
        return reply(200, { stage: saved });
      },
    ],
    [
      'DELETE',
      stagePath,
      ({ path }) => {
        const stageId = idIn(path, stagePath);
        stages = stages.filter((row) => row.id !== stageId);
        return reply(204);
      },
    ],
    [
      'PATCH',
      completionPath,
      async ({ path, body }) => {
        const taskId = idIn(path, completionPath);
        await options.completionHold;
        if (options.completionFails) return reply(500, { error: 'Could not save the completion' });
        if (body?.['completed']) completed.add(taskId);
        else completed.delete(taskId);
        let saved: StudyTask | undefined;
        updateTasks((item) => {
          if (item.id !== taskId) return item;
          saved = { ...item, completedAt: body?.['completed'] ? '2026-10-30T01:00:00.000Z' : null };
          return saved;
        });
        return reply(200, { task: saved });
      },
    ],
    [
      'DELETE',
      taskPath,
      ({ path }) => {
        const taskId = idIn(path, taskPath);
        updateTasks((item) => (item.id === taskId ? null : item));
        return reply(204);
      },
    ],
    [
      'PUT',
      taskPath,
      ({ path, body }) => {
        const taskId = idIn(path, taskPath);
        let saved: StudyTask | undefined;
        updateTasks((item) => {
          if (item.id !== taskId) return item;
          saved = { ...item, ...(body as Partial<StudyTask>) };
          return saved;
        });
        return reply(200, { task: saved });
      },
    ],
  ]);
}

const openDetail = async (options?: Parameters<typeof fakeApi>[0]) => {
  const api = fakeApi(options);
  window.history.pushState({}, '', '/certifications/1');
  render(<App />);
  await screen.findByRole('heading', { level: 2, name: 'Study plan' });
  return api;
};

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const saveButton = () => screen.getByRole('button', { name: 'Save' });

const week = () =>
  stage({
    id: 1,
    title: '1주차',
    tasks: [
      task({ id: 11, title: '단어 외우기', completedAt: '2026-10-29T01:00:00.000Z' }),
      task({ id: 12, title: '기출 풀기', position: 2 }),
    ],
  });

test('a first stage and task can be added, and the task then counts in the progress', async () => {
  const api = await openDetail();
  expect(await screen.findByText('No study plan yet')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add stage' }));
  change('Stage name', '1주차');
  change('Start date', '2026-11-01');
  change('End date', '2026-11-07');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('heading', { level: 3, name: '1주차' })).toBeInTheDocument();
  expect(screen.getByText('Nov 1, 2026 – Nov 7, 2026')).toBeInTheDocument();
  expect(api.sent.find((item) => item.path.endsWith('/stages'))?.body).toEqual({
    title: '1주차',
    startDate: '2026-11-01',
    endDate: '2026-11-07',
  });
  // No tasks yet, so no progress to show.
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();

  fireEvent.click(await screen.findByRole('button', { name: 'Add a task to 1주차' }));
  change('Task', '기출 풀기');
  change('Due date', '2026-11-03');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('checkbox', { name: '기출 풀기' })).not.toBeChecked();
  expect(api.sent.find((item) => item.path.endsWith('/tasks'))?.body).toEqual({
    title: '기출 풀기',
    dueDate: '2026-11-03',
  });
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
});

test('checking a task changes the stage and overall progress right away', async () => {
  const api = await openDetail({
    stages: [
      week(),
      stage({ id: 2, title: '2주차', tasks: [task({ id: 21, title: '모의고사' })] }),
    ],
  });
  const overall = await screen.findByRole('progressbar', { name: 'Overall progress' });
  expect(overall).toHaveAttribute('aria-valuenow', '33');
  expect(screen.getByRole('progressbar', { name: '1주차 progress' })).toHaveAttribute(
    'aria-valuenow',
    '50',
  );
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuetext',
    '1/3 · 33%',
  );

  fireEvent.click(screen.getByRole('checkbox', { name: '기출 풀기' }));
  await waitFor(() =>
    expect(screen.getByRole('progressbar', { name: '1주차 progress' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    ),
  );
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuenow',
    '67',
  );
  expect(screen.getByRole('progressbar', { name: '2주차 progress' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
  expect(screen.getByRole('checkbox', { name: '기출 풀기' })).toBeChecked();
  expect(api.sent.find((item) => item.path.endsWith('/completion'))).toMatchObject({
    method: 'PATCH',
    path: '/api/study-tasks/12/completion',
    body: { completed: true },
  });

  // Unchecking goes back.
  fireEvent.click(screen.getByRole('checkbox', { name: '단어 외우기' }));
  await waitFor(() =>
    expect(screen.getByRole('checkbox', { name: '단어 외우기' })).not.toBeChecked(),
  );
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuetext',
    '1/3 · 33%',
  );
});

test('a second click while saving does not send another request', async () => {
  const api = await openDetail({ stages: [week()] });
  const box = await screen.findByRole('checkbox', { name: '기출 풀기' });
  fireEvent.click(box);
  fireEvent.click(box);
  await waitFor(() => expect(screen.getByRole('checkbox', { name: '기출 풀기' })).toBeChecked());
  expect(api.sent.filter((item) => item.path.endsWith('/completion'))).toHaveLength(1);
});

test('a failed check says why and leaves the task as it was', async () => {
  await openDetail({ stages: [week()], completionFails: true });
  fireEvent.click(await screen.findByRole('checkbox', { name: '기출 풀기' }));
  expect(await screen.findByText('Could not save the completion')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: '기출 풀기' })).not.toBeChecked();
});

test('the section shows the days left until the target exam', async () => {
  await openDetail({ stages: [week()] });
  expect(await screen.findByText('Until the target exam date: 44 days left')).toBeInTheDocument();
});

test('a goal with no exam date leaves the countdown out', async () => {
  await openDetail({
    goal: { ...toeic, targetExamDate: null, daysUntilExam: null },
    stages: [week()],
  });
  await screen.findByRole('checkbox', { name: '기출 풀기' });
  expect(screen.queryByText(/Until the target exam date/)).not.toBeInTheDocument();
});

test('due dates count down, and only an unfinished late task is marked', async () => {
  await openDetail({
    stages: [
      stage({
        id: 1,
        title: '1주차',
        tasks: [
          task({ id: 1, title: '지난 일', dueDate: '2026-10-27', daysUntilDue: -3 }),
          task({ id: 2, title: '오늘 일', dueDate: '2026-10-30', daysUntilDue: 0 }),
          task({
            id: 3,
            title: '끝낸 일',
            dueDate: '2026-10-20',
            daysUntilDue: -10,
            completedAt: '2026-10-19T01:00:00.000Z',
          }),
        ],
      }),
    ],
  });
  const late = await screen.findByText(/3 days overdue/);
  expect(late).toHaveClass('text-destructive');
  expect(screen.getByText(/Due today/)).not.toHaveClass('text-destructive');
  expect(screen.queryByText(/10 days overdue/)).not.toBeInTheDocument();
});

test('stages and tasks can be edited in place', async () => {
  const api = await openDetail({ stages: [week()] });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit stage 1주차' }));
  expect(screen.getByLabelText('Stage name')).toHaveValue('1주차');
  change('Stage name', '첫 주');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('heading', { level: 3, name: '첫 주' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit 기출 풀기' }));
  change('Task', '기출 2회');
  change('Due date', '2026-11-02');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('checkbox', { name: '기출 2회' })).toBeInTheDocument();
  expect(
    api.sent.find((item) => item.path === '/api/study-tasks/12' && item.method === 'PUT')?.body,
  ).toEqual({ title: '기출 2회', dueDate: '2026-11-02' });
});

test('a date can be cleared, and an empty date is sent as null', async () => {
  const api = await openDetail({
    stages: [
      stage({
        id: 1,
        title: '1주차',
        tasks: [task({ id: 5, title: '기출', dueDate: '2026-11-02', daysUntilDue: 3 })],
      }),
    ],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 기출' }));
  change('Due date', '');
  fireEvent.click(saveButton());
  await waitFor(() =>
    expect(api.sent.find((item) => item.method === 'PUT')?.body).toEqual({
      title: '기출',
      dueDate: null,
    }),
  );
});

test('deleting a stage names its tasks, and focus goes to the heading', async () => {
  await openDetail({ stages: [week(), stage({ id: 2, title: '2주차' })] });
  fireEvent.click(await screen.findByRole('button', { name: 'Delete stage 1주차' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this stage?' });
  expect(dialog).toHaveTextContent('its 2 tasks');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() =>
    expect(screen.queryByRole('heading', { level: 3, name: '1주차' })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('heading', { level: 3, name: '2주차' })).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('heading', { level: 2, name: 'Study plan' })).toHaveFocus(),
  );
});

test('a deleted task leaves at once and is deleted for good when the page is left (#289)', async () => {
  const api = await openDetail({ stages: [week()], reloadFails: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 기출 풀기' }));
  // No confirm dialog: it is gone now, with an Undo toast.
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: '기출 풀기' })).not.toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: '단어 외우기' })).toBeInTheDocument();
  expect(await screen.findByText("Deleted '기출 풀기'")).toBeInTheDocument();
  expect(api.sent.some((item) => item.method === 'DELETE')).toBe(false);
  // Leaving the page makes it permanent.
  cleanup();
  await waitFor(() =>
    expect(api.sent.find((item) => item.method === 'DELETE')?.path).toBe('/api/study-tasks/12'),
  );
});

test('leaving the goal page sends the delete and takes its Undo away (#398)', async () => {
  const api = await openDetail({ stages: [week()] });
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 기출 풀기' }));
  expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();
  // The toaster is mounted above the routes, so it stays while the page changes.
  fireEvent.click(screen.getByRole('link', { name: 'Certification list' }));
  await waitFor(() =>
    expect(api.sent.find((item) => item.method === 'DELETE')?.path).toBe('/api/study-tasks/12'),
  );
  // Well under the 6 seconds after which the toast goes away by itself.
  await waitFor(
    () => expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument(),
    { timeout: 2000 },
  );
  expect(api.sent.filter((item) => item.method === 'DELETE')).toHaveLength(1);
});

test('Undo brings a deleted task back in its place and sends no delete (#289)', async () => {
  const api = await openDetail({ stages: [week()] });
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 단어 외우기' }));
  expect(screen.queryByRole('checkbox', { name: '단어 외우기' })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(await screen.findByRole('checkbox', { name: '단어 외우기' })).toBeInTheDocument();
  // First in its stage again, before the other task.
  expect(screen.getAllByRole('checkbox').map((box) => box.id)).toHaveLength(2);
  expect(api.sent.some((item) => item.method === 'DELETE')).toBe(false);
});

test('a task picked up by its grip and moved with the keys sends the stage order (#289)', async () => {
  const api = await openDetail({ stages: [week()] });
  const grip = await screen.findByRole('button', { name: 'Reorder 단어 외우기' });
  grip.focus();
  fireEvent.keyDown(grip, { key: ' ' });
  fireEvent.keyDown(grip, { key: 'ArrowDown' });
  // Space again puts it down.
  fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder 단어 외우기' }), { key: ' ' });
  await waitFor(() =>
    expect(api.sent.find((item) => item.path.endsWith('/tasks/order'))).toMatchObject({
      method: 'PUT',
      path: '/api/study-stages/1/tasks/order',
      body: { taskIds: [12, 11] },
    }),
  );
});

test('a save in progress keeps the dialog open, and its error stays in the form', async () => {
  let release = () => {};
  const createHold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await openDetail({ createHold, createFails: 'The server rejected it' });
  fireEvent.click(await screen.findByRole('button', { name: 'Add stage' }));
  change('Stage name', '1주차');
  fireEvent.click(saveButton());
  const dialog = screen.getByRole('dialog', { name: 'Add stage' });
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.getByRole('dialog', { name: 'Add stage' })).toBeInTheDocument();
  release();
  expect(await screen.findByRole('alert')).toHaveTextContent('The server rejected it');
});

test('closing the form returns focus to the button that opened it', async () => {
  await openDetail({ stages: [week()] });
  const edit = await screen.findByRole('button', { name: 'Edit 기출 풀기' });
  edit.focus();
  fireEvent.click(edit);
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(edit).toHaveFocus());
});

test('the dashboard card lists overdue and due tasks with their goal', async () => {
  fakeApi({
    todayTasks: [
      {
        ...task({ id: 1, title: '단어 외우기', dueDate: '2026-10-27', daysUntilDue: -3 }),
        certificationId: 1,
        certificationName: '토익',
      },
      {
        ...task({ id: 2, title: '기출 풀기', dueDate: '2026-10-30', daysUntilDue: 0 }),
        certificationId: 1,
        certificationName: '토익',
      },
    ],
  });
  window.history.pushState({}, '', '/');
  render(<App />);
  const heading = await screen.findByRole('heading', { level: 2, name: 'Today’s tasks' });
  const card = heading.closest('[data-slot="card"]') as HTMLElement;
  const items = await within(card).findAllByRole('listitem');
  expect(items.map((item) => within(item).getByRole('link').textContent)).toEqual([
    '단어 외우기',
    '기출 풀기',
  ]);
  expect(within(must(items[0])).getByText('3 days overdue')).toHaveClass(
    'text-destructive',
    'text-body-sm',
  );
  expect(within(must(items[1])).getByText('Due today')).not.toHaveClass('text-destructive');
  expect(within(must(items[0])).getByText('토익')).toBeInTheDocument();
  expect(within(must(items[0])).getByRole('link')).toHaveAttribute('href', '/certifications/1');
});

const dueToday = (): TodayTask[] => [
  {
    ...task({ id: 1, title: '단어 외우기', dueDate: '2026-10-27', daysUntilDue: -3 }),
    certificationId: 1,
    certificationName: '토익',
  },
  {
    ...task({ id: 2, title: '기출 풀기', dueDate: '2026-10-30', daysUntilDue: 0 }),
    certificationId: 1,
    certificationName: '토익',
  },
];
const todayTitles = () =>
  screen.queryAllByRole('checkbox', { name: /^Complete / }).map((box) => box.ariaLabel);

test('a task is completed on Today without opening its goal, and Undo brings it back (#408)', async () => {
  const api = fakeApi({ todayTasks: dueToday() });
  render(<App />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Complete 단어 외우기' }));
  expect(await screen.findByText("Completed '단어 외우기'")).toBeInTheDocument();
  expect(todayTitles()).toEqual(['Complete 기출 풀기']);
  // The checked row is gone, so the focus goes to the list's heading.
  expect(screen.getByRole('heading', { level: 2, name: 'Today’s tasks' })).toHaveFocus();
  // The title is still the way to the goal.
  expect(screen.getByRole('link', { name: '기출 풀기' })).toHaveAttribute(
    'href',
    '/certifications/1',
  );

  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(todayTitles()).toEqual(['Complete 단어 외우기', 'Complete 기출 풀기']),
  );
  await waitFor(() =>
    expect(
      api.sent.filter((item) => item.method === 'PATCH').map(({ path, body }) => ({ path, body })),
    ).toEqual([
      { path: '/api/study-tasks/1/completion', body: { completed: true } },
      { path: '/api/study-tasks/1/completion', body: { completed: false } },
    ]),
  );
});

test('a task that could not be completed comes back on Today with the reason (#408)', async () => {
  fakeApi({ todayTasks: dueToday(), completionFails: true });
  render(<App />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Complete 단어 외우기' }));
  expect(await screen.findByText('Could not save the completion')).toBeInTheDocument();
  expect(todayTitles()).toEqual(['Complete 단어 외우기', 'Complete 기출 풀기']);
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
});

test('the dashboard card says so when nothing is due', async () => {
  fakeApi();
  window.history.pushState({}, '', '/');
  render(<App />);
  expect(await screen.findByText(/No tasks for today/)).toBeInTheDocument();
});

test('checking moves the progress before the server answers', async () => {
  let release = () => {};
  const completionHold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const api = await openDetail({ stages: [week()], completionHold });
  fireEvent.click(await screen.findByRole('checkbox', { name: '기출 풀기' }));
  // The server has not answered, and the screen already shows the choice.
  expect(screen.getByRole('checkbox', { name: '기출 풀기' })).toBeChecked();
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuenow',
    '100',
  );
  expect(screen.getByRole('checkbox', { name: '기출 풀기' })).toHaveAttribute('aria-busy', 'true');
  // A click meanwhile is ignored, and the checkbox says so.
  expect(screen.getByRole('checkbox', { name: '기출 풀기' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  // Another task can be checked meanwhile, and both are sent.
  fireEvent.click(screen.getByRole('checkbox', { name: '단어 외우기' }));
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuetext',
    '1/2 · 50%',
  );
  // The mutation starts its request a moment later, so wait for both.
  await waitFor(() =>
    expect(api.sent.filter((item) => item.path.endsWith('/completion'))).toHaveLength(2),
  );

  release();
  await waitFor(() =>
    expect(screen.getByRole('checkbox', { name: '기출 풀기' })).not.toHaveAttribute('aria-busy'),
  );
  expect(screen.getByRole('checkbox', { name: '기출 풀기' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '단어 외우기' })).not.toBeChecked();
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuetext',
    '1/2 · 50%',
  );
});

test('a failed check takes the progress back', async () => {
  await openDetail({ stages: [week()], completionFails: true });
  fireEvent.click(await screen.findByRole('checkbox', { name: '기출 풀기' }));
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuetext',
    '2/2 · 100%',
  );
  expect(await screen.findByText('Could not save the completion')).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
    'aria-valuetext',
    '1/2 · 50%',
  );
});

// Finding by role takes most of the time in these tests, so each one opens the form as few times as it can.
test('a new stage and its first task show even if reloading the plan fails', async () => {
  await openDetail({ stages: [week()], reloadFails: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Add stage' }));
  change('Stage name', '2주차');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('heading', { level: 3, name: '2주차' })).toBeInTheDocument();
  expect(await screen.findByText('Could not reload')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Add a task to 2주차' }));
  change('Task', '모의고사');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('checkbox', { name: '모의고사' })).toBeInTheDocument();
  expect(await screen.findByText('Could not reload')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: '모의고사' })).toBeInTheDocument();
});

test('an edited task shows even if reloading the plan fails', async () => {
  await openDetail({ stages: [week()], reloadFails: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 기출 풀기' }));
  change('Task', '기출 2회');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('checkbox', { name: '기출 2회' })).toBeInTheDocument();
  expect(await screen.findByText('Could not reload')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: '기출 2회' })).toBeInTheDocument();
});

test('an edited stage shows and keeps its tasks even if reloading the plan fails', async () => {
  await openDetail({ stages: [week()], reloadFails: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit stage 1주차' }));
  change('Stage name', '마무리');
  fireEvent.click(saveButton());
  expect(await screen.findByRole('heading', { level: 3, name: '마무리' })).toBeInTheDocument();
  expect(await screen.findByText('Could not reload')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: '마무리' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: '기출 풀기' })).toBeInTheDocument();
});

test('deleting the last stage still offers adding one when reloading fails', async () => {
  await openDetail({ stages: [stage({ id: 1, title: '1주차' })], reloadFails: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Delete stage 1주차' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this stage?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('Could not reload')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add stage' })).toBeInTheDocument();
});

test('closing a changed task asks first and keeps the text when editing goes on (#412)', async () => {
  await openDetail({ stages: [week()] });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 기출 풀기' }));
  change('Task', 'half typed');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  const question = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
  fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(question).not.toBeInTheDocument());
  expect(screen.getByLabelText('Task')).toHaveValue('half typed');
});
