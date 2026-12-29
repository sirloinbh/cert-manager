# #418: README Run steps that start the app

Issue: [#418](https://github.com/sirloinbh/cert-manager/issues/418)

## Purpose

Following the README could not start the app. Compose always turns the sign-in on, and the API then stops without `OWNER_USER_ID`, which no setup file named. The external networks, the package token and the migrations were not mentioned either.

## Changes

- `README.md`: the common steps (token, `.env`, database, migrations), then development without the sign-in and the containers with it. The sentence that compose runs without the sign-in is gone.
- `.env.example`: `OWNER_USER_ID`, `ME_SUMMARY_TOKEN` and a commented `AUTH_DISABLED=1`, and a corrected comment on `AUTH_INTERNAL_URL`.
- `backend/test/env-example.test.ts`: every variable that compose gives to the api container must be named in `.env.example`.

## Verification

- `env-example.test.ts`: passed. It fails without the new lines, naming `OWNER_USER_ID` and `ME_SUMMARY_TOKEN`.
- The startup rules were checked in `compose.yaml`, `backend/src/server.ts`, `backend/src/user-scope.ts` and `backend/src/standard/auth.ts`.
- `node .standards/check.mjs`, ESLint, Prettier and the backend type check: pass.
- The steps were not run from a clean checkout: this PC has no Docker.

## Limits

- `ME_SUMMARY_TOKEN` has no `@ssm=` tag, so a deploy still does not read it from SSM. The parameter name is the owner's decision ([#399](https://github.com/sirloinbh/cert-manager/issues/399)).
