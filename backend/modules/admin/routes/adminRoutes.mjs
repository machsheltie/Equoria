/**
 * Admin Routes
 *
 * All routes require admin role (enforced by adminRouter in app.mjs via
 * authenticateToken + requireRole('admin') + CSRF protection).
 *
 * Handlers extracted to adminController.mjs — pure structural refactor.
 */

import express from 'express';
import { requireRole, requireStaffCheckin } from '../../../middleware/auth.mjs';
import {
  evaluateTraits,
  getFoalDevelopment,
  getHorsePrestigeLedger,
  getTraitDefinitions,
  getTraitRevelationAnalyticsHandler,
  manualHorseAging,
  setHorseAge,
  cancelShow,
  createSeasonalParade,
  triggerFoaling,
} from '../controllers/adminController.mjs';

const router = express.Router();

// Owner only: an admin passes the router's admin gate but not this one.
const ownerOnly = [requireRole('owner'), requireStaffCheckin('owner')];

// ── Cron and live connections ─────────────────────────────────────────────────
// Owner ruling 2026-10-28 q158 (Equoria-s6cd0): the scheduled-job status, the
// job health and the live-connection count are the Owner's alone, in the
// Steward's Office (GET /api/v1/staff/server-health/job-status, /job-health and
// /live-connections, server.health.view). POST /cron/start and POST /cron/stop
// were retired: holding the nightly jobs is the Owner's durable job hold (q377,
// POST /api/v1/staff/jobs/hold).

// ── Traits ────────────────────────────────────────────────────────────────────
// Owner only (owner ruling Q-DESK-509 A, 2026-12-07, Equoria-p7g0n): the trait
// list with rarities, the trait-reveal totals and "run tonight's trait pass
// now" are Stacey's alone, in the Steward's Office (traits.hidden.view). Admins,
// moderators and players are refused.
router.post('/traits/evaluate', ...ownerOnly, evaluateTraits);
router.get('/traits/definitions', ...ownerOnly, getTraitDefinitions);
// Equoria-yznve: aggregate trait-revelation analytics from TraitHistoryLog.
// Specific route — no /:id catch-all in this router, but kept grouped with the
// other /traits/* specifics per CONTRIBUTING.md route-ordering convention.
router.get('/traits/analytics', ...ownerOnly, getTraitRevelationAnalyticsHandler);

// ── Foals ─────────────────────────────────────────────────────────────────────
router.get('/foals/development', getFoalDevelopment);

// ── Horses ────────────────────────────────────────────────────────────────────
// Owner only (owner ruling q341, 2026-11-03). The Steward's Office shows them
// under horses.age.set.
// Equoria-eonrf: read-only Prestige ledger for audit (Owner and Admins; players never see it).
router.get('/horses/:id/prestige-ledger', getHorsePrestigeLedger);
router.post('/horses/age', ...ownerOnly, manualHorseAging);
router.post('/horses/:id/set-age', ...ownerOnly, setHorseAge);

// ── Shows ─────────────────────────────────────────────────────────────────────
// Owner only (owner ruling Q-DESK-801, Equoria-mm47a): after creation a show's fee
// and prize cannot be changed and only the game owner can cancel a show that has
// not run. An admin, a moderator, a host and a club officer are refused.
router.post('/shows/:id/cancel', ...ownerOnly, cancelShow);
// Owner only (Equoria-ni6lx, Q-DESK-487/524): the game's own Parade of this month's
// seasonal event, with the entry fee Stacey sets. Refused until the month's theme is published.
router.post('/shows/event-parade', ...ownerOnly, createSeasonalParade);

// ── Foaling ───────────────────────────────────────────────────────────────────
router.post('/foaling/trigger', triggerFoaling);

// ── Notifications ───────────────────────────────────────────────────────────────
// POST /notifications/backfill-prune (the ADR-007 one-time inbox cleanup) was
// removed: owner ruling Q-DESK-511 A (2026-12-07, Equoria-xfzxz). A player's
// inbox is trimmed to the cap whenever a notification lands (createNotification).

// Equoria-tt62f.3 (Phase 3j Q-3J #1): runtime /docs/{generate,endpoints,schemas}
// mutation handlers were retired. Served /api-docs/swagger.json and
// docCoverageSnapshotJob (apiDocumentationService) stay intact.

export default router;
