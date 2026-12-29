import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { toast } from './components/ui/sonner';
import { preloadPages } from './pages';
import { fakeRoutes, reply } from './test/fake-routes';
import { must } from './test/must';
import { alertCount, type UserAction } from './user-action-data';

// The pages are lazy chunks (#279); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

const today = '2027-03-08';

// Lets pending React updates and promises run, without waiting on the clock.
const flush = () => act(async () => {});

// Toasts live outside the component tree, so they would carry over into the next test.
afterEach(() => {
  toast.dismiss();
});

const action = (fields: Partial<UserAction> & Pick<UserAction, 'id' | 'title'>): UserAction => ({
  note: '',
  linkUrl: '',
  remindFrom: '2027-03-01',
  dueDate: null,
  daysUntilDue: null,
  completedAt: null,
  ...fields,
});

const register = action({
  id: 1,
  title: '실기 1회 접수',
  note: '응시일은 4월 안의 날로 고릅니다',
  linkUrl: 'https://www.q-net.or.kr/',
  dueDate: '2027-03-22',
  daysUntilDue: 14,
});
const late = action({ id: 2, title: '서류 제출 확인', dueDate: '2027-03-01', daysUntilDue: -7 });
const open = action({ id: 3, title: '기한 확인' });

function fakeApi(
  options: {
    actions?: UserAction[];
    listFails?: boolean;
    completeFails?: boolean;
    /** Fails this many list requests, then answers. */
    listFailures?: number;
    /** Answers the list once, then fails. */
    reloadFails?: boolean;
    /** Answers the completion only once this settles. */
    completeHold?: Promise<unknown>;
    /** The alert was removed elsewhere: completing it is a 404 and it is gone from the list. */
    completeGone?: boolean;
    undoFails?: boolean;
    /** Refuses this many saves (add or edit), then accepts them. */
    saveFailures?: number;
    deleteFails?: boolean;
  } = {},
) {
  let actions = options.actions ?? [];
  let listed = 0;
  let refused = 0;
  const one = /\/api\/user-actions\/(\d+)$/;
  const refuse = () => {
    refused += 1;
    return refused <= (options.saveFailures ?? 0);
  };
  const completion = /\/api\/user-actions\/(\d+)\/completion/;
  const empty = { today, certifications: [], attempts: [], tasks: [] };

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
    [
      'GET',
      '/api/user-actions',
      () => {
        listed += 1;
        if (
          options.listFails ||
          (options.reloadFails && listed > 1) ||
          listed <= (options.listFailures ?? 0)
        )
          return reply(500, { error: 'Alert server error' });
        return reply(200, { today, actions });
      },
    ],
    [
      'PUT',
      completion,
      async ({ path, body }) => {
        const id = Number(completion.exec(path)?.[1]);
        if ((body as { completed: boolean }).completed === false) {
          if (options.undoFails) return reply(500, { error: 'Undo server error' });
          const back = must((options.actions ?? []).find((item) => item.id === id));
          actions = [...actions, back];
          return reply(200, { action: back });
        }
        await options.completeHold;
        if (options.completeGone) {
          actions = actions.filter((item) => item.id !== id);
          return reply(404, { error: 'Custom task not found' });
        }
        if (options.completeFails) return reply(500, { error: 'Save server error' });
        const done = actions.find((item) => item.id === id);
        actions = actions.filter((item) => item.id !== id);
        return reply(200, { action: { ...done, completedAt: '2027-03-08T00:00:00Z' } });
      },
    ],
    [
      'POST',
      '/api/user-actions',
      ({ body }) => {
        if (refuse()) return reply(500, { error: 'Save server error' });
        const saved = action({ ...(body as Pick<UserAction, 'title'>), id: 50 });
        actions = [...actions, saved];
        return reply(201, { action: saved });
      },
    ],
    [
      'PUT',
      one,
      ({ path, body }) => {
        if (refuse()) return reply(500, { error: 'Save server error' });
        const saved = action({
          ...(body as Pick<UserAction, 'title'>),
          id: Number(one.exec(path)?.[1]),
        });
        actions = actions.map((item) => (item.id === saved.id ? saved : item));
        return reply(200, { action: saved });
      },
    ],
    [
      'DELETE',
      one,
      ({ path }) => {
        if (options.deleteFails) return reply(500, { error: 'Delete server error' });
        actions = actions.filter((item) => item.id !== Number(one.exec(path)?.[1]));
        return reply(204);
      },
    ],
    // The overview behind the bell: nothing else is of interest in these tests.
    ['GET', '/api/certifications', () => reply(200, empty)],
    ['GET', '/api/exam-attempts/latest', () => reply(200, empty)],
    ['GET', '/api/study-tasks/today', () => reply(200, empty)],
  ]);
}

