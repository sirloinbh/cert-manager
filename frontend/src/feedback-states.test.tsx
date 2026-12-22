import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, expect, test } from 'vitest';

import { App } from './app';
import { toast } from './components/ui/sonner';
import { preloadPages } from './pages';
import { fakeRoutes, reply } from './test/fake-routes';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

const today = '2026-10-30';
const base = [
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
  ['GET', '/api/exam-attempts/latest', () => reply(200, { today, attempts: [] })],
  ['GET', '/api/study-tasks/today', () => reply(200, { today, tasks: [] })],
  ['GET', '/api/study-tasks/progress', () => reply(200, { goals: [] })],
  ['GET', '/api/grade-scales', () => reply(200, { scales: [] })],
  ['GET', '/api/user-actions', () => reply(200, { today, actions: [] })],
] as const;

const open = (path: string) => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

const setOnline = (online: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', { value: online, configurable: true });
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
};

test('a failed list load shows the reason with Try again, and trying again loads the list', async () => {
  let failing = true;
  fakeRoutes([
    ...base,
    [
      'GET',
      '/api/certifications',
      () =>
        failing
          ? reply(500, { error: 'A server error occurred' })
          : reply(200, { today, certifications: [] }),
    ],
  ]);
  open('/certifications');
  expect(await screen.findByRole('alert')).toHaveTextContent('A server error occurred');
  failing = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/No certification goals yet|Add goal/)).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull());
});

test('going offline shows the banner and pauses saving with a reason; coming back clears both', async () => {
  const { sent } = fakeRoutes([
    ...base,
    ['GET', '/api/certifications', () => reply(200, { today, certifications: [] })],
    ['POST', '/api/certifications', () => reply(201, { certification: {} })],
  ]);
  open('/certifications/new');
  await screen.findByRole('heading', { name: 'Add goal', level: 1 });
  expect(screen.queryByText(/You are offline\. You can read/)).toBeNull();
  setOnline(false);
  try {
    expect(screen.getByText(/You are offline\. You can read/)).toBeVisible();
    const save = screen.getByRole('button', { name: 'Add' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveAccessibleDescription('You are offline. Saving is paused.');
    fireEvent.click(save);
    expect(sent.some((request) => request.method === 'POST')).toBe(false);
  } finally {
    setOnline(true);
  }
  expect(screen.queryByText(/You are offline\. You can read/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Add' })).not.toHaveAttribute('aria-disabled');
});

test('the edit page of an unknown goal shows the not-found page', async () => {
  fakeRoutes([
    ...base,
    ['GET', '/api/certifications/9', () => reply(404, { error: 'Certification goal not found' })],
  ]);
  open('/certifications/9/edit');
  expect(await screen.findByRole('heading', { name: 'Goal not found' })).toBeInTheDocument();
});

test('a toast at the bottom sits above the bottom tab bar', async () => {
  fakeRoutes([
    ...base,
    ['GET', '/api/certifications', () => reply(200, { today, certifications: [] })],
  ]);
  open('/certifications');
  await screen.findByRole('link', { name: 'Add goal' });
  act(() => {
    toast('Heads up', { position: 'bottom-center' });
  });
  await screen.findByText('Heads up');
  const toaster = document.querySelector<HTMLElement>('[data-sonner-toaster]')!;
  expect(toaster.style.getPropertyValue('--mobile-offset-bottom')).toContain('3.5rem');
  expect(toaster.style.getPropertyValue('--offset-bottom')).toContain('3.5rem');
});
