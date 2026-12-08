/**
 * skittishStartlePenalty.mjs (Equoria-y1tql)
 *
 * Skittish (Common, negative; owner ruling 2026-12-07, Q-DESK-513 A, approved as written in
 * the bead): "20% chance of -5% in every show entry". In a ridden show in one of the 24
 * competition disciplines, an active Skittish horse's entry draws one startle roll in [0, 1):
 * below 0.20 the entry carries -5%, otherwise 0. No rider, trainer or groom changes it.
 *
 * The roll is drawn by the scorer (scoreShowEntries) from its own rng, after every entry's
 * luck roll, and only for an entry this rule applies to, so a hidden or dormant Skittish draws
 * nothing and moves nothing. The result is recorded in the entry's score inputs inside the
 * show's staged ordering, the same persisted ranking every retry and re-drive of that
 * settlement replays verbatim (Equoria-c7mx0), so the same entry keeps the same result.
 *
 * The term is one of the negative-trait penalties an active Resilient can cancel
 * (rules/resilientCancellation.mjs). Conformation and parade never use a horse's normal traits
 * (Q-DESK-450), so they get 0 and draw no roll; whether Skittish should reach those classes is
 * Equoria-eoa84 (Q-DESK-595). A legacy discipline outside the 24 also gets 0.
 *
 * Skittish's other effects are elsewhere: the Energetic-groom and Daring-rider -1 and the
 * Patient-groom +1 familiarity in horses/services/staffFamiliarityRules.mjs, and switching it
 * off before age 3 with Patient grooming in traits/config/traitRevealSettings.mjs. It has no
 * other effect.
 */

import { dormantTraitKeys, hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';
import { isKnownDiscipline, parseTraitRuleOptions } from './disciplineRules.mjs';

/** The stored trait id of Skittish. */
export const skittishTraitKey = 'skittish';

/** The chance, per entry, that an active Skittish startles. */
export const skittishStartleChance = 0.2;

/** What a startle adds, in percent. */
export const skittishPenaltyPercent = -5;

/**
 * Is Skittish active? Only a revealed, switched-on Skittish counts: it must be in the negative
 * list (hidden and dormant are not) and never also hidden or dormant.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveSkittish(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).negative.includes(skittishTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(skittishTraitKey) &&
    !dormantTraitKeys(epigeneticModifiers).includes(skittishTraitKey)
  );
}

const appliesKeys = Object.freeze(['discipline', 'active', 'showType']);
const percentKeys = Object.freeze([...appliesKeys, 'roll']);

const applies = ({ discipline, active, ridden }) =>
  active && ridden && isKnownDiscipline(discipline);

/**
 * Does this entry draw a startle roll? Only an active Skittish in a ridden show in one of the
 * 24 competition disciplines.
 * @param {{discipline:string, active:boolean, showType?:string|null}} options
 * @returns {boolean}
 */
export function skittishStartleApplies(options, ...extra) {
  return applies(
    parseTraitRuleOptions('skittishStartleApplies', options, extra.length, appliesKeys),
  );
}

/**
 * The Skittish percent term for one entry: -5 when the rule applies and its roll is below
 * 0.20, otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Skittish is active on the horse
 * @param {string|null} [options.showType] - the show's type; only 'ridden' can carry the term
 * @param {number|null} [options.roll] - the entry's startle roll in [0, 1); required when the
 *   rule applies, ignored otherwise
 * @returns {number}
 */
export function skittishPercent(options, ...extra) {
  const parsed = parseTraitRuleOptions('skittishPercent', options, extra.length, percentKeys);
  if (!applies(parsed)) {
    return 0;
  }
  const { roll } = options;
  if (typeof roll !== 'number' || !Number.isFinite(roll) || roll < 0 || roll >= 1) {
    throw new TypeError('[skittishPercent] options.roll must be a number in [0, 1)');
  }
  return roll < skittishStartleChance ? skittishPenaltyPercent : 0;
}
