# #395: project instructions and skills that described the old app

Issue: [#395](https://github.com/sirloinbh/cert-manager/issues/395)

## Purpose

The project instructions and skills still said that Vitest and Playwright are not adopted, that there is no login, and that deploy repositories are synced by subtree. An agent that follows them skips tests or works against rules that no longer hold.

## Changes

- The deploy sentence was already corrected by [#429](429-merge-deploys.md), so nothing changed there.
- `AGENTS.project.md`: says the app has a sign-in, and that this replaces the "no login" sentence in `AGENTS.md`. That file is managed centrally and cannot be edited here; `AGENTS.project.md` wins where they differ.
- `skills/cert-manager-testing`: names the test tools in use and where their tests are.
- `skills/cert-manager-foundation`: the shared sign-in, the design tokens in `frontend/src/index.css`, and `docs/project-setup.md` as a historical document.
- `skills/cert-manager-implementation`: no mention of a subtree script, which does not exist.
- `docs/project-setup.md`: a note at the top that it is a historical handoff document.
- `backend/README.md`, `frontend/README.md`: one accurate line each. `docs/next-steps/README.md`: no sub-repositories.

## Verification

- `node scripts/claude-skills.mjs`: `.claude/skills` matches `skills/`.
- `node .standards/check.mjs`: passed. Prettier on the changed files: pass.
- The files that the new links point to exist.
- No app tests: only instructions and docs changed.

## Limits

- The "no login" sentence in `AGENTS.md` comes from the central repository `sirloinbh/project-standards` and has to be corrected there.
