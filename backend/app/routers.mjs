/**
 * 🔒 SECURITY ROUTER COMPOSITION (Equoria-515lv)
 *
 * Three-tier router system for granular authentication control, extracted
 * from app.mjs so the composition root reads as assembly rather than a wall
 * of `.use()` mounts:
 *   - publicRouter: No authentication required (health, docs, auth endpoints)
 *   - authRouter:   Authenticated users only (all game features)
 *   - adminRouter:  Admin role required (system administration)
 *
 * IMPORTANT — middleware/mount ORDER is behavior in Express. The order in
 * `buildRouters()` mirrors the original app.mjs exactly. Do not reorder
 * casually; auth, CSRF, and route precedence all depend on it.
 *
 * Route BEHAVIOR is unchanged: every `.use(path, router)` here is a verbatim
 * relocation of the corresponding line that previously lived in app.mjs.
 */

import express from 'express';

// Authentication / CSRF middleware
import { authenticateToken, requireRole, requireStaffCheckin } from '../middleware/auth.mjs';
import { csrfProtection } from '../middleware/csrf.mjs';
import { createNotFoundHandler } from '../middleware/notFoundHandler.mjs';
import logger from '../utils/logger.mjs';

// Health / readiness / api-info handlers
import { healthHandler, readyHandler, apiInfoHandler } from '../config/healthHandlers.mjs';

