import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';

import { App } from './app';
import type { CourseCertificate } from './course-certificate-data';
import { emptyDailyWords, fakeRoutes, reply } from './test/fake-routes';

const today = '2026-10-30';

const record = (fields: Partial<CourseCertificate> & Pick<CourseCertificate, 'id' | 'title'>) => ({
  provider: '',
  courseUrl: '',
  credentialUrl: '',
  completedOn: '2026-01-01',
  hours: null,
  memo: '',
  ...fields,
});

// An in-memory stand-in for the API. The list is served in the order the test gives it (the server's order).
function fakeApi(
  initial: CourseCertificate[] = [],
  options: { deleteFails?: boolean; listFails?: boolean; saveError?: string } = {},
) {
  let store = [...initial];
  let nextId = Math.max(0, ...store.map((item) => item.id)) + 1;
  const idOf = (path: string) => Number(/(\d+)$/.exec(path)?.[1]);
  return fakeRoutes([
    ['GET', '/api/health', () => reply(200, { ok: true, today })],
    ['GET', '/api/user-actions', () => reply(200, { today, actions: [] })],
    ...emptyDailyWords(today),
    [
      'GET',
      '/api/course-certificates',
      () =>
        options.listFails
          ? reply(500, { error: 'A server error occurred' })
          : reply(200, { courseCertificates: store }),
    ],
    [
      'POST',
      '/api/course-certificates',
      ({ body }) => {
        if (options.saveError) return reply(400, { error: options.saveError });
        const created = record({
          ...(body as Partial<CourseCertificate>),
          id: nextId++,
          title: String(body?.title),
        });
        store = [created, ...store];
        return reply(201, { courseCertificate: created });
      },
    ],
    [
      'PUT',
      /\/api\/course-certificates\/\d+/,
      ({ path, body }) => {
        const id = idOf(path);
        if (!store.some((item) => item.id === id))
          return reply(404, { error: 'Course certificate not found' });
        const updated = record({
          ...(body as Partial<CourseCertificate>),
          id,
          title: String(body?.title),
        });
        store = store.map((item) => (item.id === id ? updated : item));
        return reply(200, { courseCertificate: updated });
      },
    ],
    [
      'DELETE',
      /\/api\/course-certificates\/\d+/,
      ({ path }) => {
        if (options.deleteFails) return reply(500, { error: 'A server error occurred' });
        store = store.filter((item) => item.id !== idOf(path));
        return reply(204);
      },
    ],
  ]);
}

const react = record({
  id: 2,
  title: 'Complete React',
  provider: 'Udemy',
  completedOn: '2026-09-12',
  hours: 24,
  credentialUrl: 'https://udemy.com/certificate/abc',
  courseUrl: 'https://udemy.com/course/react',
  memo: 'Hooks and testing',
});
const sql = record({
  id: 1,
  title: 'SQL Basics',
  provider: 'Coursera',
  completedOn: '2025-03-04',
  hours: 1,
});

const open = (path = '/course-certificates') => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

test('the page is in the main menu and marked as the current one', async () => {
  fakeApi();
  open();
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  expect(within(menu).getByRole('link', { name: 'Course certificates' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Course certificates' }),
  ).toBeInTheDocument();
});

test('saved certificates show as cards in the order given, with details and working links', async () => {
  fakeApi([react, sql]);
  open();
  const titles = await screen.findAllByRole('heading', { level: 2 });
  expect(titles.map((heading) => heading.textContent)).toEqual(['Complete React', 'SQL Basics']);
  const card = titles[0].closest('li')!;
  expect(card).toHaveTextContent('Udemy · 24 hours');
  expect(card).toHaveTextContent('Sep 12, 2026');
  expect(card).toHaveTextContent('Hooks and testing');
  expect(within(card).getByRole('link', { name: /View certificate/ })).toHaveAttribute(
    'href',
    'https://udemy.com/certificate/abc',
  );
  expect(within(card).getByRole('link', { name: /Course page/ })).toHaveAttribute(
    'href',
    'https://udemy.com/course/react',
  );
  const other = titles[1].closest('li')!;
  expect(other).toHaveTextContent('Coursera · 1 hour');
  expect(within(other).queryByRole('link')).toBeNull();
});

test('with no certificates the page offers to add the first one', async () => {
  fakeApi();
  open();
  expect(
    await screen.findByRole('heading', { name: 'No course certificates yet' }),
  ).toBeInTheDocument();
});

test('a failed load says so', async () => {
  fakeApi([], { listFails: true });
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent('A server error occurred');
});

test('a new certificate is sent with typed values and appears first', async () => {
  const { sent } = fakeApi([sql]);
  open();
  await screen.findByText('SQL Basics');
  fireEvent.click(screen.getAllByRole('button', { name: 'Add certificate' })[0]);
  const dialog = await screen.findByRole('dialog', { name: 'Add course certificate' });
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Docker Mastery' } });
  fireEvent.change(within(dialog).getByLabelText('Provider'), { target: { value: 'Udemy' } });
  fireEvent.change(within(dialog).getByLabelText('Hours'), { target: { value: '12' } });
  fireEvent.change(within(dialog).getByLabelText('Completion date'), {
    target: { value: '2026-10-01' },
  });
  fireEvent.change(within(dialog).getByLabelText('Certificate link'), {
    target: { value: 'https://example.com/c' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent.find((call) => call.method === 'POST')?.body).toEqual({
    title: 'Docker Mastery',
    provider: 'Udemy',
    courseUrl: '',
    credentialUrl: 'https://example.com/c',
    completedOn: '2026-10-01',
    hours: 12,
    memo: '',
  });
  const titles = screen.getAllByRole('heading', { level: 2 });
  expect(titles.map((heading) => heading.textContent)).toEqual(['Docker Mastery', 'SQL Basics']);
});

test('editing fills the form with the saved values and replaces the card', async () => {
  const { sent } = fakeApi([react, sql]);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Complete React' }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit course certificate' });
  expect(within(dialog).getByLabelText('Title')).toHaveValue('Complete React');
  expect(within(dialog).getByLabelText('Hours')).toHaveValue('24');
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'React 2026' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('heading', { level: 2, name: 'React 2026' })).toBeInTheDocument();
  expect(screen.queryByText('Complete React')).toBeNull();
  const put = sent.find((call) => call.method === 'PUT');
  expect(put?.path).toBe('/api/course-certificates/2');
  expect(put?.body).toMatchObject({ title: 'React 2026', hours: 24, completedOn: '2026-09-12' });
});

test('a rejected save keeps the form open with what was typed and says why', async () => {
  fakeApi([], { saveError: 'Hours must be a whole number' });
  open();
  fireEvent.click((await screen.findAllByRole('button', { name: 'Add certificate' }))[0]);
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'X' } });
  fireEvent.change(within(dialog).getByLabelText('Completion date'), {
    target: { value: '2026-10-01' },
  });
  fireEvent.change(within(dialog).getByLabelText('Hours'), { target: { value: 'abc' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Hours must be a whole number',
  );
  expect(within(dialog).getByLabelText('Hours')).toHaveValue('abc');
});

test('deleting asks first and the card leaves the page', async () => {
  fakeApi([react, sql]);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Delete SQL Basics' }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent("This deletes 'SQL Basics'");
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByText('SQL Basics')).toBeNull());
  expect(screen.getByText('Complete React')).toBeInTheDocument();
});

test('a failed delete keeps the dialog open', async () => {
  fakeApi([sql], { deleteFails: true });
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Delete SQL Basics' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  expect(screen.getByText('SQL Basics')).toBeInTheDocument();
});
