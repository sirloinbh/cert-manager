# App code compiles under the strictest TypeScript flags (project-standards#284)

Purpose: make the app-owned code pass `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch` and `noPropertyAccessFromIndexSignature`, so the strictest preset can be adopted once the tsconfig files can be changed. No runtime behavior changes.

| Area                  | Change                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Index-signature reads | `process.env.X`, `body.name` and similar reads now use `['X']` (about 200 places).                                                                           |
| Indexed access        | Real checks instead of `!`: `onlyRow(rows)` in `backend/src/data/rows.ts`, `inserted()` in `data-transfer-import.ts`, a seven-day check in `plan-weeks.tsx`. |
| Optional properties   | `                                                                                                                                                            | undefined` only where undefined is meant (`createApp`options,`AttemptInput.expiresOn`, `FakeRequest.body`); otherwise the key is left out (`headers`, `className`, `onRetry`, `body`). |
| Tests                 | `must(value)` helpers in `backend/test/must.ts` and `frontend/src/test/must.ts` replace unchecked `[0]` reads.                                               |

Not in this PR:

- The strictest preset is not extended in the tsconfig files yet; they are centrally managed (`.standards/manifest.json`).
- Errors inside managed files remain, and a few app lines depend on managed types: `src/ai-tools.ts` (`defineTool` types), `src/app.ts` (`meHandler`), `src/server.ts` (`sharedAuth()`), `test/sign-in.test.ts` (auth-client handler type).
