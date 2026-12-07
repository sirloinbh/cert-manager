# #284 Frontend app code under the strictest tsconfig preset (part 2)

The one app-owned frontend error under `@sirloinbh/tsconfig/strictest.json` is fixed: `certifications.test.tsx` took `getAllByRole(...)[0]` unchecked; it uses `must(...)` now. No behavior changes.

## Not done

- The tsconfig switch itself (`strictestTsconfig: true` for cert-manager in `registry/projects.json`) follows in project-standards, then a sync PR extends the preset.
