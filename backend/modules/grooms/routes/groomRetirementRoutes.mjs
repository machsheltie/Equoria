/**
 * Groom retirement-management sub-router (Equoria-8mdpc god-file split).
 *
 * Mounted under the parent `groomRoutes.mjs` (which is mounted at `/grooms`),
 * so the route below resolves to:
 *   POST /grooms/:id/retirement/process   — CLOSED to players (403)
 *
 * GET /grooms/retirement/statistics and GET /grooms/:id/retirement/eligibility
 * were retired (Equoria-s6cd0): no screen called them, and they handed players
 * raw code names (the eligibility reasons alreadyRetired / notScheduled /
 * ageUnknown / notEligible and the retirementReason keys), which owner ruling
 * 2026-10-23 forbids; the statistics were a player report (q152). The game's own
 * weekly career job still checks eligibility in-process
 * (groomCareerProgressionService -> checkRetirementEligibility), and a player
 * hears of a retirement by notification.
 *
 * Route ordering: the two-segment `/retirement/*` collection route and the
 * three-segment `/:id/retirement/*` resource routes differ in segment count
 * and pattern, so Express cannot confuse them and mount order relative to the
 * parent's `/:id/...` routes is not load-bearing.
 *
 * EQUORIA-M9LZ1 — WHAT CHANGED HERE AND WHY
 *   The owner ruled (2026-09-08) that "players don't retire grooms" and that a
 *   groom's retirement age "is not known until the week they retire". Two of
 *   this router's four routes existed to do exactly the opposite:
 *
 *   1. `POST /:id/retirement/process` let any player retire any groom on their staff,
 *      with a `force` flag that skipped the eligibility check entirely. It is
 *      now a 403 (see below).
 *   2. `GET /retirement/approaching` returned the caller's grooms within one
 *      week of retiring, with the per-groom `weeksUntilRetirement` countdown
 *      attached. That IS the forbidden disclosure, so the route is deleted along
 *      with the `getGroomsApproachingRetirement` service function behind it. No
 *      frontend client called it (`frontend/src/lib/api/grooms.ts` has no
 *      retirement call at all) and no E2E spec referenced it.
 *
 *   `GET /:id/retirement/eligibility` survived then, but the service behind it no
 *   longer returns `weeksUntilRetirement` or `noticeRequired` — both let a client
 *   that knows `careerWeeks` recover the hidden age by subtraction.
 *   `GET /retirement/statistics` survived then without its `approachingRetirement`
 *   count, for the same reason. (Both routes were retired later: Equoria-s6cd0.)
 */

import express from 'express';
import { mutationRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../../utils/logger.mjs';

const router = express.Router();

/**
 * POST /grooms/:id/retirement/process — CLOSED to players (owner ruling
 * 2026-09-08, Equoria-m9lz1: "Players don't retire grooms. Grooms retire
 * automatically at a randomly selected age by the game.").
 *
 * It ran `param('id')` + `body('reason')` + `body('force')` validators then
 * `requireOwnership('groom')` and handed all three straight to
 * `processRetirement(groomId, reason, force)`. Ownership answers "is this my
 * groom", never "may this groom's career be ended" — the same confusion the
 * 2026-09-05 audit closed for free horse creation (Finding 2, `POST /horses`)
 * and Equoria-9tque closed for horse deletion (`DELETE /horses/:id`). Worse,
 * `force: true` bypassed the eligibility check entirely, and the service it
 * called then ran `groomAssignment.deleteMany({ where: { groomId } })` — so one
 * player request destroyed that groom's whole assignment history and detached
 * every past `GroomInteraction` from the assignment that produced it. It was the
 * only remaining path in the codebase that destroyed assignment history and the
 * only one a player could trigger.
 *
 * 403 follows Finding 2 and Equoria-9tque, not Finding 3's 410: `/grooms/:id` is
 * not gone; only the permission to end a career is withdrawn. The rejection sits BEHIND the
 * authRouter's `authenticateToken` (so an anonymous POST is still 401) and
 * BEFORE the validators and `requireOwnership`, so it is payload- and
 * id-independent: a groom on your staff, a groom on another player's staff, an id
 * that does not exist and a malformed id all produce byte-identical responses, and
 * the route cannot be used as an existence or engagement oracle.
 * (Equoria-ypb7d.2: this said "a groom you own, a groom another player owns".
 * Players never own grooms. The oracle property being described is unaffected.)
 *
 * The retained legitimate path is the game's own:
 * `groomRetirementService.processWeeklyCareerProgression` →
 * `processRetirement`, which retires a groom when it reaches its hidden
 * retirement age and notifies the player in the same transaction.
 *
 * `mutationRateLimiter` is kept on the closed route, matching the three other
 * closed/deprecated write routes in this codebase (`POST /horses`,
 * `DELETE /horses/:id`, and competition's two 410s): a refusal is still a
 * response, and a route that answers without a limiter is a free amplifier for
 * anyone hammering it. This was the only one of the four without it
 * (Equoria-m9lz1 fix round 3, finding 7). It sits before the handler so the 403
 * carries rate-limit headers like every other mutation on this router.
 *
 * Locked by __tests__/groomRetirementEndpointClosed.integration.test.mjs, whose
 * matcher needs the words "cannot be retired" — reword the message with it.
 *
 * ON THE PROMISE IN THE MESSAGE (Equoria-m9lz1 fix round 3, finding 6): it used
 * to end "you will hear about it in time to take on someone new", which promised
 * ADVANCE warning. There is none, by design — `processRetirement` writes the
 * `groomRetired` notification in the SAME transaction that has already ended
 * the assignments, so the player hears afterwards, in the week it happens. The
 * wording now says that, because the alternative is telling a player she will
 * get notice she is never going to get.
 */
router.post('/:id/retirement/process', mutationRateLimiter, (req, res) => {
  logger.warn(
    `[groomRetirementRoutes] Rejected groom retirement attempt by user ${req.user?.id} (Equoria-m9lz1: retirement belongs to the game)`,
  );
  return res.status(403).json({
    success: false,
    message:
      'Grooms cannot be retired. A groom retires on their own when their working years are done, and you will hear about it the week it happens, along with which of your horses are left needing someone.',
  });
});

export default router;
