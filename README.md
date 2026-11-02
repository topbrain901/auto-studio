# Rorex

Rorex is a job-search workspace for tracking tailored resumes and applications. It combines a React dashboard with an Express API and PostgreSQL database, and can receive resume-download events from a browser extension through scoped API tokens.

## Features

### Accounts and authentication

- **Registration and sign-in** — Users can create an account with an email, password, and optional display name, then sign in through the web application.
- **Automatic administrator assignment** — The first account created in an empty database becomes the administrator; later accounts receive the standard user role.
- **Secure sessions** — Short-lived JWT access tokens are paired with rotating refresh tokens stored in HTTP-only cookies. Logging out revokes the current refresh token.
- **User isolation** — Applications, files, filters, calendar events, board stages, validation results, and extension tokens are scoped to the authenticated user.
- **Administrative secret rotation** — The API provides an administrator-only operation for rotating access-token or refresh-token signing secrets.

### Dashboard and analytics

- **Job-search overview** — The dashboard summarizes roles tracked today, this week, this month, and across the full history.
- **Application pipeline metrics** — Status totals show how many applications are tailored, applied, screening, in HR or technical rounds, final, offered, rejected, ghosted, or withdrawn.
- **Activity charts** — Switch between a 30-day daily view and a 12-week weekly view, including totals, averages, and peak activity.
- **Recent activity** — The latest tracked roles appear with company, title, status, and relative date.
- **Search snapshot** — See active interviews, offers, recruiter-contact coverage, strongest activity day, and total tracked roles.
- **Company and role rankings** — Identify the companies and job titles that appear most often in the application history.

### Resume and application history

- **Automatic extension capture** — The extension API can receive job URLs, descriptions, company and role names, recruiter details, keywords, generated filenames, files, screenshots, and timestamps.
- **Manual entry** — Applications can also be created without the extension, with company, title, status, applied date, job URL, recruiter details, notes, job description, and an optional DOCX file.
- **Editing and deletion** — Update application details and status or permanently delete a history record and its related interview events.
- **Full-text filtering** — Search across application data and narrow results by company, title, keyword, status, recruiter phone availability, and date range.
- **Sorting and pagination** — Sort by newest, oldest, company, or title and select a page size suited to small or large histories.
- **Saved filters** — Store useful search configurations and reapply them from the history page. The API also supports renaming and deleting saved filters.
- **Status workflow** — Track each role through `TAILORED`, `APPLIED`, `SCREENING`, `HR_CALL`, `TECHNICAL`, `FINAL`, `OFFER`, `REJECTED`, `GHOSTED`, or `WITHDRAWN`.
- **Application detail view** — Inspect the job description, source event, captured keywords, applied date, status-change date, file metadata, and original job URL.
- **Recruiter CRM fields** — Store and update recruiter name, email, phone number, and free-form application notes.
- **Duplicate protection** — Extension events use idempotency keys and company-aware checks to avoid unintentionally storing the same event more than once.

### Resume files and visual records

- **File storage** — Keep the generated DOCX or PDF with its application record so it can be retrieved later.
- **In-browser preview** — Render DOCX files in the application and display PDFs in an embedded viewer.
- **File download** — Download the stored resume using its original filename and content type.
- **Screenshots** — Store and retrieve job-description and resume screenshots captured by the extension.
- **File metadata** — Display the stored file type, size, and storage timestamp.

### Progress board

- **Kanban workflow** — View applications in columns and drag cards between progress stages.
- **Built-in stages** — Every account receives stages corresponding to the standard application statuses.
- **Custom stages** — Add, rename, and delete custom workflow steps for processes such as assessments or reference checks.
- **Automatic status synchronization** — Moving a card into a built-in stage updates the application's status.
- **Per-stage search** — Search the applications inside an individual board column.
- **Incremental loading** — Long columns load additional cards as the user scrolls.
- **Event-aware cards** — Interview and follow-up events are shown directly on application cards and can be opened for editing.

### Calendar and interview tracking

- **Month, week, and day views** — Review scheduled application activity at different levels of detail.
- **Create events visually** — Select a date or time range in the calendar, use the add-event action, or add an event directly from a board stage.
- **Application-linked events** — Every calendar entry belongs to an application and displays the related company and role.
- **Interview details** — Record a title, interview round, outcome, start and end time, all-day state, time zone, location, and notes.
- **Round and outcome tracking** — Categorize rounds as screening, HR, technical, final, or other, with pending, passed, failed, or cancelled outcomes.
- **Event management** — Create, edit, and delete events from the calendar, progress board, or application detail view.
- **Board integration** — Events created from a progress stage can place the related application into that target stage.

### Browser-extension integration

