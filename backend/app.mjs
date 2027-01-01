/**
 * 🏇 EQUORIA BACKEND - Express Application Composition Root
 *
 * Main Express application for the Equoria horse breeding and competition game.
 * This file is the COMPOSITION ROOT: it reads as a clear assembly of already-
 * tested modules — create the app, initialize monitoring, apply middleware
 * groups in a fixed order, mount the security routers, apply the static
 * fallback, apply the error pipeline, and export the app.
 *
 * The implementation details have been factored into focused modules
 * (Equoria-515lv) so this file stays scannable:
 *   - backend/config/staticAssets.mjs   — static dir selection + cache headers
 *   - backend/config/corsPolicy.mjs     — no-origin gate + CORS delegate
 *   - backend/config/healthHandlers.mjs — /health, /ready, /api-info handlers
 *   - backend/app/routers.mjs           — public/auth/admin router composition
 *
 * 🔧 MIDDLEWARE STACK (ORDER IS BEHAVIOR — DO NOT REORDER CASUALLY):
 *   1. trust proxy
 *   2. addSecurityHeaders → helmet (headers before helmet's CSP/COEP/HSTS)
 *   3. enforceNoOriginPolicy → cors (no-origin gate before CORS value check)
 *   4. apiLimiter on /api/
 *   5. body parsing (json/urlencoded) → polluted-body → polluted-query guards
 *   6. cookieParser
 *   7. requestLogger → doc headers → compression → globalAuditTrail (audit after compression, before routes)
 *   8. response optimization → resource/memory management
 *   9. routers (public → /api/v1/breeds → /api/v1/performance [admin-only] → admin → auth)
 *  10. static asset dirs → SPA/404 fallback
 *  11. errorRequestLogger → CSRF/body-security/global error handlers
 *
 * 🚀 API ROUTES: see backend/app/routers.mjs for the full route map.
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { readFileSync } from 'fs';
import { join } from 'path';

import logger from './utils/logger.mjs';
import { createNotFoundHandler } from './middleware/notFoundHandler.mjs';

// Static asset configuration (dir selection + cache headers)
import { staticAssetDirs, spaPublicDir, serveStaticDir } from './config/staticAssets.mjs';

// CORS + no-origin policy
import { enforceNoOriginPolicy, corsOptionsDelegate } from './config/corsPolicy.mjs';

// Security router composition (public / authenticated / admin)
import { buildRouters, breedRoutes } from './app/routers.mjs';

// CSRF protection error handler
import { csrfErrorHandler } from './middleware/csrf.mjs';
import {
  verifyJsonBody,
  verifyUrlEncodedBody,
  rejectPollutedRequestBody,
  rejectPollutedRequestQuery,
  requestBodySecurityErrorHandler,
  replaceBodyParseError,
} from './middleware/requestBodySecurity.mjs';
import { createSectionJsonBodyLimits } from './middleware/routeJsonBodyLimit.mjs';

// Rate limiting (createRateLimiter for the global API limiter). The catalog
// owns named limiter policy and the factory owns generic middleware behavior.
import { createRateLimiter } from './middleware/rateLimiting/rateLimiterFactory.mjs';
import { mutationRateLimitMaxByEnv } from './middleware/rateLimiting/rateLimiterCatalog.mjs';
// resolveE2eRateLimitMax / applyE2eRateLimitOverride (Equoria-jz9v2): honor an
// EXPLICIT E2E-only ceiling override in non-prod envs without touching
// rateLimitMaxByEnv. createRateLimiter applies the override to EVERY limiter
// (see getEffectiveMax); the apiLimiter also resolves it at this call site.
import {
  resolveE2eRateLimitMax,
  applyE2eRateLimitOverride,
} from './middleware/e2eRateLimitOverride.mjs';

// Shared security configuration (helmet CSP/COEP + response headers)
import { helmetConfig, addSecurityHeaders } from './middleware/security.mjs';

// Middleware imports
import errorHandler from './middleware/errorHandler.mjs';
import { requestLogger, errorRequestLogger } from './middleware/requestLogger.mjs';
// Equoria-jw10w: global, enforced-by-construction DB audit trail (OWASP A09).
import { globalAuditTrail } from './middleware/auditLog.mjs';
import { setupSwaggerDocs, addDocumentationHeaders } from './middleware/swaggerSetup.mjs';
import {
  responseOptimization,
  paginationMiddleware,
  performanceMonitoring,
} from './middleware/responseOptimization.mjs';
import { createCompressionMiddleware } from './services/apiResponseOptimizationService.mjs';
// Equoria-6dace: unrevealed hidden trait names never leave the server.
import { hiddenTraitResponseGuard } from './middleware/hiddenTraitResponseGuard.mjs';
import { hiddenGenotypeResponseGuard } from './middleware/hiddenGenotypeResponseGuard.mjs';
import { hiddenBreedOddsResponseGuard } from './middleware/hiddenBreedOddsResponseGuard.mjs';
import { storedGroomingProductsResponseGuard } from './middleware/storedGroomingProductsResponseGuard.mjs';
import {
  createResourceManagementMiddleware,
  memoryMonitoringMiddleware,
  requestTimeoutMiddleware,
} from './middleware/resourceManagement.mjs';

const app = express();

// Trust proxy for accurate IP addresses behind reverse proxies
app.set('trust proxy', 1);

// Security middleware
// Order: addSecurityHeaders runs first and only sets headers helmet does NOT
// emit (Permissions-Policy; plus a belt-and-suspenders nosniff/HSTS that helmet
// re-sets identically) — because helmet runs AFTER it and overwrites any header
// it also sets. Helmet is therefore the authoritative source for the headers it
// owns: CSP + COEP + HSTS + X-Content-Type-Options, (since Equoria-kckix)
// X-Frame-Options=DENY + Referrer-Policy=strict-origin-when-cross-origin
// declared in helmetConfig, and (since Equoria-0kb9a) X-XSS-Protection=0 from
// helmet's xXssProtection default (the modern recommendation — the legacy
// auditor header is deprecated), so the EMITTED value matches the intended
// policy.
app.use(addSecurityHeaders);
app.use(helmet(helmetConfig));

// CORS + no-origin policy — single authoritative source (config/corsPolicy.mjs).
// Two layers in order:
//   1. enforceNoOriginPolicy — hard-rejects no-origin mutations on API paths.
//   2. cors(corsOptionsDelegate) — validates the Origin value when present.
app.use(enforceNoOriginPolicy);
app.use(cors(corsOptionsDelegate));

// Rate limiting - using factory for consistency and test support
// ⚠️ DEV WORKFLOW NOTE: Limits are intentionally high for local development.
// DO NOT reduce the development/test/beta/beta-readiness limits — they exist
// to prevent lockouts during active dev and testing sessions.
// Production: 100 req / 15 min | Beta: 500 req / 15 min | Development: 500 req / 15 min |
// Test / beta-readiness: 1000 req / 15 min
//
// Story 21S-3: NODE_ENV=beta (Playwright) sits between dev and prod — high
// enough that E2E without bypass headers does not 429, low enough that an
// abusive client would still be throttled.
//
// beta-readiness runs the full Playwright readiness suite against production
// middleware; at production's 100-req cap the suite self-rate-limits before
// reaching the end of a single flow. Treating beta-readiness like test for
// this limit keeps production parity where it matters (auth, CSRF, ownership,
// email delivery) without turning the gate into a rate-limiter test.
const rateLimitMaxByEnv = {
  // Test suite runs several hundred requests across many files in one
  // --runInBand session. 1000 was the old cap when bypass headers reset
  // the counter between suites; with bypasses removed in WS4 the counter
  // accumulates for the whole run, so we set the cap well above what any
  // realistic suite run consumes.
  test: 20000,
  'beta-readiness': 1000,
  // Equoria-obwp follow-up: bumped from 500 → 3000.
  // The Playwright E2E suite issues ~7 minutes of sequential requests from
  // a single source IP (::1 in CI). Each spec triggers register/login plus
  // a handful of API calls; the full suite easily exceeds 500 requests in
  // one 15-min window. The per-IP counter is a single key (`ip:::1`). 3000 is
  // still well below what a real abusive client could trip while leaving
  // headroom for the suite to grow without re-tripping. A 15-min window of
  // 3000 reqs = 3.3 req/sec sustained, which is consistent with a human
  // beta tester pattern and easily exceeded by automated scraping.
  beta: 10000,
  development: 10000,
  // Owner ruling 2026-10-27: 100 per 15 minutes locked her out in ordinary play.
  production: 10000,
};
//
// ─── Per-environment cap divergence rationale (Equoria-aih8) ─────────────────
// There are THREE distinct rate limiters with intentionally different
// per-env caps. They are NOT redundant — each governs a different abuse
// surface over a different window. This block documents the divergence
// so it cannot silently drift or collapse into a bypass.
//
//   Limiter            Source                              Window  beta  beta-readiness  production
//   apiLimiter         app.mjs rateLimitMaxByEnv        15min  10000 1000            10000
//   mutationRateLimiter rateLimiting.mjs                     1min  600   (none → 600)    600
//   authRateLimiter    rateLimiting.mjs                     15min  200f  200f            200f
//
// Why they diverge:
//  - beta apiLimiter 3000/15min: the Playwright E2E suite runs ~7 min of
//    sequential requests from one source IP (::1 in CI); register+login+
//    per-spec calls exceed 500/window. Bumped 500→3000 (Equoria-obwp) so
//    the suite never self-429s while staying far below an abusive rate.
//    `beta` is selected by the deployment env, never a per-request header.
//  - beta-readiness apiLimiter 1000/15min: the readiness gate runs the full
//    suite against PRODUCTION middleware for parity (auth/CSRF/ownership/
//    email). Production's 100-cap self-rate-limits before one flow finishes;
//    1000 lets the gate complete without becoming a rate-limiter test, yet
//    is an order of magnitude tighter than beta (gate = fewer flows than
//    the full exploratory E2E pass).
//  - mutation beta 120/1min: a SEPARATE, narrower surface — back-to-back
//    stallion/mare/create/feed/breed mutations trip the 30/min prod cap and
//    cascade fixture failures (Equoria-st9u). 120 = 2 mut/sec, abuse-safe.
//    `beta-readiness` is deliberately ABSENT from
//    mutationRateLimitMaxByEnv so it inherits production 30/min — the
//    readiness gate MUST exercise the real mutation cap.
//  - Global (15min) vs mutation (1min) windows differ, so their numeric
//    caps are not comparable: 3000/15min ≈ 3.3 req/s aggregate vs
//    120/1min = 2 mutations/s burst — they measure different things.
//
// Bypass-safety invariant: none of these env NAMES enable a header /
// isTestEnv bypass. Only NODE_ENV=test (or a live Jest worker) short-
// circuits limiting via TEST_RATE_LIMIT_*. beta / beta-readiness get a
// HIGHER CAP, never a BYPASS — enforced by the sentinel above.
// ────────────────────────────────────────────────────────────────────────────
// Equoria-jz9v2: the resolved cap is the rateLimitMaxByEnv default UNLESS
// an EXPLICIT E2E-only override (E2E_RATE_LIMIT_MAX) is set in a non-prod env
// (beta / test / beta-readiness — NEVER production). This lets the ~27-min
// Playwright E2E CI job (single CI IP, NODE_ENV=beta, real limiter)
// raise the ceiling above the beta:3000/15min default WITHOUT changing the
// rateLimitMaxByEnv map. Every real
// deploy leaves E2E_RATE_LIMIT_MAX unset ⇒ identical behavior to today (beta
// 3000, prod 100). It is a scoped calibration, not a bypass — the limiter
// still fires at the (high, finite) overridden ceiling.
const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: resolveE2eRateLimitMax({
    nodeEnv: process.env.NODE_ENV,
    envValue: process.env.E2E_RATE_LIMIT_MAX,
    configuredMax: rateLimitMaxByEnv[process.env.NODE_ENV] ?? 10000,
  }),
  keyPrefix: 'rl:global',
  useEnvOverride: false, // Don't let tests override the global limit
});

app.use('/api/', apiLimiter);

// Equoria-jz9v2: ONE-TIME boot-time diagnostic of the effective rate-limit
// ceilings. Makes the E2E CI run self-diagnosing — the Playwright webServer log
// shows whether E2E_RATE_LIMIT_MAX propagated to this process and which ceiling
// is actually in play for each limiter (global/auth/mutation/query). Single
// line, fired once at startup (NOT per request).
logger.info('[rateLimit] effective ceilings at boot', {
  nodeEnv: process.env.NODE_ENV,
  e2eRateLimitMax: process.env.E2E_RATE_LIMIT_MAX ?? '(unset)',
  overrideActive: applyE2eRateLimitOverride(1) !== 1 && process.env.NODE_ENV !== 'production',
  effectiveMax: {
    'rl:global': applyE2eRateLimitOverride(rateLimitMaxByEnv[process.env.NODE_ENV] ?? 10000),
    'rl:auth': applyE2eRateLimitOverride(200), // authRateLimiter base (rateLimiting.mjs)
    'rl:mutation': applyE2eRateLimitOverride(mutationRateLimitMaxByEnv[process.env.NODE_ENV] ?? 30),
    'rl:query': applyE2eRateLimitOverride(100), // queryRateLimiter base
  },
});

// Smaller JSON bodies for some sections, mounted ahead of the global parser, which then skips a
// body already read (body-parser sets req._body). Avatar and crest take 2 KB (Equoria-e31ko.1
// R-11, e31ko.2 CR-11). The community sections take 64 KB (Equoria-g8g7t), except the three routes
// that take a long text (Equoria-55eo6): the longest post (63,206 characters) and message (20,000)
// fit as a browser sends them, also in emoji with a style mark, seven bytes each (442 and 140 KB).
// The body is read here, after the limit per address above and ahead of sign-in.
app.use(
  '/api/v1',
  createSectionJsonBodyLimits(
    {
      avatar: '2kb',
      crest: '2kb',
      forum: '64kb',
      messages: '64kb',
      clubs: '64kb',
    },
    [
      { path: /^\/forum\/threads(?:\/[^/]+\/posts)?\/?$/i, limit: '512kb' },
      { path: /^\/messages\/?$/i, limit: '256kb' },
    ],
  ),
);

// Body parsing middleware
// Equoria-rit5r: inflate:false refuses compressed request bodies. body-parser 1.20.8 lets a gzip body
// with trailing junk throw past every handler and crash the process; browsers never compress requests.
app.use(express.json({ limit: '10mb', inflate: false, verify: verifyJsonBody }));
app.use(
  express.urlencoded({
    extended: true,
    limit: '10mb',
    inflate: false,
    verify: verifyUrlEncodedBody,
  }),
);
app.use(replaceBodyParseError);
app.use(rejectPollutedRequestBody);
// 21R-SEC-4 (Equoria-iq84): query-side companion to rejectPollutedRequestBody.
// Express's qs parser turns `?__proto__[isAdmin]=1` into a polluting nested
// object on req.query; this guard rejects it before any handler runs.
app.use(rejectPollutedRequestQuery);

// Cookie parsing middleware for httpOnly cookies
app.use(cookieParser());

// Request logging
app.use(requestLogger);

// Documentation headers
app.use(addDocumentationHeaders());

// Compression, before the audit trail: the trail notes when a route ends its answer, which
// compression passes on only later (Equoria-8lbew).
app.use(createCompressionMiddleware());

// Equoria-jw10w (OWASP A09): global DB-backed audit trail. Mounted ONCE here
// so coverage of sensitive mutating routes (auth, financial, breeding,
// training, admin, grooms) is enforced by construction — not opt-in per
// route. Reads are not persisted (mutation-scoped by design). The persist
// callback fires on res 'finish'/'close', after route auth has populated
// req.user, so authenticated mutations record the acting userId. Fail-soft:
// an audit-write error never breaks the request.
app.use(globalAuditTrail);

// Response optimization middleware
app.use(responseOptimization());
app.use(paginationMiddleware());
app.use(performanceMonitoring());
// Registered after the response wrappers above so it runs FIRST when a route
// calls res.json: every later step (ETag, size checks) sees the public body.
app.use(hiddenTraitResponseGuard);
// Same place, same reason: an untested horse's genotype is never sent (Equoria-2wdp8).
app.use(hiddenGenotypeResponseGuard);
// And no breed's colour, shade, marking or temperament odds (Equoria-9kakx).
app.use(hiddenBreedOddsResponseGuard);
// And not the stored keys and dates of a horse's grooming products (Equoria-ool9i).
app.use(storedGroomingProductsResponseGuard);

// Memory and resource management middleware
app.use(
  createResourceManagementMiddleware({
    trackMemoryUsage: true,
    trackPerformance: true,
    enableCleanup: true,
    memoryThreshold: 100 * 1024 * 1024, // 100MB
    performanceThreshold: 5000, // 5 seconds
  }),
);
app.use(
  memoryMonitoringMiddleware({
    threshold: 500 * 1024 * 1024, // 500MB
    enableGC: process.env.NODE_ENV === 'production',
  }),
);
app.use(requestTimeoutMiddleware(30000)); // 30 second timeout

/**
 * 🔒 MOUNT SECURITY ROUTERS
 *
 * Router mounting order (CRITICAL - DO NOT CHANGE):
 * 1. Public routes first (no auth) — includes /health, /ready, /ping, /api-info
 * 2. Public breed routes (onboarding before login)
 * 3. Performance metrics route (admin-only — Equoria-xfqy4; detailed process
 *    telemetry is reconnaissance data, not a public health signal)
 * 4. Admin routes (highest security)
 * 5. Authenticated routes (standard auth)
 */
