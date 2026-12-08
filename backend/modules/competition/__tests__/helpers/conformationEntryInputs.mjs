/**
 * One Conformation Show entry's inputs, as the settlement freezes them, built
 * from an in-memory horse and its groom's growth items (Equoria-k1p62.9). For
 * pure tests of what a horse's traits do, or do not do, to a conformation score.
 * Movement, Turnout and Readiness are held at fixed values, health and luck at 0%.
 */

import {
  conformationTemperamentPoints,
  overallConformationOrNull,
} from '../../rules/conformationShowRules.mjs';
import { conformationTackPoints } from '../../rules/tackScoring.mjs';
import { showHandlingFor } from '../../services/conformationShowInputs.mjs';

export function conformationEntryInputs(horse, groomItems) {
  return {
    conformation: overallConformationOrNull(horse.conformationScores),
    movement: 70,
    temperamentPoints: conformationTemperamentPoints(horse.temperament),
    bond: horse.bondScore,
    showHandling: showHandlingFor(groomItems, horse),
    turnout: { days: 3, points: 15 },
    readiness: { familiarityPoints: 5, foalPoints: 5 },
    tackPoints: conformationTackPoints(horse.tack),
    healthPercent: 0,
    luckPercent: 0,
  };
}
