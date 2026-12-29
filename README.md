# Cert Manager

A personal service for managing certifications, exam dates and study records. There is one user (me); sign-in is the shared owner-only sign-in.

## What and why

Certifications are scattered over exam sites, e-mails and notes: which goal I am working on, when the next exam is, what a score means on that exam's grade scale, and when a certificate expires. Cert Manager keeps one record of the goals, the exam attempts, the study plans and the expiry dates, and shows what to look at today. The app does not judge a result; I enter it and the app compares it with the target.

## Screenshots

Screenshots arrive with the screenshot work in [project-standards#1304](https://github.com/sirloinbh/project-standards/issues/1304).

## Demo

The app runs at `cert-manager.<root domain>` behind the shared owner-only sign-in, so there is no public demo. To try it, follow [Run](#run).

## Features

- **Certifications:** goals with a status, a target exam date and a target score or grade, using the grade scale of each exam.
- **Exam attempts and acquisitions:** results, scores and expiry dates, with "expiring soon" shown 90 days before a certificate expires. The app asks before it marks a goal as passed.
- **Study plans:** stages and tasks per certification, a weekly view and a 12-week view, and the study pace.
- **Course certificates:** completion certificates with their original files.
- **Today and alerts:** what to do today, and things to do outside the app with a reminder date and a link.
- **Dashboard and level:** a summary of the nearest exams and tasks, and a goal level page with sub-goals.
- **Search and backup:** search across the certification goals, course certificates, study stages and study tasks, and a JSON download and restore of all data.
- **Read tools for shared-ai:** the certifications and today's summary can be asked about through the shared AI service.

## Architecture

```text
browser (React + Vite + TypeScript)
   |  /api (JSON)
Express + Zod  --  pg  -->  PostgreSQL 17
   |                         (migrations in database/migrations)
   +--> shared-auth (owner-only sign-in)
   +--> S3 (course certificate files)
   +--> shared-ai (read tools)
```

- `frontend/`: React 19, Vite and Tailwind, with the shared design system.
- `backend/`: Express 5 with Zod validation and plain SQL through `pg`.
- `database/`: forward-only SQL migrations.
- Authentication comes from [shared-auth](https://github.com/sirloinbh/shared-auth); the read tools go through [shared-ai](https://github.com/sirloinbh/shared-ai).

## Technical highlights

- **One sign-in for every API path.** Every `/api` path except `/api/health` needs a session from the shared sign-in: 401 without one, and 503 when the sign-in service cannot be reached.
- **The user decides, the app compares.** Pass or fail is entered by me, never inferred; the app only shows whether the target score or grade is reached, using one list of grade scales that the screens read from the API.
- **API contract.** `docs/openapi.json` is generated from the backend's operations, so the documented API follows the code.

## Run

Both ways need a `.env` and the shared packages from GitHub Packages, so set `NODE_AUTH_TOKEN` to a GitHub token with `read:packages` in the terminal first.

```powershell
Copy-Item .env.example .env   # then change the password, in both places
npm ci
docker compose up -d --wait db
npm run db:migrate            # the images do not apply migrations
```

### For development, without the sign-in

Uncomment `AUTH_DISABLED=1` in `.env`, then:

```powershell
npm run dev
```

Open http://localhost:5206 . The API listens on this computer only.

### The containers, with the sign-in

Compose always turns the sign-in on. Before the first start:

- Set `OWNER_USER_ID` in `.env` to the owner's shared-auth user id. Without it the API container stops with "OWNER_USER_ID is required", and the web container never starts.
- Create the two networks the app shares with other services, unless [shared-auth](https://github.com/sirloinbh/shared-auth) and [shared-ai](https://github.com/sirloinbh/shared-ai) already did: `docker network create shared-auth` and `docker network create shared-ai`.

```powershell
docker compose up --build -d
```

Open http://localhost:8106 . The pages load, but every `/api` call except the health check needs a session from a running shared-auth.

Data is stored in the `cert-manager-data` volume; `docker compose down -v` deletes it. Node versions, the command table, ports and the repo layout are in [CONTRIBUTING.md](CONTRIBUTING.md).
