/**
 * What a trainer's stars add to a horse's training (Equoria-p5mcw.2).
 *
 * Owner ruling Q-DESK-974 A (2026-12-21): "every training still gives +5; higher-star
 * trainers add 1 extra point now and then: 1 star never, 2 stars every 16 trainings,
 * 3 stars every 8, 4 stars every 6, 5 stars every 4 (0/1/2/3/4 extra over 18 trainings)."
 *
 * Each session earns the share of the trainer who ran it, and the shares wait on the
 * horse (Horse.trainerStarCarry) until they make a whole point. That point goes to the
 * discipline trained in the session that completes it. A point is 48 shares, the
 * smallest number 16, 8, 6 and 4 all divide, so everything stays a whole number.
 *
 * The training transaction and the training status both come here, so the preview is
 * what the session adds. The part-point is hidden: never send it to a player.
 *
 * Pure arithmetic: no database.
 */

const sharesPerPoint = 48;

/** The shares one session earns, by the trainer's star level. */
const sharesByStarLevel = Object.freeze({
  rookie: 0,
  novice: 3,
  intermediate: 6,
  advanced: 8,
  expert: 12,
});

/**
 * Add the trainer's share to a session's gain. At most one extra point a session: the
 * largest sum is 47 + 12.
 *
 * Throws on an unknown star level or an impossible carry, so a read that forgot to
 * select the hidden column fails instead of counting as nothing waiting.
 *
 * @param {{base:number, eagerLearner:number, total:number}} disciplineGain - from
 *   disciplineGainBreakdown
 * @param {{starLevel:string, carry:number}} trained - the star level of the trainer
 *   running the session, and the horse's trainerStarCarry before it
 * @returns {{disciplineGain:{base:number, eagerLearner:number, trainerStars?:number,
 *   total:number}, carryAfter:number}} trainerStars is present only when a point arrives
 */
export function addTrainerStarGain(disciplineGain, { starLevel, carry }) {
  if (typeof starLevel !== 'string' || !Object.hasOwn(sharesByStarLevel, starLevel)) {
    throw new Error(`Unknown trainer star level: ${String(starLevel)}`);
  }
  if (!Number.isInteger(carry) || carry < 0 || carry >= sharesPerPoint) {
    throw new Error(`Impossible trainerStarCarry: ${String(carry)}`);
  }
  const shares = carry + sharesByStarLevel[starLevel];
  if (shares < sharesPerPoint) {
    return { disciplineGain, carryAfter: shares };
  }
  return {
    disciplineGain: { ...disciplineGain, trainerStars: 1, total: disciplineGain.total + 1 },
    carryAfter: shares - sharesPerPoint,
  };
}