- **Scoped API tokens** — Generate named tokens for browser extensions without exposing the user's web password.
- **One-time token display** — A newly generated token is shown once, while only a hash and safe prefix are retained by the server.
- **Token management** — Review creation and last-used dates and revoke individual extension tokens at any time.
- **Resume-download synchronization** — Extension clients can create or update application records when a tailored resume is downloaded or regenerated.
- **Application-submission synchronization** — Mark a captured role as applied when an extension detects a submitted application.
- **Company history lookup** — Query prior applications by company so the extension can warn about duplicates or show existing activity.
- **Company search** — Search the user's tracked companies and return matching roles and application details.
- **Company validation cache** — Store extension-generated company validation results, including validity, confidence, domain, source, reason, and supporting details.
- **Applied-job filtering** — Submit scraped job listings and remove companies that already have an applied-or-later record in the user's history.

### Reliability and operations

- **Shared validation contracts** — Frontend and backend use the same Zod schemas and TypeScript data types for consistent payload validation.
- **Database migrations** — Prisma migrations version the PostgreSQL schema for local development and production deployment.
- **Health endpoints** — `/health` reports API process health and `/ready` verifies that PostgreSQL is reachable.
- **Graceful shutdown** — The API closes its HTTP server and database connection cleanly on termination signals.
- **Security middleware** — Helmet configures HTTP security headers, passwords are hashed with bcrypt, and protected routes enforce web or extension authentication.
- **Production deployment configuration** — The repository includes Render, Vercel, and Neon deployment guidance and validates secure production environment settings.

## Tech stack

- React 19, React Router, Vite, and TypeScript
- Express 5 and Zod
- PostgreSQL and Prisma
- Vitest
- npm workspaces

## Repository layout

```text
backend/          Express API, Prisma schema, migrations, and seed
frontend/         React single-page application
packages/shared/  Shared schemas, DTOs, and TypeScript types
infra/            Local PostgreSQL Docker Compose configuration
```

## Prerequisites

- Node.js 22.12 or newer in the Node 22 release line
- npm
- PostgreSQL 16, or Docker with Docker Compose

## Local setup

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Create the local environment file:

   ```bash
   cp .env.example .env
   ```

   On Windows PowerShell, use:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Start PostgreSQL:

   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```

   The supplied environment example already points to this database. If you use an existing PostgreSQL instance, update `DATABASE_URL` and `DIRECT_URL` in `.env`.

4. Generate the Prisma client and apply migrations:

   ```bash
   npm run db:generate
   npm run db:migrate
   ```

5. Optionally seed a local administrator:

   ```bash
   npm run db:seed
   ```

   The development seed creates:

   - Email: `admin@rorex.local`
   - Password: `ChangeMe123!`

   These credentials are only for local development. Do not run the seed in production.

6. Start the API and web app:

   ```bash
   npm run dev
   ```

Open:

- Web app: http://localhost:3000
- API: http://localhost:4001
- Health check: http://localhost:4001/health
- Database readiness: http://localhost:4001/ready

You can also register a new account from the web app. The first registered user in an empty database becomes an administrator.

## Environment variables

Copy `.env.example` to `.env` and adjust these values as needed:

- `NODE_ENV` — `development`, `test`, or `production`
- `DATABASE_URL` — PostgreSQL runtime connection string
- `DIRECT_URL` — direct PostgreSQL connection used by Prisma migrations
- `API_HOST` — API bind address; defaults to `0.0.0.0`
- `API_PORT` — API port; defaults to `4001`
- `JWT_ACCESS_SECRET` — access-token signing secret, at least 16 characters
- `JWT_REFRESH_SECRET` — refresh-token signing secret, at least 16 characters
- `ACCESS_TOKEN_TTL` — access-token lifetime, such as `15m`
- `REFRESH_TOKEN_TTL_DAYS` — refresh-token lifetime in days
- `VITE_API_URL` — API origin used by the frontend

Production database URLs must use `sslmode=require`, and production frontend builds require a public HTTPS `VITE_API_URL`.

## Browser-extension integration

After signing in:

1. Open **Extension** in the dashboard.
2. Generate an extension token.
3. Copy the token when it is shown; it cannot be displayed again.
4. Configure the browser extension with the API URL and token.

Tokens can be reviewed and revoked independently from the same page.

## Available commands

- `npm run dev` — build shared types, then run the API and frontend in watch mode
- `npm run build` — build all workspaces
- `npm run build:api` — generate Prisma artifacts and build the API
- `npm run build:web` — build the shared package and frontend
- `npm run start` — start the compiled API
- `npm run lint` — run workspace TypeScript lint checks
- `npm run typecheck` — type-check all workspaces
- `npm test` — run all workspace tests
- `npm run db:generate` — generate the Prisma client
- `npm run db:migrate` — apply migrations in development
- `npm run db:migrate:deploy` — apply committed migrations in production
- `npm run db:seed` — create local development seed data

## Production deployment

The included deployment configuration targets:

- Vercel for the frontend
- Render for the API
- Neon for PostgreSQL

See [DEPLOYMENT.md](./DEPLOYMENT.md) for setup instructions, required secrets, cookie considerations, and the release checklist.

## Notes

- Keep `.env` files and generated secrets out of version control.
- Resume files and screenshots are stored in PostgreSQL, so account for their size when planning database storage.
- Run `prisma migrate deploy`, not `prisma migrate dev`, against production databases.