const { publicRouter, authRouter, adminRouter, staffRouter } = buildRouters();

// Setup Swagger documentation (public) — registers before the routers below.
setupSwaggerDocs(app);

// MOUNT ROUTERS
// Public routes (health, ping, auth, docs)
app.use('/', publicRouter);

// Equoria-4bs3s: unversioned `/api/*` mounts removed. /api/v1/* is the
// canonical surface; legacy callers MUST migrate. The doctrine check at
// scripts/doctrine-checks/check-no-unversioned-api.mjs prevents new
// frontend code from re-introducing the unversioned path.
// Public breed routes (no auth — needed for onboarding before login)
app.use('/api/v1/breeds', breedRoutes);

// GET /api/v1/performance/metrics (an admin-only process and cache snapshot,
// Equoria-xfqy4) was retired: owner ruling 2026-10-28 q158 puts server memory
// and speed with the Owner alone, and her Steward's Office Server Health
// (GET /api/v1/staff/server-health, Equoria-brh8c) already reports them
// (Equoria-s6cd0). Public /health and /ready stay on the publicRouter.

// Admin routes (requires auth + admin role)
app.use('/api/v1/admin', adminRouter);

// Staff routes (Equoria-puj1e.1): auth + CSRF on the router, staff role and
// capability decided per route. Mounted before the broad /api/v1 authRouter so
// staff requests are not authenticated twice.
app.use('/api/v1/staff', staffRouter);

