/**
 * showTraitRules.mjs (Equoria-suky9, owner ruling Q-DESK-599 A, 2026-12-11)
 *
 * Which traits a discipline's public trait list names. A show's list names every trait that
 * changes the score THERE, built from the same rules the scorer uses: each entry below pairs
 * a trait with the exact discipline test its own scoring rule applies (the function its
 * percent term calls), so the list and the scorer read one rule and cannot drift. A new trait
 * whose score effect depends on the discipline is added here, and
 * __tests__/disciplineConfigListsOnlyAppliedTraits.test.mjs fails until it is, because it
 * scores the real scorer and compares.
 *
 * A trait whose show effect does not depend on the discipline is not a discipline's trait: it
 * follows the rider (Competitive, Fearful, Insecure), a roll (Heart, Skittish) or another
 * penalty (Resilient), in every ridden discipline alike. They are named in
 * `showTraitsNotTiedToDiscipline` so the set of scoring traits is accounted for in full (the
 * test checks it against the trait effect matrix).
 */

import { biddableFavorsDiscipline, biddableTraitKey } from './biddableAffinity.mjs';
import { braveFavorsDiscipline, braveTraitKey } from './braveAffinity.mjs';
import { confidentSteadiesDiscipline, confidentTraitKey } from './confidentComposure.mjs';
import { excitableAppliesInDiscipline, excitableTraitKey } from './excitablePenalty.mjs';
import { fragileAppliesInDiscipline, fragileTraitKey } from './fragilePenalty.mjs';
import { isKnownDiscipline } from './disciplineRules.mjs';

/**
 * Traits whose score effect depends on the discipline. `raises` / `lowers` is the direction
 * the trait moves the score where `appliesIn` holds; `appliesIn` is the scorer's own test.
 */
export const disciplineShowTraitRules = Object.freeze([
  Object.freeze({
    trait: biddableTraitKey,
    direction: 'raises',
    appliesIn: biddableFavorsDiscipline,
  }),
  Object.freeze({ trait: braveTraitKey, direction: 'raises', appliesIn: braveFavorsDiscipline }),
  Object.freeze({
    trait: confidentTraitKey,
    direction: 'raises',
    appliesIn: confidentSteadiesDiscipline,
  }),
  Object.freeze({
    trait: excitableTraitKey,
    direction: 'lowers',
    appliesIn: excitableAppliesInDiscipline,
  }),
  Object.freeze({
    trait: fragileTraitKey,
    direction: 'lowers',
    appliesIn: fragileAppliesInDiscipline,
  }),
]);

/**
 * Traits that change a ridden show score the same way in every discipline (or not at all
 * without a rider or a roll), so no discipline names them, each with why.
 */
export const showTraitsNotTiedToDiscipline = Object.freeze({
  heart: 'raises the lowest luck roll to 5%, in every discipline',
  competitive: 'adds 3% only with a Competitive rider, in every ridden discipline',
  fearful: 'takes 3% only with a Daring or Competitive rider, in every ridden discipline',
  insecure: 'takes 3% only with a Daring or Competitive rider, in every ridden discipline',
  skittish: 'a 20% chance of -5% a show, in every ridden discipline',
  resilient: 'cancels one other negative trait penalty, in every ridden discipline',
});

/**
 * The traits one discipline's public list names.
 * @param {string} discipline - one of the 24 competition disciplines
 * @returns {{ favored: string[], penalized: string[] }} traits that raise / lower the score
 *   there, in the order of `disciplineShowTraitRules`
 */
export function showTraitLists(discipline) {
  if (!isKnownDiscipline(discipline)) {
    throw new Error(`Unknown discipline: ${discipline}`);
  }
  const applying = disciplineShowTraitRules.filter(rule => rule.appliesIn(discipline));
  return {
    favored: applying.filter(rule => rule.direction === 'raises').map(rule => rule.trait),
    penalized: applying.filter(rule => rule.direction === 'lowers').map(rule => rule.trait),
  };
}
