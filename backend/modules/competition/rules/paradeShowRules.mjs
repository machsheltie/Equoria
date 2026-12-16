/**
 * paradeShowRules.mjs (Equoria-bb4i2)
 *
 * The pure arithmetic of a Parade score: no database, no clock, no randomness.
 * The settlement (services/paradeShowScoring.mjs) reads the inputs at the
 * scheduled run and hands them to these rules. Design: Presentation scoring
 * design (vault 05_Rulings_and_Scratch, section 3, approved 2026-12-15).
 *
 * Owner rulings (Stacey):
 *   10-15                    40% Presentation / 30% movement / 20% temperament /
 *                            10% conformation (P-1).
 *   Q-DESK-450 (2026-12-07)  A Parade never reads a horse's normal traits (P-5):
 *                            no Heart luck floor, no trait percentages, no rider
 *                            item matched against a trait.
 *   Q-DESK-463 (2026-12-07)  The Parade temperament row: + Calm, Steady, Bold,
 *                            Spirited, Willing, Driven = 20; 0 Independent, Lazy =
 *                            10; - Nervous, Reactive, Stubborn, Aggressive = 0
 *                            (P-3). The ridden +/-5% matrix is not also applied.
 *   Q-DESK-483 (2026-12-07)  A gaited horse's special gaits count as one fifth
 *                            gait (P-2, as Conformation).
 *   Q-DESK-549 (2026-12-09)  Presentation (0-100) = grooming points (each groomed
 *                            date of the 7 before the run, 50/7 each, up to 50)
 *                            plus rider points (the rider's stars x 10) (P-27).
 *                            Nothing else about the rider counts (P-27d).
 *   Q-DESK-550 / 515         Decorations are a bonus on top, at full size, before
 *                            health and luck; not part of Presentation (P-26).
 *   Q-DESK-485 / 519..522    Store-bought decorations 2.5 each; up to four, all
 *                            different (P-14..P-14e).
 *   Q-DESK-625 (2026-12-11)  Riding tack adds nothing in a Parade (P-28).
 *   Q-DESK-627 (2026-12-11)  The rider assigned on run night counts; none = 0
 *                            rider points (P-27e).
 *
 * Launch gate P-14a / B-4 (DERIVED from Q-DESK-485): no decoration scores until
 * at least four ordinary store decorations are on sale for coins. Today every
 * decoration is comingSoon, so decoration points are 0 for every horse.
 */

import { tackCatalogItems } from '../../economy/index.mjs';
import { conformationTemperamentRow } from './conformationShowRules.mjs';

/** The outer weights (P-1). Temperament is paid as points (P-3). */
export const paradeScoreWeights = Object.freeze({
  presentation: 0.4,
  movement: 0.3,
  conformation: 0.1,
});

/**
 * Q-DESK-463: the Parade row has the same members as the Conformation row
 * (Positive / Neutral / Negative); only the points differ.
 */
const paradeTemperamentPointsByEffect = Object.freeze({ 1: 20, 0: 10, '-1': 0 });

/**
 * @param {unknown} temperament
 * @returns {number|null} 20, 10 or 0; null when it is not one of the 12.
 */
export function paradeTemperamentPoints(temperament) {
  if (typeof temperament !== 'string' || !Object.hasOwn(conformationTemperamentRow, temperament)) {
    return null;
  }
  return paradeTemperamentPointsByEffect[conformationTemperamentRow[temperament]];
}

/** P-27a: about 7 points a groomed date (50/7), up to 50 over the 7-date window. */
export const paradeGroomingRule = Object.freeze({ windowDays: 7, max: 50 });

/**
 * @param {number} groomedDays - distinct groomed Eastern dates in the window
 * @returns {number} 0..50, fractions kept (only the final score is rounded)
 */
export function paradeGroomingPoints(groomedDays) {
  const days = Math.max(0, Math.min(paradeGroomingRule.windowDays, groomedDays));
  return (days * paradeGroomingRule.max) / paradeGroomingRule.windowDays;
}

/** P-27b: 10 points a star. */
export const paradeRiderPointsPerStar = 10;

/**
 * @param {number} stars - the run-night rider's stars, 0 when none is assigned (P-27e)
 * @returns {number} 0..50
 */
export function paradeRiderPoints(stars) {
  return Math.max(0, Math.min(5, stars)) * paradeRiderPointsPerStar;
}

/** P-14, P-14b, P-14e: store-bought points, at most four, all different. */
export const paradeDecorationRule = Object.freeze({ storeBoughtPoints: 2.5, maxPlaces: 4 });

/** The catalogue's decorations, by id. */
const decorationById = new Map(tackCatalogItems('decorative').map(item => [item.id, item]));

/**
 * P-14a launch gate: at least four ordinary store decorations on sale for coins
 * (not comingSoon, not a monthly-theme item).
 * @param {Array<object>} [catalog]
 * @returns {boolean}
 */
export function paradeDecorationsScoringOpen(catalog = tackCatalogItems('decorative')) {
  const onSale = catalog.filter(
    item => item.category === 'decorative' && !item.comingSoon && !item.monthlyThemeItem,
  );
  return onSale.length >= paradeDecorationRule.maxPlaces;
}

/**
 * The decoration bonus (P-26, P-14b, section 3.4): the first four different
 * catalogue decorations in `tack.decorations`, 2.5 each, only while the launch
 * gate holds. An id outside the catalogue and a repeat score nothing.
 *
 * @param {unknown} tack - Horse.tack (JSONB); decorations live in `tack.decorations`
 * @param {{ gateOpen: boolean }} options
 * @returns {{ gateOpen: boolean, worn: string[], points: number }}
 */
export function paradeDecorationPoints(tack, { gateOpen }) {
  const listed =
    tack !== null && typeof tack === 'object' && Array.isArray(tack.decorations)
      ? tack.decorations
      : [];
  const worn = [];
  for (const id of listed) {
    if (worn.length >= paradeDecorationRule.maxPlaces) {
      break;
    }
    if (decorationById.has(id) && !worn.includes(id)) {
      worn.push(id);
    }
  }
  const points = gateOpen ? worn.length * paradeDecorationRule.storeBoughtPoints : 0;
  return { gateOpen, worn, points };
}

/**
 * The Parade base before the health and luck percentages (section 3.1):
 * 0.40 x Presentation + 0.30 x movement + temperament points + 0.10 x
 * conformation + decoration points. Not rounded; no cap (decorations may lift
 * it past 100).
 *
 * @param {{ presentation: number, movement: number, temperamentPoints: number,
 *   conformation: number, decorationPoints: number }} parts
 * @returns {number}
 */
export function paradeBaseScore({
  presentation,
  movement,
  temperamentPoints,
  conformation,
  decorationPoints,
}) {
  return (
    paradeScoreWeights.presentation * presentation +
    paradeScoreWeights.movement * movement +
    temperamentPoints +
    paradeScoreWeights.conformation * conformation +
    decorationPoints
  );
}
