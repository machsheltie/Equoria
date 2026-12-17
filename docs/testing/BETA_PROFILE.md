# Playwright Beta Profiles

**Status:** Active operational reference

**Updated:** 2026-11-20

Equoria has two Playwright server profiles. They share real authentication,
CSRF, ownership, and database behavior, but they serve different test lanes and
have different rate-limit expectations.

## Profile contract

| Profile                   | Entry point                                                                 | Test scope                                               | Rate-limit posture               |
| ------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------- |
| `NODE_ENV=beta`           | `npm run test:e2e` via `playwright.config.ts`                               | Broad Playwright suite, excluding `tests/e2e/readiness/` | In-memory limiters, per process. |
| `NODE_ENV=beta-readiness` | `npm run test:e2e:beta-readiness` via `playwright.beta-readiness.config.ts` | Dedicated readiness suite only                           | In-memory limiters, per process. |

Neither profile is `NODE_ENV=test`. Both are intended to exercise the real
browser-to-frontend-to-backend path without auth, CSRF, ownership, route, or
rate-limit bypass headers.

The complete readiness signoff is broader than the readiness Playwright suite:

```bash
bash scripts/check-beta-readiness.sh
```

That script runs the current doctrine and readiness gates. Passing one
Playwright command alone is not a beta-readiness signoff.

## Environment precedence

Do not infer configuration from a template or this document. The live loaders
are `playwright.config.ts`, `playwright.beta-readiness.config.ts`, and
`backend/config/config.mjs`.

Current precedence is:

1. Variables already present in the shell or CI environment are inherited by
   Playwright and are not overwritten by the normal `dotenv` calls.
2. Both Playwright configs load the ignored `backend/.env.test` into the
   Playwright process when present.
3. The backend child process starts with the selected `NODE_ENV`:
   - `beta` loads ignored `backend/env.beta`, falling back to
     `backend/env.test` only when `env.beta` is absent;
   - `beta-readiness` loads ignored `backend/env.beta-readiness`.
4. Both Playwright configs refuse to load unless the resulting `DATABASE_URL`
   is a local test database (`tests/e2e/helpers/e2eTestStack.mjs`, the
   backend test guard's rules), and a `beta` or `beta-readiness` server
   refuses the database `backend/.env` (the local game) names
   (`backend/utils/testProfileDatabasePolicy.mjs`, Equoria-8w3ax.2).
5. Neither config reuses a running backend. The broad suite's backend listens
   on 3101 locally and 3001 in CI (`EQUORIA_BACKEND_PORT` overrides), and its
   frontend on 3000 is never reused either; the readiness backend is on 3001.

There is no automatic `.env.beta.local` loader. Do not create one expecting it
to be read. For persistent local configuration, copy the safe example to the
actual ignored filename and replace every placeholder locally:

```powershell
if (-not (Test-Path backend/env.beta)) {
  Copy-Item backend/env.beta.example backend/env.beta
}
if (-not (Test-Path backend/env.beta-readiness)) {
  Copy-Item backend/env.beta-readiness.example backend/env.beta-readiness
}
```

Alternatively, inject overrides through the current shell or CI environment.
Never overwrite an existing ignored environment file without inspecting it,
and never commit the resulting local files.

## Required values and secrets

Backend startup requires:

- `DATABASE_URL`;
- `PORT`;
- `JWT_SECRET`;
- `JWT_REFRESH_SECRET`;
- the selected `NODE_ENV`.

Both JWT secrets must be at least 32 characters. The deployable `beta` profile
also rejects known placeholder and committed test-only values. `SESSION_SECRET`
is recommended by security configuration but is not currently one of the five
backend startup requirements; do not claim that `config.mjs` requires it.

Use a local secret source or CI secret store. Never put a real database URL,
password, token, or signing secret in this document, an example file, a command
committed to Git, or a captured test artifact.

The examples are templates, not proof of the database a run will use. Before a
destructive, migration, cleanup, or readiness operation, resolve the effective
`DATABASE_URL` from the current process without printing its credentials, and
confirm that the target is the intended disposable test database.

## Rate-limit behavior

`backend/middleware/rateLimiting/rateLimiterFactory.mjs` is the runtime source
of truth. Every limiter, under every profile, keeps its counters in memory in
the backend process; there is no shared store. The readiness profile runs a
single backend process, so that is the intended harness behavior. This is not
permission to weaken `production` or `beta`, and it does not authorize a bypass
header.

## Non-negotiable evidence rules

- Do not add or use test bypass headers.
- Do not enable skipped or focused tests in readiness paths.
- Do not reuse an arbitrary server merely because its health endpoint answers.
- Do not treat a locally relaxed rate-limit value as production configuration.
- Do not claim production parity when required middleware, real persistence, or
  the configured profile is absent.
- Do not edit ignored environment files, databases, or CI secrets
  merely because this document describes them; the current task must authorize
  the state change.

## Live source map

- Main E2E orchestration: `playwright.config.ts`
- Main-profile shared session: `tests/e2e/global-setup.ts` registers one player and
  writes one `storageState.json`; `tests/e2e/helpers/sessionKeepAlive.ts` re-logs in on a
  timer because the access-token cookie lives 15 minutes and the suite runs longer, and
  `tests/e2e/global-teardown.ts` fails the run if a renewal failed. Each login revokes the
  user's earlier refresh tokens (CWE-384), so only the newest state is valid.
- Readiness orchestration: `playwright.beta-readiness.config.ts`
- Backend environment loading: `backend/config/config.mjs`
- Safe templates: `backend/env.beta.example` and
  `backend/env.beta-readiness.example`
- Limiter behavior: `backend/middleware/rateLimiting/rateLimiterFactory.mjs`
- Full signoff: `scripts/check-beta-readiness.sh`
- Canonical readiness scan patterns: `scripts/lib/beta-readiness-scans.sh`
- CI wiring: `.github/workflows/test.yml`

Re-read those files before changing this reference. Their current behavior wins
if this document drifts.
