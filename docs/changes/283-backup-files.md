# #283 Course certificate files in the data backup

Part of #277.

## Purpose

The JSON export left out the uploaded certificate files (PNG, JPEG, PDF), so a restore returned records with no file. The backup now carries them.

## Changes

- Export format version 2 (`exportVersion`); the import still reads version 1 (`readableVersions`).
- `courseCertificates` rows carry `fileType` and `file` (base64) in the JSON. The storage key is never exported. The CSV gets a `fileType` column and no file.
- The JSON also has `files: { included, missing[] }`. A file that is not in storage, cannot be read, or would push the files past 40 MB in total is left out and listed with its reason; the export itself does not fail. Without storage configured every file is listed as missing.
- Import checks each file with the rules of the upload route (type, magic bytes, 5 MB), then puts it into storage under a new key for each newly added certificate. A certificate that already exists is skipped as before, and so is its file. The result has `files: { restored, failed[] }`; a file that cannot be stored does not stop the import. If the import fails and rolls back, the keys already written are deleted.
- The import body limit is 64 MB (was 16 MB), because 40 MB of files is about 54 MB of base64.
- Settings: "Export data (JSON)" is now a button that fetches the file, downloads it and shows "N files included" with any left-out files; the import confirmation and result mention the files.
- `docs/openapi.json` regenerated.

## Verification

See the PR.

## Limits

- A backup with more than 40 MB of files leaves the rest out (listed); a second export after removing some would be needed to carry them. Storing the files in a ZIP would remove the limit but changes the restore format; not done here.
- The export reads the files into memory, one at a time, and builds one JSON string.
