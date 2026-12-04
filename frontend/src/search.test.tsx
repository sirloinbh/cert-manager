import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';

// The pages are lazy chunks (#279); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// #248: the top bar search finds this app's records and opens the screen of the one the owner picks.
afterEach(() => {
  vi.unstubAllGlobals();
});

const empty = {
  today: '2026-11-10',
  certifications: [],
  attempts: [],
  tasks: [],
  actions: [],
  goals: [],
};

test('a word from a saved record shows the record in the search and opens its screen', async () => {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(url);
      if (url.startsWith('/api/search?')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              results: [
                {
                  title: 'TOEIC',
                  href: '/certifications/3',
                  kind: 'content',
                  snippet: 'english · ETS',
                },
              ],
            }),
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify(empty)));
    }),
  );
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search this app' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Search this app' }), {
    target: { value: 'toeic' },
  });
  const option = await screen.findByRole('option', { name: /TOEIC/ }, { timeout: 2000 });
  expect(asked).toContain('/api/search?q=toeic');
  expect(option).toHaveTextContent('english · ETS');
  expect(screen.getByRole('group', { name: 'Content' })).toBeInTheDocument();
  fireEvent.click(option);
  expect(window.location.pathname).toBe('/certifications/3');
});
