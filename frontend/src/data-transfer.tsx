import { type ChangeEvent, useRef, useState } from 'react';

import { downloadBlob } from './components/file-field/download-blob';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Notice } from './components/ui/notice';
import {
  exportApi,
  exportCsvPath,
  exportFilesSummary,
  exportTables,
  fileCount,
  importApi,
  importSummary,
  rowCount,
} from './data-transfer-data';
import { DownloadIcon, UploadIcon } from './lib/icons';
import { useNotice } from './lib/use-notice';
import { queryKeys } from './query-keys';
import { useWrite } from './use-data';

// The backup card on the Settings page (#210). The CSV buttons are links to the API: the server answers with a
// download header, so the browser saves the file and the signed-in session cookie goes along. The JSON file is
// fetched here instead (#283), so the card can say how many uploaded files it carries and which ones it could not.
export function DataExport() {
  const { notice, status, error, clear } = useNotice();
  const [busy, setBusy] = useState(false);

  const exportJson = async () => {
    if (busy) return;
    setBusy(true);
    clear();
    try {
      const file = await exportApi.read();
      const day = new Date().toISOString().slice(0, 10);
      downloadBlob(`cert-manager-${day}.json`, 'application/json', JSON.stringify(file));
      status(`Backup downloaded. ${exportFilesSummary(file.files)}`);
    } catch (cause) {
      error(cause, 'Could not export the data');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Export data</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Button
            className="self-start"
            aria-disabled={busy || undefined}
            onClick={() => void exportJson()}
          >
            <DownloadIcon aria-hidden="true" />
            Export data (JSON)
          </Button>
          <Notice notice={notice} />
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-body font-medium">Spreadsheet files (CSV)</h3>
          <ul className="flex flex-wrap gap-2">
            {exportTables.map((table) => (
              <li key={table.name}>
                <Button asChild variant="outline" size="sm">
                  <a href={exportCsvPath(table.name)} download>
                    {table.label} (CSV)
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

// The restore card on the Settings page (#211). A file is read here and checked for JSON, the confirmation says
// what will change, and only then is it sent. The server checks the whole file again and a bad file changes nothing.
export function DataImport() {
  const input = useRef<HTMLInputElement>(null);
  const { notice, status, error, clear } = useNotice();
  const [chosen, setChosen] = useState<
    { name: string; file: unknown; rows: number; files: number } | undefined
  >(undefined);

  // Refreshed after an error too: the answer can be lost while the server still finishes the import (#392).
  const merge = useWrite(importApi.merge, { invalidate: [queryKeys.all] });

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    // Choosing the same file again must fire a change, so the input is emptied after reading.
    event.target.value = '';
    if (!picked) return;
    clear();
    try {
      const file: unknown = JSON.parse(await picked.text());
      setChosen({ name: picked.name, file, rows: rowCount(file), files: fileCount(file) });
    } catch {
      error('This is not a JSON file. Choose a file saved with "Export data (JSON)".');
    }
  };

  const restore = async () => {
    if (!chosen) return;
    try {
      const { result } = await merge.mutateAsync(chosen.file);
      status(importSummary(result));
      setChosen(undefined);
    } catch (cause) {
      error(cause, 'Could not import the file');
      setChosen(undefined);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import data</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-label="Export file"
          onChange={(event) => void choose(event)}
        />
        <Button variant="outline" className="self-start" onClick={() => input.current?.click()}>
          <UploadIcon aria-hidden="true" />
          Choose a file to import
        </Button>
        <Notice notice={notice} />
        <ConfirmDialog
          open={chosen !== undefined}
          onOpenChange={(open) => !open && setChosen(undefined)}
          destructive={false}
          title="Import this file?"
          description={
            <span className="wrap-anywhere">
              {`'${chosen?.name ?? ''}' has ${chosen?.rows ?? 0} ${chosen?.rows === 1 ? 'row' : 'rows'}. Rows that are not in the app yet are added; rows that already exist are skipped. Nothing is changed or deleted.${chosen?.files ? ` ${chosen.files} uploaded ${chosen.files === 1 ? 'file is' : 'files are'} restored with the course certificates that are added.` : ''}`}
            </span>
          }
          confirmLabel="Import"
          returnFocusRef={input}
          onConfirm={restore}
        />
      </CardContent>
    </Card>
  );
}