const openApp = (options?: Parameters<typeof fakeApi>[0]) => {
  const api = fakeApi(options);
  window.history.pushState({}, '', '/');
  render(<App />);
  return api;
};

const openPanel = async (name: RegExp | string) => {
  fireEvent.click(await screen.findByRole('button', { name }));
  return screen.findByRole('dialog', { name: 'Manual tasks' });
};

test('the bell counts what is waiting, and the panel shows the details', async () => {
  openApp({ actions: [register, open] });
  const panel = await openPanel('2 manual task alerts');
  const items = within(panel).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent('실기 1회 접수');
  expect(items[0]).toHaveTextContent('응시일은 4월 안의 날로 고릅니다');
  expect(items[0]).toHaveTextContent('Mar 22, 2027 · 14 days left');
  expect(
    within(must(items[0])).getByRole('link', {
      name: "Open the link for '실기 1회 접수' (new tab)",
    }),
  ).toHaveAttribute('href', 'https://www.q-net.or.kr/');
  // No deadline and no page: only the title and the button.
  expect(within(must(items[1])).queryByRole('link')).not.toBeInTheDocument();
  expect(items[1]).not.toHaveTextContent('days left');
});

test('a passed deadline says so', async () => {
  openApp({ actions: [late] });
  const panel = await openPanel('1 manual task alert');
  expect(within(panel).getByText(/7 days overdue/)).toBeInTheDocument();
});

test('waiting alerts are announced once when the app opens', async () => {
  openApp({ actions: [register, open] });
  expect(await screen.findByText('You have 2 manual tasks')).toBeInTheDocument();
});

test('one waiting alert is announced in the singular', async () => {
  openApp({ actions: [open] });
  expect(await screen.findByText('You have 1 manual task')).toBeInTheDocument();
  await openPanel('1 manual task alert');
});

test('with nothing waiting there is no count and no announcement', async () => {
  openApp();
  const panel = await openPanel('Manual task alerts');
  expect(within(panel).getByText('No manual tasks right now.')).toBeInTheDocument();
  await flush();
  expect(screen.queryByText(/You have \d+ manual tasks/)).not.toBeInTheDocument();
});

test('completing an alert lowers the count right away and moves focus to the title', async () => {
  const api = openApp({ actions: [register, open] });
  const panel = await openPanel('2 manual task alerts');
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '실기 1회 접수'" }));
  await waitFor(() => expect(within(panel).queryByText('실기 1회 접수')).not.toBeInTheDocument());
  expect(api.sent.find((item) => item.path === '/api/user-actions/1/completion')).toMatchObject({
    method: 'PUT',
    body: { completed: true },
  });
  expect(within(panel).getByText('기한 확인')).toBeInTheDocument();
  await waitFor(() =>
    expect(within(panel).getByRole('heading', { name: 'Manual tasks' })).toHaveFocus(),
  );
  fireEvent.keyDown(panel, { key: 'Escape' });
  expect(await screen.findByRole('button', { name: '1 manual task alert' })).toBeInTheDocument();
});

test('the last alert leaves the empty notice', async () => {
  openApp({ actions: [open] });
  const panel = await openPanel('1 manual task alert');
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '기한 확인'" }));
  expect(await within(panel).findByText('No manual tasks right now.')).toBeInTheDocument();
});

