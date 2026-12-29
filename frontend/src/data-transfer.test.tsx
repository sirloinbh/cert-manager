import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { DataExport, DataImport } from './data-transfer';
import { exportApi, importApi } from './data-transfer-data';
import { fakeRoutes, reply } from './test/fake-routes';
import { must } from './test/must';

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
    render(<DataImport />);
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
    render(<DataImport />);
    const withFiles = {
      ...backup,
      tables: { ...backup.tables, courseCertificates: [{ file: 'AAAA' }] },
    };
    pick(JSON.stringify(withFiles));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/1 uploaded file is restored/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(
      await screen.findByText(
        'Added 2 rows, skipped 1 that already existed. 1 file restored. Could not restore 1 file: "Docker" (File storage is not set up).',
      ),
    ).toBeTruthy();
  });

  test('says what happened to the Level plan and results', async () => {
    const level = { restored: false, deleted: 0, added: {} };
    fakeRoutes([
      ['POST', '/api/data-transfer/import', () => reply(200, { result: { ...result, level } })],
    ]);
    render(<DataImport />);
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
    render(<DataImport />);
    pick(JSON.stringify(backup));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveLength(0);
  });

  test('a file that is not JSON is refused before any question or request', async () => {
    const { sent } = fakeRoutes([]);
    render(<DataImport />);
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
    render(<DataImport />);
    pick(JSON.stringify({ version: 9, tables: {} }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Import' }),
    );
    expect(await screen.findByText(/unsupported version/)).toBeTruthy();
  });
});
