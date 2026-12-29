# Say that a merge to main deploys to production (#429)

Issue: [#429](https://github.com/sirloinbh/cert-manager/issues/429)

## Problem

`AGENTS.project.md` and the implementation skill said that a merge to `main` is not connected to automatic deploy. It is: `deploy/autodeploy.sh` deploys the newest commit of `main` once its CI passed. An agent that trusted the old text could merge without the deploy check.

## Changes

- `AGENTS.project.md` and `skills/cert-manager-implementation/SKILL.md` (with its `.claude/skills` copy): a merge deploys; what the server needs must be there before the merge; after it, the deployed commit and the health are checked with `/api/health`, which names the running commit.
- `docs/next-steps/README.md` and `docs/project-setup.md`: only manual deploys need a separate request, and deploys are no longer called "not connected".

## Verification

- On 2026-12-29 `cert-autodeploy.timer` was active on the server and `https://cert-manager.daysofme.com/api/health` answered 200.
- The commands and results are in the pull request. No app tests: only instructions changed.
