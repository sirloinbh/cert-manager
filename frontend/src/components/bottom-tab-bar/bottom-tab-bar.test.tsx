import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, test } from 'vitest';

import { BottomTabBar } from './bottom-tab-bar';

// jsdom has no matchMedia, which vaul reads.
beforeAll(() => {
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
});

const primary = [
  { to: '/', label: 'Today' },
  { to: '/certifications', label: 'Certifications' },
  { to: '/dashboard', label: 'Dashboard' },
];
const more = [
  { to: '/course-certificates', label: 'Course certificates' },
  { to: '/level', label: 'Level' },
  { to: '/settings', label: 'Settings' },
];

function setup(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <BottomTabBar primary={primary} more={more} />
    </MemoryRouter>,
  );
  return within(screen.getByRole('navigation', { name: 'Primary' }));
}

test('it shows the primary pages and a More button as one navigation', () => {
  const bar = setup('/');
  expect(bar.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Today',
    'Certifications',
    'Dashboard',
  ]);
  expect(bar.getByRole('button', { name: 'More' })).toBeInTheDocument();
});

test('only the tab of the current route is marked, and a child route keeps its parent tab', () => {
  const bar = setup('/certifications/12');
  expect(bar.getByRole('link', { name: 'Certifications' })).toHaveAttribute('aria-current', 'page');
  expect(bar.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current');
  expect(bar.getByRole('button', { name: 'More' })).not.toHaveAttribute('aria-current');
});

test('a page behind More marks the More tab', () => {
  const bar = setup('/level');
  expect(bar.getByRole('button', { name: 'More' })).toHaveAttribute('aria-current', 'page');
  expect(bar.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current');
});

test('More opens a sheet with the other pages, marks the current one and closes after choosing', async () => {
  const bar = setup('/settings');
  fireEvent.click(bar.getByRole('button', { name: 'More' }));
  const sheet = await screen.findByRole('navigation', { name: 'More pages' });
  expect(
    within(sheet)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Course certificates', 'Level', 'Settings']);
  expect(within(sheet).getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  fireEvent.click(within(sheet).getByRole('link', { name: 'Level' }));
  expect(screen.queryByRole('navigation', { name: 'More pages' })).not.toBeInTheDocument();
});