// Authenticated routes (requires auth)
app.use('/api/v1', authRouter);

// Serve frontend static assets in every environment so direct backend-port
// image requests work for local development and the Railway production build,
// which serves frontend/dist straight from the repository layout.
// Must come before the 404 handler so asset requests are served, not rejected.
// Cache-Control policy lives in config/staticAssets.mjs (ZAP rule 10049).
for (const staticAssetDir of staticAssetDirs) {
  app.use(serveStaticDir(staticAssetDir));
}

// Cache index.html in memory at startup to avoid sendFile streaming issues
let spaHtml = null;
if (process.env.NODE_ENV === 'production' && spaPublicDir) {
  try {
    spaHtml = readFileSync(join(spaPublicDir, 'index.html'), 'utf-8');
  } catch {
    logger.warn('[SPA] Could not read index.html — SPA fallback disabled');
  }
}

// 404 handler for undefined routes (middleware/notFoundHandler.mjs)
// In production: serve index.html for non-API routes (SPA client-side routing)
// In development: return JSON 404 so API callers get useful errors
// Mounted without a path: Express decodes what a path such as '*' matches, and refused a typed
// /players/50% with a 400 before the page could be sent (Equoria-nq5x9).
app.use(createNotFoundHandler({ spaHtml, logger }));

// Error request logging
app.use(errorRequestLogger);

// CSRF error handler (must be before global error handler)
app.use(csrfErrorHandler);
app.use(requestBodySecurityErrorHandler);

// Global error handler
app.use(errorHandler);

// Graceful shutdown handling is managed by server.mjs so that background services
// like cron jobs and memory monitoring only run in production environments.

// Process-level error handlers. Guarded out of the test environment:
// under Jest each test file re-imports app.mjs in a fresh module registry,
// and an unguarded process.on(...) here registers a NEW listener per suite
// whose closure pins this module's entire (freshly-built) graph on the
// global `process` object — preventing GC and leaking ~20MB/suite, which
// compounds to multi-GB under the serial pre-push run (Equoria-l052p).
// Production graceful shutdown + these handlers are owned by server.mjs.
if (process.env.NODE_ENV !== 'test') {
  // Unhandled promise rejection handler
  process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
    process.exit(1);
  });

  // Uncaught exception handler
  process.on('uncaughtException', error => {
    logger.error('Uncaught Exception:', error);
    process.exit(1);
  });
}

export default app;