// Route imports — Equoria-q4uem.4 (WS4 S4): the composition root imports every
// route module directly. Module barrels (modules/<x>/index.mjs) are named-export
// service contracts and no longer surface routes or controllers, so a module that
// imports another module's barrel never evaluates its Express routers. This file
// (outside backend/modules/) is the one place that wires routes; the per-module
// ESLint boundary governs importers under backend/modules/ and is unchanged.
// The former backend/routes/*.mjs compat shims were retired under Equoria-v8l96.1.
import pingRoute from '../modules/health/routes/ping.mjs';
import authRoutes from '../modules/auth/routes/authRoutes.mjs';
import authenticatedAuthRoutes from '../modules/auth/routes/authenticatedAuthRoutes.mjs';
import horseRoutes from '../modules/horses/routes/horseRoutes.mjs';
import customBarnRoutes, {
  adminCustomBarnRouter,
} from '../modules/horses/routes/customBarnRoutes.mjs';
import horseShadeRoutes from '../modules/horses/routes/horseShadeRoutes.mjs';
import barnSpaceRoutes from '../modules/horses/routes/barnSpaceRoutes.mjs';
import breedRoutes from '../modules/horses/routes/breedRoutes.mjs';
// Equoria-7p4xe: GET-only public breed router for the unauthenticated
// onboarding mount. The full breedRoutes (which contains the admin-gated
// POST createBreed) rides the authRouter only.
import breedPublicRoutes from '../modules/horses/routes/breedPublicRoutes.mjs';
import userRoutes from '../modules/users/routes/userRoutes.mjs';
import gdprAccountRoutes from '../modules/users/routes/gdprAccountRoutes.mjs';
import { createNextActionsRoutes } from '../modules/users/routes/nextActionsRoutes.mjs';
import { createWyagRoutes } from '../modules/users/routes/wyagRoutes.mjs';
import avatarRoutes from '../modules/users/routes/avatarRoutes.mjs';
import crestRoutes from '../modules/users/routes/crestRoutes.mjs';
// Equoria-rgyv (ADR-011): authenticated SSE real-time event stream.
import eventRoutes from '../modules/events/routes/eventRoutes.mjs';
import trainingRoutes from '../modules/training/routes/trainingRoutes.mjs';
import { horseIdsWithTrainer, trainingRefusalReason } from '../modules/training/index.mjs';
import competitionRoutes from '../modules/competition/routes/competitionRoutes.mjs';
import competitionResultsRoutes from '../modules/competition/routes/competitionResultsRoutes.mjs';
import showRoutes from '../modules/competition/shows/showRoutes.mjs';
import foalRoutes from '../modules/breeding/routes/foalRoutes.mjs';
import studBookingRoutes from '../modules/breeding/routes/studBookingRoutes.mjs';
import breedingSpecialistRoutes from '../modules/breeding/routes/breedingSpecialistRoutes.mjs';
import traitRoutes from '../modules/traits/routes/traitRoutes.mjs';
import groomRoutes from '../modules/grooms/routes/groomRoutes.mjs';
import groomCareRoutes from '../modules/grooms/routes/groomCareRoutes.mjs';
import groomMarketplaceRoutes from '../modules/grooms/routes/groomMarketplaceRoutes.mjs';
import groomAssignmentRoutes from '../modules/grooms/routes/groomAssignmentRoutes.mjs';
import groomSalaryRoutes from '../modules/grooms/routes/groomSalaryRoutes.mjs';
import leaderboardRoutes from '../modules/leaderboards/routes/leaderboardRoutes.mjs';
// Equoria-q4uem.4 (WS4 S1): the former labs module was dissolved into traits,
// horses and admin. Equoria-tt62f.2 retired unused apiOptimizationRoutes and
// memoryManagementRoutes (Steward server-health keeps the underlying services).
import adminRoutes from '../modules/admin/routes/adminRoutes.mjs';
import riderRoutes from '../modules/riders/routes/riderRoutes.mjs';
import trainerRoutes from '../modules/trainers/routes/trainerRoutes.mjs';
import vetRoutes from '../modules/economy/vet/routes/vetRoutes.mjs';
import tackShopRoutes from '../modules/economy/tackShop/routes/tackShopRoutes.mjs';
import shopShelfRoutes from '../modules/economy/shopShelf/routes/shopShelfRoutes.mjs';
import premiumThemeRoutes from '../modules/economy/premiumShop/routes/premiumThemeRoutes.mjs';
import clothiersRoutes from '../modules/economy/clothiers/routes/clothiersRoutes.mjs';
import farrierRoutes from '../modules/economy/farrier/routes/farrierRoutes.mjs';
// Equoria-m1wpx: the player's weekly tasks and reward claim.
import weeklyRewardRoutes from '../modules/economy/inventory/routes/weeklyRewardRoutes.mjs';
import weeklyTaskAdminRoutes from '../modules/economy/inventory/routes/weeklyTaskAdminRoutes.mjs';
import premiumTokenAdminRoutes from '../modules/economy/membership/routes/premiumTokenAdminRoutes.mjs';
import premiumMembershipAdminRoutes from '../modules/economy/membership/routes/premiumMembershipAdminRoutes.mjs';
import premiumRoutes from '../modules/economy/membership/routes/premiumRoutes.mjs';
import feedShopRoutes from '../modules/economy/feedShop/routes/feedShopRoutes.mjs';
import inventoryRoutes from '../modules/economy/inventory/routes/inventoryRoutes.mjs';
import forumRoutes from '../modules/community/routes/forumRoutes.mjs';
import messageRoutes from '../modules/community/routes/messageRoutes.mjs';
import helpRoutes from '../modules/community/routes/helpRoutes.mjs';
// Equoria-10fyr (BF-09B-10): a player's own blocks and mutes.
import playerBlockRoutes from '../modules/community/routes/playerBlockRoutes.mjs';
import friendRoutes from '../modules/community/routes/friendRoutes.mjs';
import clubRoutes from '../modules/community/routes/clubRoutes.mjs';
import hallOfFameRoutes from '../modules/community/routes/hallOfFameRoutes.mjs';
import marketplaceRoutes from '../modules/marketplace/routes/marketplaceRoutes.mjs';
import shortlistRoutes from '../modules/marketplace/routes/shortlistRoutes.mjs';
import bankRoutes from '../modules/bank/routes/bankRoutes.mjs';
import craftingRoutes from '../modules/crafting/routes/craftingRoutes.mjs';
import herbalistRoutes from '../modules/crafting/routes/herbalistRoutes.mjs';
// Equoria-wbt8l: News — the players' feed and the staff News Desk.
import newsRoutes from '../modules/news/routes/newsRoutes.mjs';
import newsDeskRoutes from '../modules/news/routes/newsDeskRoutes.mjs';
import newsImageRoutes from '../modules/news/routes/newsImageRoutes.mjs';
// Imported directly, never through the staff barrel: this file is the only
// allowed importer of the staff Router (STAFF-CR-05, check-staff-routes-mount).
import staffRoutes from '../modules/staff/routes/staffRoutes.mjs';
// Equoria-ehlbj: the owner's quarantined-show tools are the competition module's;
// the staff routes reach them through a port only this layer can fill (staff
// cannot import competition without a cycle).
import {
  registerBlockedFriendshipEnding,
  registerClubCreation,
  registerGroomPayrollRun,
  registerHorseNameRule,
  registerHorseTraitView,
  registerPayrollReplays,
  registerQuarantinedShowTools,
  registerStudRequestDecline,
  registerRetiredStaffRelease,
  registerPregnancyFeedCounts,
} from '../modules/staff/index.mjs';
// Equoria-nsgsk: the Owner creates a club in the Steward's Office, through the club module.
// Equoria-x2tx5: a steward's old blocks count again when they become a player.
import { createClubTx, endBlockedFriendshipsTx } from '../modules/community/index.mjs';
// Equoria-puj1e.3: a steward's horse rename obeys the players' horse-name rule.
// Equoria-40uae.4: the horses module's familiarity accrual reads the grooms module's
// foal care schedule through a port (grooms imports horses, so not the other way).
// Equoria-wa1ze: a time-back ends a young stallion's stud listing as his owner would.
import {
  declinePendingRequestsForSire,
  horseNameRejectionReason,
  pregnancyFeedCountsAfter,
  registerFoalCareSchedule,
  releaseStaffIfRetiredTx,
} from '../modules/horses/index.mjs';
// Equoria-z4v77.5: a steward's horse lookup shows traits through the traits module's public view.
import { publicTraitModifiers } from '../modules/traits/index.mjs';
// Equoria-opdt7 (owner ruling q262): the owner's manual groom payday, by the same kind of port.
import {
  foalCareToday,
  processWeeklySalaries,
  replayGroomPayrollTx,
} from '../modules/grooms/index.mjs';
// Equoria-brh8c: the owner's payroll re-run for one groom or rider, by the same kind of port.
import { replayRiderPayrollTx } from '../modules/riders/index.mjs';
import {
  diagnoseQuarantinedShow,
  testRunQuarantinedShow,
  runQuarantinedShow,
  isKnownDiscipline,
  openThemeParades,
  horseLevelForShow,
  horseLevelSelect,
  overallConformationOrNull,
  rankRuleOf,
  showEntryRuleSelect,
  entryWindowWhere,
} from '../modules/competition/index.mjs';
// Equoria-szhht: the Inventory and Equip pages read a crafted item's effect text
// from its recipe through an economy port (crafting imports economy, so not the
// other way).
import {
  registerClothiersGrant,
  registerCraftedTackDefinitions,
  registerThemeParades,
} from '../modules/economy/index.mjs';
// Equoria-e31ko.4: the Clothiers purchase grants through the users module's write seam
// (economy may not import users: users imports grooms and horses, which import economy).
import { grantAttireEntryTx } from '../modules/users/index.mjs';
import { craftedItemRecipe } from '../modules/crafting/index.mjs';
// Equoria-q4uem.4 (WS4 S3): application-level cross-domain reads. This router
// holds the /horses routes that compose data from more than one domain
// (overview, history, trainable horses, training history, breeding data, trait
// card). It shares a prefix with the module router and mounts BEFORE
// horseRoutes (see the mount block below). Every URL, executed chain and
// first-match position is unchanged; the domains no longer import each other
// for these reads. (The users half, GET /users/dashboard/:userId, was retired
// by Equoria-oey96.40.)
import horseQueryRoutes from './queries/horseQueryRoutes.mjs';
// Equoria-q4uem.9 (owner ruling q90): GET /horses/:id/visit, any horse seen as a
// visitor (public facts and revealed traits only). Its one two-segment path has
// no competing pattern in horseQueryRoutes or horseRoutes.
import horseVisitRoutes from './queries/horseVisitRoutes.mjs';
import crestBadgeRoutes from './queries/crestBadgeRoutes.mjs';
// Equoria-7ho8q.3 (Q-DESK-848 A): GET /stable-home, the player's own Stable Home.
import stableHomeRoutes from './queries/stableHomeRoutes.mjs';
// Equoria-dcpyc.10 (Q-DESK-1215 A): the Training Grounds' horse list and training sheet.
import trainingGroundsRoutes from './queries/trainingGroundsRoutes.mjs';
// Equoria-y82j8 (Q-DESK-906 A): GET /seasonal-coming-up, the Seasonal Events page's strip.
import seasonalComingUpRoutes from './queries/seasonalComingUpRoutes.mjs';
// Equoria-km1aw (Q-DESK-1165 A): the scene of a horse's first Championship win.
import championshipSceneRoutes from '../modules/competition/routes/championshipSceneRoutes.mjs';
// Equoria-a0fim: GET /horses/:id/discipline-scores, the owner's Discipline Scores
// (the show scorer's flat score and its level). Its one two-segment path has no
// competing pattern in the routers around it.
import horseDisciplineScoresRoutes from './queries/horseDisciplineScoresRoutes.mjs';
// Equoria-40uae: GET /horses/:id/staff-familiarity, the owner's view of how well the
// horse knows each groom, rider and trainer. Its one two-segment path has no
// competing pattern in the routers around it.
import horseStaffFamiliarityRoutes from './queries/horseStaffFamiliarityRoutes.mjs';
// Equoria-q4uem.4 (WS4 S4): GET /users/transactions is bank's handler on the users
// prefix; bank owns the route module (imported directly, like every route module
// below after S4) and routers.mjs mounts it at /users ahead of userRoutes.
import bankUserTransactionsRoutes from '../modules/bank/routes/bankUserTransactionsRoutes.mjs';

