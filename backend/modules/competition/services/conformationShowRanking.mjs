/**
 * The placings of a Conformation Show (Equoria-ywt9y.1; owner rulings Q-DESK-880 and
 * Q-DESK-991): horses are placed only against their own age class, and what a place wins
 * follows from the place in the class. Pure: the settlement (conformationShowRun.mjs) reads
 * the entries and writes the awards.
 */

import { computePlacementAwards } from '../rules/competitionRewards.mjs';
import { conformationClasses } from '../rules/conformationClassRules.mjs';
import { rankScoredEntries } from './competitionScoring.mjs';
import { calculateConformationShowScore, resolveReward } from './conformationShowScoring.mjs';

/**
 * Rank each age class on its own, youngest class first, and give every horse its place's
 * awards. A class nobody is in is not there.
 *
 * @param {Array<object>} frozen - the show's frozen entries, each with its `ageClass`
 * @param {Set<number>} presentHorseIds - the horses that still have a row
 * @param {() => number} rng - the luck source of the tie re-rolls
 * @returns {{ classes: Array<Array<object>>, tieRolls: Map<number, Array<object>> }}
 */
export function rankConformationClasses(frozen, presentHorseIds, rng) {
  const tieRolls = new Map();
  const onTieRoll = ({ horseId, round, roll }) => {
    if (!tieRolls.has(horseId)) {
      tieRolls.set(horseId, []);
    }
    tieRolls.get(horseId).push({ round, roll });
  };
  const classes = conformationClasses
    .map(({ key }) => frozen.filter(f => f.ageClass === key))
    .filter(entries => entries.length > 0)
    .map(entries => {
      const scored = entries.map(f => {
        const score = calculateConformationShowScore(f);
        return { entry: { horseId: f.horseId }, f, calc: score, score: score.finalScore };
      });
      return rankScoredEntries(scored, rng, onTieRoll).map(({ f, calc }, i) => ({
        horse: { id: f.horseId },
        // A horse deleted while the show was held keeps its place: its entrant is paid, but no
        // row can reference it (Equoria-cjz1j.1).
        horseGone: !presentHorseIds.has(f.horseId),
        f,
        calc,
        finalScore: calc.finalScore,
        entrantUserId: f.entrantUserId,
        placement: i + 1,
        reward: resolveReward(i + 1),
        horsePoints: computePlacementAwards(i + 1).horseXp,
        horsePointsReason: `Competition: ${computePlacementAwards(i + 1).ordinal} place in conformation`,
      }));
    });
  return { classes, tieRolls };
}
