import { defineRailway, github, preserve, project, service } from 'railway/iac';

// Railway Infrastructure as Code for the Equoria backend service.
// https://docs.railway.com/infrastructure-as-code
//
// Replaces the deprecated railway.toml (Config as Code, hard cutoff
// 2026-12-01). Railway does NOT read this file at deploy time: it is applied
// to the linked project with `railway config plan` / `railway config apply`.
//
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = 'Equoria';

export default defineRailway(() => {
  const Equoria = service('Equoria', {
    source: github('machsheltie/Equoria', { branch: 'master' }),
    // Native Railpack build (Equoria-6q7cf, 2026-09-30). The repository-managed
    // Dockerfile was removed; the owner does not use Docker. Railpack installs
    // the repository root (npm ci) and then runs `build:production`, the one
    // fail-fast build command shared with CI (scripts/build-production.mjs):
    // backend/database/frontend installs, Prisma generate, Vite build, asset
    // verification. Railpack sets NODE_ENV=production in the image; the
    // service's own NODE_ENV variable (preserved below) still wins at runtime.
    //
    // CLI quirk (CLI 5.58.0 / SDK 3.11.0, observed 2026-10-01): `railway config
    // plan` renders builder 'RAILPACK' as `null` because it is Railway's
    // default, and an apply treats null as "no change". That means this line
    // documents intent and keeps the plan clean once the environment already
    // holds RAILPACK, but it CANNOT move a service off DOCKERFILE by itself.
    // To switch a service's builder, patch the environment config directly:
    //   railway api 'mutation($e: String!, $p: EnvironmentConfig) {
    //     environmentPatchCommit(environmentId: $e, patch: $p) }'
    //     --raw-var e=<environmentId>
    //     --var 'p={"services":{"<serviceId>":{"build":{"builder":"RAILPACK","dockerfilePath":null}}}}'
    // then verify with `railway api 'query($id: String!) { environment(id: $id) { config } }'`.
    build: {
      builder: 'RAILPACK',
      buildCommand: 'npm run build:production',
    },
    // Run database migrations before starting the server on every deploy.
    // prisma migrate deploy is idempotent — safe to run even with no new migrations.
    // FAIL-FAST (Equoria-oey96.35): the migrate command is chained with `&&`, so a
    // non-zero `prisma migrate deploy` exit aborts the deploy BEFORE `node server.mjs`
    // — the server never boots against a drifted/failed-migration schema. Do NOT add
    // a failure-swallowing operator (a double-pipe fallback, a semicolon, or a
    // background-ampersand) after migrate deploy; that re-opens the fail-open
    // regression the doctrine check check-railway-migrate-failfast.mjs guards
    // against. The `${DIRECT_URL:-$DATABASE_URL}` fallback (Supabase pooler, commit
    // c6c66db01) is parameter substitution, not a failure swallow — keep it.
    // Paths are repository-relative: Railpack runs the start command from the
    // app directory (/app, per https://railpack.com/config/file), so no image
    // layout is hardcoded here.
    start:
      'sh -c \'cd packages/database && (DATABASE_URL="${DIRECT_URL:-$DATABASE_URL}" npx prisma migrate deploy) && cd ../../backend && node server.mjs\'',
    healthcheck: '/health',
    healthcheckTimeout: 300,
    // Restart policy: railway.toml set ON_FAILURE with 10 retries, which is
    // Railway's platform default and what the live service instance reports.
    // `railway config apply` (CLI 5.58.0) accepts `deploy.restartPolicyType` /
    // `restartPolicyMaxRetries` but does not persist them, so declaring them
    // here leaves `railway config plan` permanently reporting drift. Leave
    // them unset unless the intended policy ever differs from the default.
    // Service variables live in Railway, never in source. IaC treats an
    // omitted variable as a DELETE, so every variable the service has must be
    // listed here with preserve() ("keep whatever value Railway already has").
    // Add a new name here when a new variable is created in the dashboard, or
    // the next `railway config apply` will remove it.
    env: {
      ALLOWED_ORIGINS: preserve(),
      API_KEY: preserve(),
      BCRYPT_SALT_ROUNDS: preserve(),
      DATABASE_URL: preserve(),
      // Production mail through the Gmail API (Equoria-s4rf4, set 2026-10-15).
      EMAIL_CHANGE_URL_BASE: preserve(),
      EMAIL_FROM: preserve(),
      EMAIL_FROM_NAME: preserve(),
      GMAIL_CLIENT_ID: preserve(),
      GMAIL_CLIENT_SECRET: preserve(),
      GMAIL_REFRESH_TOKEN: preserve(),
      JWT_ACCESS_TOKEN_EXPIRY: preserve(),
      JWT_REFRESH_SECRET: preserve(),
      JWT_REFRESH_TOKEN_EXPIRY: preserve(),
      JWT_SECRET: preserve(),
      LOG_LEVEL: preserve(),
      // News pictures (owner q429, 2026-12-01): the Railway storage bucket,
      // replacing Supabase Storage.
      NEWS_BUCKET_ACCESS_KEY_ID: preserve(),
      NEWS_BUCKET_ENDPOINT: preserve(),
      NEWS_BUCKET_NAME: preserve(),
      NEWS_BUCKET_REGION: preserve(),
      NEWS_BUCKET_SECRET_ACCESS_KEY: preserve(),
      NODE_ENV: preserve(),
      PASSWORD_RESET_URL_BASE: preserve(),
      PORT: preserve(),
      REDIS_DISABLED: preserve(),
      VERIFICATION_URL_BASE: preserve(),
    },
  });

  return project('Equoria', {
    resources: [Equoria],
  });
});
