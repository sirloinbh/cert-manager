import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, expect, test } from 'vitest';

import { App } from './app';
import type { CourseCertificate } from './course-certificate-data';
import { preloadPages } from './pages';
import { fakeRoutes, reply } from './test/fake-routes';
import { must } from './test/must';

// The pages are lazy chunks (#279); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

const today = '2026-10-30';

const record = (fields: Partial<CourseCertificate> & Pick<CourseCertificate, 'id' | 'title'>) => ({
  provider: '',
  courseUrl: '',
  credentialUrl: '',
  completedOn: '2026-01-01',
  hours: null,
  memo: '',
  fileType: null,
  fileVersion: null,
  ...fields,
});

// An in-memory stand-in for the API. The list is served in the order the test gives it (the server's order).
function fakeApi(
  initial: CourseCertificate[] = [],
  options: {
    deleteFails?: boolean;
    listFails?: boolean;
    saveError?: string;
    fileError?: string;
  } = {},
) {
  let store = [...initial];
  let nextId = Math.max(0, ...store.map((item) => item.id)) + 1;
  let uploads = 0;
  const idOf = (path: string) => Number(/(\d+)$/.exec(path)?.[1]);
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
          title: String(body?.['title']),
        });
        store = [created, ...store];
        return reply(201, { courseCertificate: created });
      },
    ],
    [
      'PUT',
      /\/api\/course-certificates\/\d+\/file/,
      ({ path }) => {
        if (options.fileError) return reply(503, { error: options.fileError });
        const id = idOf(path.replace('/file', ''));
        const updated = {
          ...store.find((item) => item.id === id)!,
          fileType: 'image/png',
          fileVersion: `upload-${++uploads}`,
        };
        store = store.map((item) => (item.id === id ? updated : item));
        return reply(200, { courseCertificate: updated });
      },
    ],
    [
      'DELETE',
      /\/api\/course-certificates\/\d+\/file/,
      ({ path }) => {
        const id = idOf(path.replace('/file', ''));
        const updated = { ...store.find((item) => item.id === id)!, fileType: null };
        store = store.map((item) => (item.id === id ? updated : item));
        return reply(200, { courseCertificate: updated });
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
          title: String(body?.['title']),
          fileType: store.find((item) => item.id === id)?.fileType ?? null,
          fileVersion: store.find((item) => item.id === id)?.fileVersion ?? null,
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
  const card = must(titles[0]).closest('li')!;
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
  const other = must(titles[1]).closest('li')!;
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
  fireEvent.click(must(screen.getAllByRole('button', { name: 'Add certificate' })[0]));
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
  fireEvent.click(must((await screen.findAllByRole('button', { name: 'Add certificate' }))[0]));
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

const picture = (type = 'image/png', size = 10) =>
  new File([new Uint8Array(size)], 'certificate', { type });

test('an uploaded image shows as a preview and a PDF as a link', async () => {
  fakeApi([
    record({
      id: 2,
      title: 'With image',
      fileType: 'image/jpeg',
      fileVersion: 'a1',
      completedOn: '2026-02-01',
    }),
    record({ id: 1, title: 'With pdf', fileType: 'application/pdf', fileVersion: 'b2' }),
  ]);
  open();
  const image = await screen.findByRole('img', { name: 'Certificate of With image' });
  expect(image).toHaveAttribute('src', '/api/course-certificates/2/file?v=a1');
  const pdf = screen.getByRole('link', { name: /View PDF/ });
  expect(pdf).toHaveAttribute('href', '/api/course-certificates/1/file?v=b2');
  expect(screen.getAllByRole('img')).toHaveLength(1);
});

test('a file chosen on a new certificate is uploaded after it is saved and shows at once', async () => {
  const { sent } = fakeApi();
  open();
  fireEvent.click(must((await screen.findAllByRole('button', { name: 'Add certificate' }))[0]));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Photo cert' } });
  fireEvent.change(within(dialog).getByLabelText('Completion date'), {
    target: { value: '2026-10-01' },
  });
  fireEvent.change(within(dialog).getByLabelText('Certificate file'), {
    target: { files: [picture()] },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('img', { name: 'Certificate of Photo cert' })).toBeInTheDocument();
  expect(
    sent.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path}`),
  ).toEqual(['POST /api/course-certificates', 'PUT /api/course-certificates/1/file']);
});

test('a replaced image gets a new address, so the card shows the new one (#400)', async () => {
  fakeApi([record({ id: 1, title: 'Has file', fileType: 'image/png', fileVersion: 'old' })]);
  open();
  const image = await screen.findByRole('img', { name: 'Certificate of Has file' });
  expect(image).toHaveAttribute('src', '/api/course-certificates/1/file?v=old');
  fireEvent.click(screen.getByRole('button', { name: 'Edit Has file' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Certificate file'), {
    target: { files: [picture()] },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(screen.getByRole('img', { name: 'Certificate of Has file' })).toHaveAttribute(
      'src',
      '/api/course-certificates/1/file?v=upload-1',
    ),
  );
});

test('a file of another type or over 5 MB is refused before anything is sent', async () => {
  const { sent } = fakeApi();
  open();
  fireEvent.click(must((await screen.findAllByRole('button', { name: 'Add certificate' }))[0]));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Big' } });
  fireEvent.change(within(dialog).getByLabelText('Completion date'), {
    target: { value: '2026-10-01' },
  });
  const choose = (file: File) =>
    fireEvent.change(within(dialog).getByLabelText('Certificate file'), {
      target: { files: [file] },
    });
  choose(picture('image/gif'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'The file must be a PNG, JPEG or PDF',
  );
  choose(picture('image/png', 5 * 1024 * 1024 + 1));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(within(dialog).getByRole('alert')).toHaveTextContent('The file must be 5 MB or smaller'),
  );
  expect(sent.some((call) => call.method === 'POST')).toBe(false);
});

test('when the file cannot be stored the record is still saved and the reason is shown', async () => {
  fakeApi([], { fileError: 'File storage is not set up' });
  open();
  fireEvent.click(must((await screen.findAllByRole('button', { name: 'Add certificate' }))[0]));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'No bucket' } });
  fireEvent.change(within(dialog).getByLabelText('Completion date'), {
    target: { value: '2026-10-01' },
  });
  fireEvent.change(within(dialog).getByLabelText('Certificate file'), {
    target: { files: [picture('application/pdf')] },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('heading', { level: 2, name: 'No bucket' })).toBeInTheDocument();
  expect(
    await screen.findByText(/Saved, but the file was not changed: File storage is not set up/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('img')).toBeNull();
});

test('editing can remove the current file', async () => {
  const { sent } = fakeApi([record({ id: 1, title: 'Has file', fileType: 'image/png' })]);
  open();
  expect(await screen.findByRole('img', { name: 'Certificate of Has file' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Has file' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Remove the current file' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('img')).toBeNull());
  expect(sent.some((call) => call.method === 'DELETE' && call.path.endsWith('/1/file'))).toBe(true);
});

test('closing a changed form asks first, and a clean one closes at once (#412)', async () => {
  fakeApi([react]);
  open();
  const editButton = await screen.findByRole('button', { name: 'Edit Complete React' });
  fireEvent.click(editButton);
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  fireEvent.click(editButton);
  const title = within(await screen.findByRole('dialog')).getByLabelText('Title');
  fireEvent.change(title, { target: { value: 'Half typed' } });
  fireEvent.keyDown(title, { key: 'Escape' });
  const question = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
  fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(question).not.toBeInTheDocument());
  expect(title).toHaveValue('Half typed');

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(editButton).toHaveFocus());
  expect(screen.getByText('Complete React')).toBeInTheDocument();
});
