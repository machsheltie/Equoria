/**
 * The port the familiarity service reads a foal's care schedule through, and the one
 * check it makes with it (Equoria-40uae.4).
 *
 * Which activities a foal's groom may do on a given day is the grooms module's schedule
 * (modules/grooms/services/foalCareSchedule.mjs, foalCareToday), the same one the
 * "groom horse" press checks. The grooms module imports the horses barrel, so horses
 * cannot import grooms without a module cycle. The app layer hands the horses module the
 * schedule once at start-up: backend/app/routers.mjs calls registerFoalCareSchedule (as it
 * does for the staff module's ports).
 *
 * Fails closed (Equoria-masgo): until registered, foalEnrichmentDoneTx throws rather than
 * answer "no enrichment", so Playful can never silently stop applying. A script or test
 * that grooms a foal with an active Playful trait (accrueStaffFamiliarityTx with
 * foalEnrichment) without loading backend/app/routers.mjs therefore throws; it must load the
 * app or call registerFoalCareSchedule(foalCareToday) from the grooms barrel first.
 * Proved by backend/__tests__/foalCarePort.integration.test.mjs.
 */

import { gameDayBounds } from '../../../utils/gameTime.mjs';

let foalCareToday = null;

/**
 * @param {(dateOfBirth: Date|string|null, now: Date) =>
 *   ({activities: Array<{id: string}>}|null)} schedule - the grooms module's foalCareToday
 */
export function registerFoalCareSchedule(schedule) {
  foalCareToday = schedule;
}

/** The ids of the activities the schedule offers on `now`'s game day; empty for a grown horse. */
function foalActivitiesOnOffer(dateOfBirth, now) {
  if (!foalCareToday) {
    throw new Error('The foal care schedule was not registered at start-up');
  }
  return (foalCareToday(dateOfBirth, now)?.activities ?? []).map(activity => activity.id);
}

/**
 * Whether the groom did one of the day's foal care activities with the horse on `now`'s
 * Eastern game day: a groom interaction of this pair on that day whose activity the foal
 * care schedule offers the horse that day. The "groom horse" press writes that interaction
 * in its transaction before it accrues the pair's day, so the familiarity service reads
 * the enrichment for itself rather than taking a caller's word for it.
 *
 * @param {object} tx - a Prisma transaction client
 * @param {{horseId:number, groomId:number, dateOfBirth:Date|string|null, now:Date}} input
 * @returns {Promise<boolean>}
 * @throws {Error} when the schedule was not registered at start-up
 */
export async function foalEnrichmentDoneTx(tx, { horseId, groomId, dateOfBirth, now }) {
  const offered = foalActivitiesOnOffer(dateOfBirth, now);
  if (offered.length === 0) {
    return false;
  }
  const { start, end } = gameDayBounds(now);
  const done = await tx.groomInteraction.findFirst({
    where: {
      foalId: horseId,
      groomId,
      timestamp: { gte: start, lt: end },
      interactionType: { in: offered },
    },
    select: { id: true },
  });
  return done !== null;
}