test('a completion in progress cannot be sent twice', async () => {
  let release = () => {};
  const completeHold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const api = openApp({ actions: [open], completeHold });
  const panel = await openPanel('1 manual task alert');
  const button = within(panel).getByRole('button', { name: "Complete '기한 확인'" });
  fireEvent.click(button);
  await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
  fireEvent.click(button);
  release();
  await within(panel).findByText('No manual tasks right now.');
  expect(api.sent.filter((item) => item.path.endsWith('/completion'))).toHaveLength(1);
});

test('a failed completion keeps the alert and says why', async () => {
  openApp({ actions: [open], completeFails: true });
  const panel = await openPanel('1 manual task alert');
  const button = within(panel).getByRole('button', { name: "Complete '기한 확인'" });
  fireEvent.click(button);
  expect(await screen.findByText('Save server error')).toBeInTheDocument();
  expect(within(panel).getByText('기한 확인')).toBeInTheDocument();
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
});

test('a completed alert stays gone even if reloading the list fails', async () => {
  openApp({ actions: [register, open], reloadFails: true });
  const panel = await openPanel('2 manual task alerts');
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '기한 확인'" }));
  await waitFor(() => expect(within(panel).queryByText('기한 확인')).not.toBeInTheDocument());
  await within(panel).findByText('Alert server error');
  expect(within(panel).queryByText('기한 확인')).not.toBeInTheDocument();
  expect(within(panel).getByText('실기 1회 접수')).toBeInTheDocument();
});

test('a failed list says so in the panel, and the rest of the app still works', async () => {
  openApp({ listFails: true });
  expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  const panel = await openPanel('Could not load the manual task alerts');
  await within(panel).findByText('Alert server error');
});

test('large counts stay short on the badge', async () => {
  expect(alertCount(1)).toBe('1');
  expect(alertCount(99)).toBe('99');
  expect(alertCount(100)).toBe('99+');
  const many = Array.from({ length: 100 }, (_, index) =>
    action({ id: index + 1, title: `일 ${index}` }),
  );
  openApp({ actions: many });
  const bell = await screen.findByRole('button', { name: '100 manual task alerts' });
  expect(within(bell).getByText('99+')).toBeInTheDocument();
});

test('opening the panel and completing an alert do not announce again', async () => {
  openApp({ actions: [register, open] });
  await screen.findByText('You have 2 manual tasks');
  const panel = await openPanel('2 manual task alerts');
  await flush();
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '기한 확인'" }));
  await screen.findByText('Marked as done');
  await flush();
  expect(screen.getAllByText(/You have \d+ manual tasks/)).toHaveLength(1);
});