/**
 * Build the three security routers with all routes mounted. Returns them for
 * the composition root to attach in the documented order.
 */
export function buildRouters() {
  registerQuarantinedShowTools({
    diagnoseQuarantinedShow,
    testRunQuarantinedShow,
    runQuarantinedShow,
  });
  // Unscoped on purpose: the owner's run is the whole weekly payday.
  registerGroomPayrollRun(() => processWeeklySalaries());
  registerPayrollReplays({ groom: replayGroomPayrollTx, rider: replayRiderPayrollTx });
  registerHorseNameRule(horseNameRejectionReason);
  registerClubCreation(createClubTx);
  registerBlockedFriendshipEnding(endBlockedFriendshipsTx);
  registerHorseTraitView(publicTraitModifiers);
  registerStudRequestDecline(declinePendingRequestsForSire);
  registerRetiredStaffRelease(releaseStaffIfRetiredTx);
  registerPregnancyFeedCounts(pregnancyFeedCountsAfter);
  registerFoalCareSchedule(foalCareToday);
  registerCraftedTackDefinitions(craftedItemRecipe);
  registerClothiersGrant(grantAttireEntryTx);
  // Equoria-ni6lx (Q-DESK-968): publishing a theme after the 1st opens its Parades at once.
  registerThemeParades({ openThemeParades, isParadeDiscipline: isKnownDiscipline });

  // Public router - No authentication required
  const publicRouter = express.Router();

  // Authenticated router - Requires valid JWT token
  const authRouter = express.Router();
  authRouter.use(authenticateToken);
  // Apply CSRF protection to all state-changing operations (POST/PUT/DELETE/PATCH)
  authRouter.use(csrfProtection);

  // Admin router - Requires valid JWT token + admin role
  const adminRouter = express.Router();
  // Equoria-n256i (owner ruling q289): and the emailed staff check-in on this browser.
  adminRouter.use(authenticateToken, requireRole('admin'), requireStaffCheckin('admin'));
  // Apply CSRF protection to all state-changing operations (POST/PUT/DELETE/PATCH)
  adminRouter.use(csrfProtection);

  // PUBLIC ROUTES (No authentication)
  // Public auth endpoints (login, register, password reset, CSRF token) — no JWT required
  publicRouter.use('/api/v1/auth', authRoutes);
  // Owner ruling Q-DESK-510 (2026-12-07, Equoria-xfzxz): the five API-documentation
  // report pages (/docs and /api/docs health, metrics, validation, coverage,
  // analytics) are removed. The served /api-docs/swagger.json and
  // apiDocumentationService stay (2026-12-03 ruling).
  // Owner ruling q340 (2026-11-03, Equoria-a7f1p): the hidden old player-guide
  // server (/user-docs, /api/user-docs) is removed; the in-game Guide is /guide.

  // Owner ruling q429: News pictures, streamed from the private Railway bucket.
  // Public (an <img> cannot send a bearer token). The publicRouter is mounted
  // before the /api/v1 authRouter, so this literal prefix is matched first.
  publicRouter.use('/api/v1/news/images', newsImageRoutes);

  // Public health / readiness / ping / api-info endpoints.
  // Health check endpoint — keep lightweight for Railway liveness probes.
  // Database readiness is exposed separately at /ready so health probes do not
  // consume one of the few pooled database connections.
  publicRouter.get('/health', healthHandler);
  // Readiness endpoint — performs a real DB ping for operators and deploy smoke tests.
  publicRouter.get('/ready', readyHandler);
  // Ping endpoint
  publicRouter.use('/ping', pingRoute);
  // API documentation endpoint
  publicRouter.get('/api-info', apiInfoHandler);

  // AUTHENTICATED ROUTES (Valid JWT required)
  // Authenticated auth mutations (profile, logout, change-password, onboarding, preferences)
  // — live on authRouter so they inherit authenticateToken + csrfProtection.
  authRouter.use('/auth', authenticatedAuthRoutes);

  // Core game features
  // Equoria-q4uem.4 (WS4 S3): the application query router shares a prefix with
  // the module router. Its relative order reproduces the base first-match
  // behaviour exactly:
  //   /horses — query router FIRST. Its paths (/trainable/:userId, /:id/<sub>)
  //     have no competing two-segment pattern in horseRoutes, and at base they
  //     were reached before any other two-segment route could match.
  //   /users  — bank's GET /transactions FIRST. It once had to be: userRoutes
  //     had a GET /:id that would have claimed /users/transactions. That route
  //     was retired (owner ruling q151, Equoria-s6cd0) and userRoutes has no
  //     one-segment GET parameter pattern now, so today the order is a safeguard: a
  //     future GET /:id in userRoutes still cannot shadow /transactions.
  authRouter.use('/horses', horseQueryRoutes);
  authRouter.use('/horses', horseVisitRoutes);
  authRouter.use('/horses', horseDisciplineScoresRoutes);
  authRouter.use('/horses', horseStaffFamiliarityRoutes);
  authRouter.use('/horses', horseRoutes);
  authRouter.use('/custom-barns', customBarnRoutes);
  authRouter.use('/users', bankUserTransactionsRoutes);
  authRouter.use('/users', userRoutes);
  authRouter.use('/avatar', avatarRoutes);
  authRouter.use('/crest', crestRoutes);
  // Equoria-e31ko.2 (Q-DESK-566): crests beside names on other players' screens.
  authRouter.use('/crest-badges', crestBadgeRoutes);
  authRouter.use('/stable-home', stableHomeRoutes);
  authRouter.use('/training-grounds', trainingGroundsRoutes);
  authRouter.use('/championship-scenes', championshipSceneRoutes);
  // Equoria-rgyv (ADR-011): GET /api/v1/events/stream — per-user SSE stream.
  authRouter.use('/events', eventRoutes);
  authRouter.use('/account', gdprAccountRoutes);
  authRouter.use('/training', trainingRoutes);
  // Equoria-oey96.28: the literal /competition/results prefix is mounted
  // BEFORE the broader /competition router, so route precedence cannot depend
  // on competitionRoutes happening to have no matching path.
  authRouter.use('/competition/results', competitionResultsRoutes);
  authRouter.use('/competition', competitionRoutes);
  authRouter.use('/breeds', breedRoutes);
  authRouter.use('/foals', foalRoutes);
  // Equoria-q4uem.9: stud bookings (public stud; private requests follow).
  authRouter.use('/studs', studBookingRoutes);
  // Equoria-omqzc.5: no page calls it, and the job stays closed, until Equoria-omqzc.7.
  authRouter.use('/breeding-specialists', breedingSpecialistRoutes);
  authRouter.use('/traits', traitRoutes);

  // Rider and trainer systems
  authRouter.use('/riders', riderRoutes);
  authRouter.use('/trainers', trainerRoutes);
  authRouter.use('/vet', vetRoutes);
  authRouter.use('/tack-shop', tackShopRoutes);
  // Equoria-8o83w.1: crafted goods players put on the World shops' shelves.
  authRouter.use('/shop-shelves', shopShelfRoutes);
  // Equoria-e31ko.4: Bridleway Clothiers, show pieces for the rider (Q-DESK-467).
  authRouter.use('/bridleway-clothiers', clothiersRoutes);
  // Equoria-hoawb.3: the signed-in player's own Premium.
  authRouter.use('/premium', premiumRoutes);
  // Equoria-li9s4.4: the other shades the Premium Shop offers a horse (Q-DESK-1210).
  authRouter.use('/premium-shop', horseShadeRoutes);
  // Equoria-li9s4.7: this month's theme tack, for Premium Tokens.
  authRouter.use('/premium-shop', premiumThemeRoutes);
  // Equoria-li9s4.8: one more barn space, for Premium Tokens.
  authRouter.use('/premium-shop', barnSpaceRoutes);
  authRouter.use('/farrier', farrierRoutes);
  authRouter.use('/weekly-tasks', weeklyRewardRoutes);
  authRouter.use('/seasonal-coming-up', seasonalComingUpRoutes);
  authRouter.use('/feed-shop', feedShopRoutes);
  authRouter.use('/inventory', inventoryRoutes);
  authRouter.use('/forum', forumRoutes);
  authRouter.use('/messages', messageRoutes);
  authRouter.use('/help', helpRoutes);
  authRouter.use('/player-blocks', playerBlockRoutes);
  authRouter.use('/friends', friendRoutes);
  authRouter.use('/clubs', clubRoutes);
  authRouter.use('/hall-of-fame', hallOfFameRoutes);
  authRouter.use('/marketplace/shortlist', shortlistRoutes);
  authRouter.use('/marketplace', marketplaceRoutes);
  // Who may train is the training module's rule, which users cannot import
  // (training already imports users), so it is handed in (Equoria-k219j).
  const trainingRules = { trainingRefusalReason, horseIdsWithTrainer };
  authRouter.use(
    '/next-actions',
    createNextActionsRoutes({
      horseLevelForShow,
      horseLevelSelect,
      overallConformationOrNull,
      rankRuleOf,
      // The port's name for it; this one also holds the breed of a Registry Championship.
      showEventSelect: showEntryRuleSelect,
      entryWindowWhere,
      ...trainingRules,
    }),
  );
  authRouter.use('/while-you-were-gone', createWyagRoutes(trainingRules));
  authRouter.use('/shows', showRoutes);
  authRouter.use('/bank', bankRoutes);
  authRouter.use('/crafting', craftingRoutes);
  // Equoria-t4ekc.1: no page calls it, and the job stays closed, until Equoria-t4ekc.5.
  authRouter.use('/herbalist', herbalistRoutes);
  authRouter.use('/news', newsRoutes);

  // Groom management system
  // Daily care ("groom horse") is mounted before /grooms so its paths are never
  // claimed by a groom-id route.
  authRouter.use('/grooms/care', groomCareRoutes);
  authRouter.use('/grooms', groomRoutes);
  authRouter.use('/groom-assignments', groomAssignmentRoutes);
  // /groom-handlers (GET /horse/:horseId, the horse's groom as show handler) was retired:
  // owner ruling q151, GET /groom-assignments already names each horse's groom (Equoria-s6cd0).
  authRouter.use('/groom-salaries', groomSalaryRoutes);
  authRouter.use('/groom-marketplace', groomMarketplaceRoutes);

  // Advanced game features
  // Equoria-a7f1p: /flags (the old 9-flag roster's definitions, a care-pattern
  // report and a health stub) was removed: the 20-trait roster replaced the flags
  // (owner rulings 2026-10-21, 2026-10-27) and q152 removed trait reports.
  authRouter.use('/leaderboards', leaderboardRoutes);

  // Equoria-a7f1p: GET /horses/:id/environmental-analysis, the last advanced
  // epigenetic route, was removed (owner rulings 2026-10-16 no environment effects,
  // 2026-10-27 new trait roster, 2026-10-28 q152 no trait reports for players).
  // Equoria-a7f1p: /epigenetic-traits/* and the enhanced trait reports
  // (trait history, timeline, stable report, comparison, export) were removed
  // (owner ruling 2026-10-28, q152: no trait reports for players).

  // Equoria-tt62f.2 (Phase 3j Q-3J #1): /optimization and /memory enterprise APM
  // routes were retired (zero Steward, frontend, E2E, or CI callers). Steward
  // operational health continues to read memoryResourceManagementService and
  // the response packing metrics directly via staffServerHealthController
  // (Equoria-tt62f.5: those metrics live in the staff module now).

  // ADMIN ROUTES (Admin role required)
  // Equoria-wbt8l: the News Desk; per-type rules live in the news module.
  adminRouter.use('/news', newsDeskRoutes);
  adminRouter.use('/custom-barns', adminCustomBarnRouter);
  // Equoria-m1wpx: the Head Admin's weekly task and theme publishing (owner only).
  adminRouter.use('/weekly-tasks', weeklyTaskAdminRoutes);
  // Equoria-li9s4.2: the Owner gives a player Premium Tokens and takes them back (owner only).
  adminRouter.use('/premium-tokens', premiumTokenAdminRoutes);
  // Equoria-hoawb.3: the Owner gives, extends, changes and ends Premium (Q-DESK-1044).
  adminRouter.use('/premium-memberships', premiumMembershipAdminRoutes);
  adminRouter.use('/', adminRoutes);

  // STAFF ROUTES (Equoria-puj1e.1) — the Steward's Office API. Deliberately
  // NO requireRole here: a non-staff caller must get the ordinary unknown-route
  // 404, which the per-route staff guards (requireStaffRole /
  // requireStaffCapability) decide after re-reading the role from the DB.
  const staffRouter = express.Router();
  staffRouter.use(authenticateToken);
  staffRouter.use(csrfProtection);
  staffRouter.use('/', staffRoutes);
  // Nothing under /api/v1/staff falls through to the /api/v1 authRouter
  // (STAFF-CR-05): an unmatched staff path ends here with the same handler
  // app.mjs mounts as its catch-all, so the answer is the ordinary 404.
  staffRouter.use(createNotFoundHandler({ spaHtml: null, logger }));

  return { publicRouter, authRouter, adminRouter, staffRouter };
}

// Equoria-7p4xe: the public `/api/v1/breeds` mount (no auth — needed for
// onboarding before login) serves the GET-only `breedPublicRoutes`. Breed
// CREATION (POST) is NOT public: it lives on the authRouter `/breeds` mount
// above and is gated by `requireRole('admin')` + CSRF in breedRoutes.mjs.
// An anonymous POST /api/v1/breeds finds no route on this GET-only public
// router and falls through to the authRouter `/breeds` mount, where
// `authenticateToken` rejects it (401). Re-exported under the original name so
// the composition root mounts it without re-importing the route module.
export { breedPublicRoutes as breedRoutes };
