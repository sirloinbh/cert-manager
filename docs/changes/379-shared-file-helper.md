# Use the shared upload and CSV helper (#379)

## What changed

- The CSV exports escape cells with `csvCell` from `backend/src/standard/files.ts`. A negative number is now written without an apostrophe.
- Certificate files, uploaded or restored from an export file, are checked by content with `checkUpload`. A PNG must start with the whole 8-byte signature. The accepted types and the 5 MB limit are unchanged.

## Tests

The course certificate and data transfer tests; their sample PNGs carry the whole signature.
