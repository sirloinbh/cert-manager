# #457 Update flagged development packages

- Issue: [#457](https://github.com/sirloinbh/cert-manager/issues/457)
- Branch: `chore/457-update-dev-packages`

## Changes — 2026-12-30

| Package                            | Before | After |
| ---------------------------------- | ------ | ----- |
| parse5                             | 8.0.1  | 8.1.1 |
| entities (needed by parse5 8.1.1)  | 8.1.0  | 9.0.0 |
| semver (two copies under `@babel`) | 6.3.1  | 6.3.2 |

- `package-lock.json` only. `package.json` is unchanged. minimatch is already 11.0.19 here.
- The owner said yes to exactly these versions on 2026-12-30. The answer is recorded on the issue.
- All of them are development packages. The deployed app does not contain them, and no app code changed.

## Verification

- Lockfile diff: only the entries in the table changed. `npm install --package-lock-only --ignore-scripts` afterwards left the file unchanged, so npm needs no other package to move.
- `npm audit --package-lock-only`: 0 findings.
- `npm run check` was not run in full locally because the PC is short of memory. The PR's CI runs it.