test('a failed first load looks different from nothing to do, and a retry recovers', async () => {
  // The first load and the read when the panel opens both fail.
  openApp({ actions: [open], listFailures: 2 });
  const panel = await openPanel('Could not load the manual task alerts');
  await within(panel).findByText('Alert server error');
  expect(within(panel).queryByText('No manual tasks right now.')).not.toBeInTheDocument();
  await flush();
  const retry = within(panel).getByRole('button', { name: 'Reload' });
  retry.focus();
  fireEvent.click(retry);
  expect(await within(panel).findByText('기한 확인')).toBeInTheDocument();
  expect(within(panel).queryByText('Alert server error')).not.toBeInTheDocument();
  expect(within(panel).queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();
  expect(
    await screen.findByRole('button', { name: '1 manual task alert', hidden: true }),
  ).toBeInTheDocument();
});

test('the failure stays visible while reading again, and the retry button keeps its place', async () => {
  openApp({ listFails: true });
  const panel = await openPanel('Could not load the manual task alerts');
  await within(panel).findByText('Alert server error');
  await flush();
  const retry = within(panel).getByRole('button', { name: 'Reload' });
  retry.focus();
  fireEvent.click(retry);
  // Right after the click, before the answer.
  expect(within(panel).getByText('Alert server error')).toBeInTheDocument();
  expect(retry).toBeInTheDocument();
  expect(retry).toHaveFocus();
  await flush();
  expect(
    screen.getByRole('button', { name: 'Could not load the manual task alerts', hidden: true }),
  ).toBeInTheDocument();
});

test('a failed read after an empty list does not say there is nothing to do', async () => {
  openApp({ reloadFails: true });
  const panel = await openPanel('Manual task alerts');
  await within(panel).findByText('Alert server error');
  expect(within(panel).queryByText('No manual tasks right now.')).not.toBeInTheDocument();
});

test('opening the panel reads the list again', async () => {
  const api = openApp({ actions: [open] });
  await screen.findByRole('button', { name: '1 manual task alert' });
  const before = api.sent.filter((item) => item.path === '/api/user-actions').length;
  await openPanel('1 manual task alert');
  await waitFor(() =>
    expect(api.sent.filter((item) => item.path === '/api/user-actions').length).toBe(before + 1),
  );
});

test('coming back to the tab reads the list again', async () => {
  const api = openApp({ actions: [open] });
  await screen.findByRole('button', { name: '1 manual task alert' });
  const before = api.sent.filter((item) => item.path === '/api/user-actions').length;
  document.dispatchEvent(new Event('visibilitychange'));
  await waitFor(() =>
    expect(api.sent.filter((item) => item.path === '/api/user-actions').length).toBe(before + 1),
  );
});

test('leaving the tab does not read the list', async () => {
  const api = openApp({ actions: [open] });
  await screen.findByRole('button', { name: '1 manual task alert' });
  const before = api.sent.filter((item) => item.path === '/api/user-actions').length;
  const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  hidden.mockRestore();
  expect(api.sent.filter((item) => item.path === '/api/user-actions')).toHaveLength(before);
});

test('an alert removed elsewhere goes away after its completion fails', async () => {
  openApp({ actions: [open, register], completeGone: true });
  const panel = await openPanel('2 manual task alerts');
  await flush();
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '기한 확인'" }));
  await screen.findByText('Custom task not found');
  await waitFor(() => expect(within(panel).queryByText('기한 확인')).not.toBeInTheDocument());
  expect(within(panel).getByText('실기 1회 접수')).toBeInTheDocument();
});

test('one completion at a time: other rows wait too', async () => {
  let release = () => {};
  const completeHold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const api = openApp({ actions: [register, open], completeHold });
  const panel = await openPanel('2 manual task alerts');
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '기한 확인'" }));
  const other = within(panel).getByRole('button', { name: "Complete '실기 1회 접수'" });
  await waitFor(() => expect(other).toHaveAttribute('aria-disabled', 'true'));
  // Only the row being completed is announced as busy.
  expect(within(panel).getByRole('button', { name: "Complete '기한 확인'" })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  expect(other).not.toHaveAttribute('aria-busy');
  fireEvent.click(other);
  release();
  await waitFor(() => expect(within(panel).queryByText('기한 확인')).not.toBeInTheDocument());
  expect(api.sent.filter((item) => item.path.endsWith('/completion'))).toHaveLength(1);
});

const fill = (form: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(form).getByLabelText(label), { target: { value } });

test('a completion can be undone from its toast', async () => {
  const api = openApp({ actions: [open] });
  const panel = await openPanel('1 manual task alert');
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '기한 확인'" }));
  await within(panel).findByText('No manual tasks right now.');
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(await within(panel).findByText('기한 확인')).toBeInTheDocument();
  expect(
    api.sent.filter((item) => item.path.endsWith('/completion')).map((item) => item.body),
  ).toEqual([{ completed: true }, { completed: false }]);
});

test('a failed undo says why', async () => {
  openApp({ actions: [open], undoFails: true });
  const panel = await openPanel('1 manual task alert');
  fireEvent.click(within(panel).getByRole('button', { name: "Complete '기한 확인'" }));
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(await screen.findByText('Undo server error')).toBeInTheDocument();
  expect(within(panel).queryByText('기한 확인')).not.toBeInTheDocument();
});

test('a task is added from the panel, and a retry after a failure sends the same key', async () => {
  const api = openApp({ saveFailures: 1 });
  const panel = await openPanel('Manual task alerts');
  fireEvent.click(await within(panel).findByRole('button', { name: 'Add manual task' }));
  const form = await screen.findByRole('dialog', { name: 'Add manual task' });
  expect(within(form).getByLabelText('Remind from')).toHaveValue(today);
  fill(form, 'Task', 'Register for the exam');
  fill(form, 'Note', 'Bring the ID card');
  fill(form, 'Link', 'https://example.com/');
  fill(form, 'Due date (optional)', '2027-03-20');
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  expect(await within(form).findByText('Save server error')).toBeInTheDocument();
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  expect(await within(panel).findByText('Register for the exam')).toBeInTheDocument();
  await waitFor(() => expect(form).not.toBeInTheDocument());

  const posts = api.sent.filter((item) => item.method === 'POST');
  expect(posts).toHaveLength(2);
  expect(posts[1]?.body).toEqual({
    title: 'Register for the exam',
    note: 'Bring the ID card',
    linkUrl: 'https://example.com/',
    remindFrom: today,
    dueDate: '2027-03-20',
  });
  // The panel was open, so the first task is not announced as news.
  expect(screen.queryByText(/You have \d+ manual task/)).not.toBeInTheDocument();
});

test('a task whose reminder day is still to come is under Later and not counted', async () => {
  openApp({ actions: [open, action({ id: 4, title: 'Next exam', remindFrom: '2027-04-01' })] });
  const panel = await openPanel('1 manual task alert');
  expect(within(panel).getByRole('heading', { name: 'Later' })).toBeInTheDocument();
  const row = must(within(panel).getAllByRole('listitem')[1]);
  expect(row).toHaveTextContent('Next exam');
  expect(row).toHaveTextContent('Reminder from Apr 1, 2027');
});

test('a task is edited, and clearing the due date sends none', async () => {
  const api = openApp({ actions: [register] });
  const panel = await openPanel('1 manual task alert');
  fireEvent.click(within(panel).getByRole('button', { name: "Edit '실기 1회 접수'" }));
  const form = await screen.findByRole('dialog', { name: 'Edit manual task' });
  expect(within(form).getByLabelText('Due date (optional)')).toHaveValue('2027-03-22');
  fill(form, 'Task', 'Register, round 1');
  fill(form, 'Due date (optional)', '');
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  expect(await within(panel).findByText('Register, round 1')).toBeInTheDocument();
  expect(within(panel).queryByText('실기 1회 접수')).not.toBeInTheDocument();
  expect(api.sent.find((item) => item.method === 'PUT')).toMatchObject({
    path: '/api/user-actions/1',
    body: { title: 'Register, round 1', remindFrom: '2027-03-01', dueDate: null },
  });
  await waitFor(() =>
    expect(within(panel).getByRole('button', { name: "Edit 'Register, round 1'" })).toHaveFocus(),
  );
});

test('a task is deleted after a confirmation, and focus goes to the title', async () => {
  const api = openApp({ actions: [register, open] });
  const panel = await openPanel('2 manual task alerts');
  fireEvent.click(within(panel).getByRole('button', { name: "Delete '기한 확인'" }));
  const confirm = await screen.findByRole('dialog', { name: "Delete '기한 확인'?" });
  expect(api.sent.some((item) => item.method === 'DELETE')).toBe(false);
  fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(within(panel).queryByText('기한 확인')).not.toBeInTheDocument());
  expect(api.sent.find((item) => item.method === 'DELETE')?.path).toBe('/api/user-actions/3');
  await waitFor(() =>
    expect(within(panel).getByRole('heading', { name: 'Manual tasks' })).toHaveFocus(),
  );
});

test('a failed delete keeps the task and says why', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  openApp({ actions: [open], deleteFails: true });
  const panel = await openPanel('1 manual task alert');
  fireEvent.click(within(panel).getByRole('button', { name: "Delete '기한 확인'" }));
  const confirm = await screen.findByRole('dialog', { name: "Delete '기한 확인'?" });
  fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('Delete server error')).toBeInTheDocument();
  expect(within(panel).getByText('기한 확인')).toBeInTheDocument();
});
