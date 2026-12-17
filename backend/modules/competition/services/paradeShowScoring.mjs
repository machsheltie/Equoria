/**
 * paradeShowScoring.mjs (Equoria-bb4i2)
 *
 * The Parade scorer. A Parade runs through the overnight executor like a ridden
 * show, but it is never scored by the ridden scorer (scoreShowEntries): no
 * discipline stats, training points, riding tack, rider percentage, rider growth
 * items, Heart luck floor or any other horse-trait term reaches it (Q-DESK-450,
 * Q-DESK-549, Q-DESK-625). The arithmetic is in ../rules/paradeShowRules.mjs.
 *
 * final = round( base x (1 + (health% + luck%) / 100) ), luck 1..10 per horse,
 * rolled once per entry in entry order (C-8, P-8), health as every show (P-7a).
 *
 * Broken core data (temperament, conformation or gaits missing or invalid) is
 * never scored on an invented value (Q-DESK-482, section 3.4): the scorer throws,
 * so the executor records a failed try and the show is not published. The
 * hold-and-withdraw procedure of design 2.5 for Parades is not built here.
 */

import { staffLevelStars } from '../../../constants/staffLevels.mjs';
import { healthScorePercent } from '../rules/healthScoring.mjs';
import {
  brokenCoreInputs,
  movementScoreOrNull,
  overallConformationOrNull,
  scheduledRunDayIndex,
} from '../rules/conformationShowRules.mjs';
import {
  paradeBaseScore,
  paradeDecorationPoints,
  paradeDecorationsScoringOpen,
  paradeGroomingPoints,
  paradeRiderPoints,
  paradeTemperamentPoints,
} from '../rules/paradeShowRules.mjs';
import { applyPercentTerms, rollLuckPercent } from './competitionScoring.mjs';

/** The stored score-input payload's version (C-17). */
export const paradeScoreInputsVersion = 'paradeShow-bb4i2-v1';

/** A Parade entry whose horse's core data is broken (Q-DESK-482). */
export class ParadeBrokenDataError extends Error {
  constructor(showId, broken) {
    super(
      `[paradeShowScoring] show ${showId ?? 'unknown'}: not scored, broken core data: ${broken
        .map(b => `horse ${b.horseId} (${b.parts.join(', ')})`)
        .join('; ')}. Restore each value from a saved record; no value is invented.`,
    );
    this.name = 'ParadeBrokenDataError';
    this.broken = broken;
  }
}

/**
 * Score a Parade's entries.
 *
 * @param {Object} input
 * @param {Object} input.show - Show row (id read).
 * @param {Array} input.entries - ShowEntry rows with `horse` (temperament,
 *   conformationScores, gaitScores, tack and the health fields).
 * @param {Map} input.assignmentByHorseId - horseId -> the RiderAssignment active at
 *   the run, with `rider` (P-27e: the run-night rider counts).
 * @param {Map<number, number>} input.groomedDaysByHorseId - horseId -> groomed dates
 *   in the 7 before the scheduled run (P-27a).
 * @param {Map<number, number>} [input.luckPercentByHorseId] - horseId -> luck frozen at the
 *   scheduled run (a held class); a horse with none rolls now.
 * @param {Function} [input.rng] - Luck RNG, called once per entry in entry order.
 * @param {Date} [input.now] - Settlement time, for the horse's health.
 * @param {boolean} [input.decorationsOpen] - The P-14a launch gate.
 * @returns {Array<{entry: Object, score: number, assignment: Object|undefined, breakdown: Object}>}
 */
export function scoreParadeEntries({
  show,
  entries,
  assignmentByHorseId,
  groomedDaysByHorseId,
  luckPercentByHorseId,
  rng = Math.random,
  now = new Date(),
  decorationsOpen = paradeDecorationsScoringOpen(),
}) {
  const broken = entries
    .map(({ horseId, horse }) => ({ horseId, parts: brokenCoreInputs(horse) }))
    .filter(b => b.parts.length > 0);
  if (broken.length > 0) {
    throw new ParadeBrokenDataError(show.id, broken);
  }
  // One luck roll per entry, in entry order (C-8). No trait touches it (C-8a).
  // Glitter Spray's week is judged on the Eastern date of the scheduled run (P-12a, C-15).
  const runDayIndex = show?.closeDate ? scheduledRunDayIndex(show.closeDate) : null;
  const luck = entries.map(e => luckPercentByHorseId?.get(e.horseId) ?? rollLuckPercent(rng));
  return entries.map((entry, entryIndex) => {
    const h = entry.horse;
    const assignment = assignmentByHorseId.get(entry.horseId);
    const riderStars = assignment?.rider ? staffLevelStars(assignment.rider.starLevel) : 0;
    const groomedDays = groomedDaysByHorseId.get(entry.horseId) ?? 0;
    const groomingPoints = paradeGroomingPoints(groomedDays);
    const riderPoints = paradeRiderPoints(riderStars);
    const presentation = groomingPoints + riderPoints;
    const movement = movementScoreOrNull(h.gaitScores);
    const conformation = overallConformationOrNull(h.conformationScores);
    const temperamentPoints = paradeTemperamentPoints(h.temperament);
    const decorations = paradeDecorationPoints(h.tack, { gateOpen: decorationsOpen, runDayIndex });
    const base = paradeBaseScore({
      presentation,
      movement,
      temperamentPoints,
      conformation,
      decorationPoints: decorations.points,
    });
    const healthPercent = healthScorePercent(h, now);
    const luckPercent = luck[entryIndex];
    const score = applyPercentTerms(base, [healthPercent, luckPercent]);
    return {
      entry,
      score,
      assignment,
      breakdown: {
        version: paradeScoreInputsVersion,
        showType: 'parade',
        groomedDays,
        groomingPoints,
        // P-27e / C-17: the rider counted on run night and their stars (null and 0 when none).
        riderId: assignment?.riderId ?? null,
        riderStars,
        riderPoints,
        presentation,
        movement,
        conformation,
        temperamentPoints,
        decorations,
        base,
        healthPercent,
        luckPercent,
        finalScore: score,
      },
    };
  });
}

export default { scoreParadeEntries, paradeScoreInputsVersion };
