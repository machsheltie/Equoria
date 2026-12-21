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
 *   Equoria-uhk47 / B-9      Decoration rarity tiers (Q-DESK-519: Common 2.5, Uncommon
 *                            3, Rare 3.5, Ultra Rare 4, Legendary 5; one fixed tier
 *                            per design, Q-DESK-520), Glitter Spray as a seven-day
 *                            effect that takes one of the four places (Q-DESK-486,
 *                            522, 523).
 *
 * Launch gate P-14a / B-4 (DERIVED from Q-DESK-485): no decoration scores until
 * at least four ordinary store decorations are on sale for coins. Since
 * Equoria-6y89o (2026-12-21) the five store decorations are on sale (not
 * comingSoon), so the gate is open with the real catalogue.
 */

import {
  glitterSprayActiveOn,
  glitterSprayDayIndex,
  ordinaryDecorationIds,
  paradeItemPlaces,
  tackCatalogItems,
} from '../../economy/index.mjs';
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
export const paradeDecorationRule = Object.freeze({
  storeBoughtPoints: 2.5,
  maxPlaces: paradeItemPlaces,
});

/**
 * P-14c (Q-DESK-519): the points of each rarity tier. A design carries one tier
 * in its catalogue entry's `rarity`; a store-bought design has none and is worth
 * `paradeDecorationRule.storeBoughtPoints` (the same as Common).
 */
export const paradeDecorationRarityPoints = Object.freeze({
  common: 2.5,
  uncommon: 3,
  rare: 3.5,
  ultraRare: 4,
  legendary: 5,
});

/**
 * The points of one catalogue decoration: its tier's points, 2.5 when it has no
 * tier (store-bought), null when its tier is not one of the five (no value is
 * invented for it).
 * @param {{ rarity?: unknown }} item
 * @returns {number|null}
 */
function decorationPointsOf(item) {
  if (item.rarity === undefined || item.rarity === null) {
    return paradeDecorationRule.storeBoughtPoints;
  }
  return typeof item.rarity === 'string' && Object.hasOwn(paradeDecorationRarityPoints, item.rarity)
    ? paradeDecorationRarityPoints[item.rarity]
    : null;
}

/** The catalogue's decorations, by id. */
const defaultDecorationCatalog = tackCatalogItems('decorative');

/**
 * P-14a launch gate: at least four ordinary store decorations on sale for coins
 * (not comingSoon, not a monthly-theme item).
 * @param {Array<object>} [catalog]
 * @returns {boolean}
 */
export function paradeDecorationsScoringOpen(catalog = defaultDecorationCatalog) {
  const onSale = catalog.filter(
    item => item.category === 'decorative' && !item.comingSoon && !item.monthlyThemeItem,
  );
  return onSale.length >= paradeDecorationRule.maxPlaces;
}

/**
 * The decoration bonus (P-26, P-14..P-14e, section 3.4, design B-9): the sum of the
 * points of the horse's Parade items, only while the launch gate holds.
 *
 *  - Ordinary decorations are the different catalogue decorations in
 *    `tack.decorations`, each worth its design's tier points (2.5 when store-bought).
 *    An id outside the catalogue, a repeat, a tier outside the five, and Glitter
 *    Spray listed there score nothing.
 *  - Glitter Spray is a store-bought 2.5 only while its week runs on `runDayIndex`
 *    (the spray day plus six, Eastern), and it holds one of the four places, so
 *    at most three ordinary decorations count beside it.
 *
 * @param {unknown} tack - Horse.tack (JSONB); decorations live in `tack.decorations`,
 *   the spray in `tack.glitterSpray`
 * @param {{ gateOpen: boolean, runDayIndex?: number|null, catalog?: Array<object> }} options
 *   runDayIndex: the Eastern game day of the scheduled run; without one no week runs.
 * @returns {{ gateOpen: boolean, worn: string[], points: number,
 *   glitterSpray?: { active: boolean, sprayedDayIndex: number } }}
 */
export function paradeDecorationPoints(
  tack,
  { gateOpen, runDayIndex = null, catalog = defaultDecorationCatalog },
) {
  const pointsById = new Map();
  for (const item of catalog) {
    const points = item.category === 'decorative' ? decorationPointsOf(item) : null;
    if (points !== null) {
      pointsById.set(item.id, points);
    }
  }
  const sprayedDayIndex = glitterSprayDayIndex(tack);
  const glitterActive = glitterSprayActiveOn(tack, runDayIndex);
  const places = paradeDecorationRule.maxPlaces - (glitterActive ? 1 : 0);
  const worn = ordinaryDecorationIds(tack)
    .filter(id => pointsById.has(id))
    .slice(0, places);
  const wornPoints = worn.reduce((sum, id) => sum + pointsById.get(id), 0);
  const glitterPoints = glitterActive ? paradeDecorationRule.storeBoughtPoints : 0;
  return {
    gateOpen,
    worn,
    points: gateOpen ? wornPoints + glitterPoints : 0,
    ...(sprayedDayIndex === null
      ? {}
      : { glitterSpray: { active: glitterActive, sprayedDayIndex } }),
  };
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
