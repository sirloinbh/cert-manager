import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { DataExport, DataImport } from './data-transfer';
import { exportApi, importApi } from './data-transfer-data';
import { createQueryClient } from './lib/query';
import { queryKeys } from './query-keys';
import { fakeRoutes, reply } from './test/fake-routes';
import { must } from './test/must';
import { useData } from './use-data';

describe('export', () => {
  const downloaded: { name: string; text: string }[] = [];
  beforeEach(() => {
    downloaded.length = 0;
    const create = vi.fn((blob: Blob) => {
      void blob.text().then((text) => downloaded.push({ name: '', text }));
      return 'blob:backup';
    });
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  test('downloads the backup and says how many files it carries', async () => {
    const backup = { version: 2, tables: {}, files: { included: 2, missing: [] } };
    fakeRoutes([['GET', '/api/data-transfer/export', () => reply(200, backup)]]);
    render(<DataExport />);
    fireEvent.click(screen.getByRole('button', { name: 'Export data (JSON)' }));
    expect(await screen.findByText('Backup downloaded. 2 files included.')).toBeTruthy();
    await waitFor(() => expect(downloaded).toHaveLength(1));
    expect(JSON.parse(must(downloaded[0]).text)).toEqual(backup);
  });

  test('lists the files that could not be included', async () => {
    const files = {
      included: 1,
      missing: [{ id: 2, title: 'Docker', reason: 'The file is not in storage' }],
    };
    fakeRoutes([['GET', '/api/data-transfer/export', () => reply(200, { version: 2, files })]]);
    render(<DataExport />);
    fireEvent.click(screen.getByRole('button', { name: 'Export data (JSON)' }));
    expect(
      await screen.findByText(
        'Backup downloaded. 1 file included. Could not include 1 file: "Docker" (The file is not in storage).',
      ),
    ).toBeTruthy();
  });

  test('a failed export shows the reason and downloads nothing', async () => {
    fakeRoutes([['GET', '/api/data-transfer/export', () => reply(500, { error: 'Server error' })]]);
    render(<DataExport />);
    fireEvent.click(screen.getByRole('button', { name: 'Export data (JSON)' }));
    expect(await screen.findByText('Server error')).toBeTruthy();
    expect(downloaded).toHaveLength(0);
  });
});

// #391 A big backup takes longer than the 30 seconds every other request gets.
test.each([
  ['export', () => exportApi.read()],
  ['import', () => importApi.merge({ version: 2, tables: {} })],
])('the %s request is not cancelled while the server is still working', (_name, send) => {
  vi.useFakeTimers();
  try {
    const fetched = vi.fn((_path: string, _init: RequestInit) => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetched);
    void send();
    vi.advanceTimersByTime(10 * 60_000);
    expect(must(must(fetched.mock.calls[0])[1].signal).aborted).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test('there is one CSV link for each included table', () => {
  render(<DataExport />);
  const links = screen.getAllByRole('link', { name: /\(CSV\)$/ });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/api/data-transfer/export/certifications',
    '/api/data-transfer/export/examAttempts',
    '/api/data-transfer/export/studyStages',
    '/api/data-transfer/export/studyTasks',
    '/api/data-transfer/export/userActions',
    '/api/data-transfer/export/courseCertificates',
  ]);
});

describe('import', () => {
  const backup = {
    version: 1,
    tables: { certifications: [{ id: 1 }, { id: 2 }], examAttempts: [], userActions: [{ id: 1 }] },
  };
  const result = {
    certifications: { added: 1, skipped: 1 },
    examAttempts: { added: 0, skipped: 0 },
    studyStages: { added: 0, skipped: 0 },
    studyTasks: { added: 0, skipped: 0 },
    userActions: { added: 1, skipped: 0 },
  };

  // `beside` is another screen that shares the query cache with the card.
  const renderImport = (beside?: ReactNode) =>
    render(
      <QueryClientProvider client={createQueryClient()}>
        {beside}
        <DataImport />
      </QueryClientProvider>,
    );

  const pick = (content: string, name = 'backup.json') => {
    const input = screen.getByLabelText('Export file');
    // jsdom's File has no text(), so the one the component calls is supplied.
    const file = new File([content], name, { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
    fireEvent.change(input, { target: { files: [file] } });
  };

  test('asks before it sends anything and says what will change', async () => {
    const { sent } = fakeRoutes([
      ['POST', '/api/data-transfer/import', () => reply(200, { result })],
    ]);
    renderImport();
    pick(JSON.stringify(backup));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/'backup.json' has 3 rows/)).toBeTruthy();
    expect(within(dialog).getByText(/skipped/)).toBeTruthy();
    // Nothing has been sent while the question is open.
    expect(sent).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Added 2 rows, skipped 1 that already existed.')).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(must(sent[0]).body).toEqual(backup);
  });

  test('says how many files were restored and which could not be', async () => {
    const files = {
      restored: 1,
      failed: [{ title: 'Docker', reason: 'File storage is not set up' }],
    };
    fakeRoutes([
      ['POST', '/api/data-transfer/import', () => reply(200, { result: { ...result, files } })],
    ]);
    renderImport();
    const withFiles = {
      ...backup,
      tables: { ...backup.tables, courseCertificates: [{ file: 'AAAA' }] },
    };
    pick(JSON.stringify(withFiles));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/1 uploaded file, restored where a course certificate has none/),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(
      await screen.findByText(
        'Added 2 rows, skipped 1 that already existed. 1 file restored. Could not restore 1 file: "Docker" (File storage is not set up).',
      ),
    ).toBeTruthy();
  });

  test('counts the course certificate rows in the question and in the result', async () => {
    const counts = { ...result, courseCertificates: { added: 2, skipped: 1 } };
    fakeRoutes([['POST', '/api/data-transfer/import', () => reply(200, { result: counts })]]);
    renderImport();
    const tables = { courseCertificates: [{ id: 1 }, { id: 2 }, { id: 3 }] };
    pick(JSON.stringify({ version: 2, tables }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/'backup.json' has 3 rows/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Added 4 rows, skipped 2 that already existed.')).toBeTruthy();
  });

  // The server may have finished an import whose answer was lost, so an error refreshes the lists as well.
  test.each([
    ['a finished import', () => reply(200, { result }), /Added 2 rows/],
    ['an import that failed', () => reply(504, { error: 'No answer' }), 'No answer'],
  ])('%s loads the lists on screen again', async (_name, answer, message) => {
    let names = ['Before'];
    const load = vi.fn(() => Promise.resolve(names));
    function Goals() {
      const goals = useData(queryKeys.goals, load);
      return <p>{goals.state === 'ok' ? goals.data.join(', ') : 'Loading'}</p>;
    }
    fakeRoutes([['POST', '/api/data-transfer/import', answer]]);
    renderImport(<Goals />);
    expect(await screen.findByText('Before')).toBeTruthy();
    pick(JSON.stringify(backup));
    const dialog = await screen.findByRole('dialog');
    names = ['Before', 'Restored'];
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(await screen.findByText('Before, Restored')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  test('says what happened to the Level plan and results', async () => {
    const level = { restored: false, deleted: 0, added: {} };
    fakeRoutes([
      ['POST', '/api/data-transfer/import', () => reply(200, { result: { ...result, level } })],
    ]);
    renderImport();
    pick(JSON.stringify(backup));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(
      await screen.findByText(
        'Added 2 rows, skipped 1 that already existed. Level plan and results: kept the existing plan.',
      ),
    ).toBeTruthy();
  });

  test('cancelling sends nothing', async () => {
    const { sent } = fakeRoutes([]);
    renderImport();
    pick(JSON.stringify(backup));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveLength(0);
  });

  test('a file that is not JSON is refused before any question or request', async () => {
    const { sent } = fakeRoutes([]);
    renderImport();
    pick('not json');
    expect(await screen.findByText(/This is not a JSON file/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toHaveLength(0);
  });

  test("the server's reason is shown when it refuses the file", async () => {
    fakeRoutes([
      [
        'POST',
        '/api/data-transfer/import',
        () =>
          reply(400, { error: 'This file has an unsupported version; this app reads version 1' }),
      ],
    ]);
    renderImport();
    pick(JSON.stringify({ version: 9, tables: {} }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Import' }),
    );
    expect(await screen.findByText(/unsupported version/)).toBeTruthy();
  });
});
