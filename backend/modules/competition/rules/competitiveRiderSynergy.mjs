/**
 * competitiveRiderSynergy.mjs (Equoria-8fvwf)
 *
 * Competitive (Ultra Rare, positive; owner ruling 2026-12-07, Q-DESK-444): an active
 * Competitive horse scores +3% in a ridden show only when the rider actually assigned to it
 * for that show has the canonical Competitive personality. With a Daring, Methodical or
 * Intuitive rider, or with no rider, it adds 0%. A trainer's or groom's personality never
 * counts: only the rider passed in from the entry's active RiderAssignment is read.
 *
 * The term is its own percent, separate from the rider's discipline-affinity bonus
 * (riders/services/riderBonus.mjs), so a Competitive rider in a discipline it has an
 * affinity for gives both, each once. Conformation and parade are groom-handled classes
 * that never use a horse's normal traits (ruling 2026-12-07, Q-DESK-450), so they get 0;
 * so does a legacy discipline outside the 24, as it does for Biddable. Training is never
 * touched: nothing in training reads this rule.
 */

import { hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';
import { isKnownDiscipline, parseTraitRuleOptions } from './disciplineRules.mjs';

/** The stored trait id of Competitive. */
export const competitiveTraitKey = 'competitive';

/** The canonical stored rider personality Competitive pairs with. */
export const competitiveRiderPersonality = 'competitive';

/** What an active Competitive adds, in percent, with a Competitive rider. */
export const competitiveBonusPercent = 3;

/**
 * Is Competitive active? Only a revealed, switched-on Competitive counts: it must be in
 * the positive list (hidden and dormant are not) and never also hidden.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveCompetitive(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).positive.includes(competitiveTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(competitiveTraitKey)
  );
}

/**
 * Is this rider one Competitive pairs with? Only a working (not retired) rider whose
 * stored personality is exactly the canonical Competitive value.
 * @param {unknown} rider - the Rider row of the entry's active assignment, or null
 * @returns {boolean}
 */
export function isCompetitiveRider(rider) {
  return (
    rider !== null &&
    typeof rider === 'object' &&
    rider.retired !== true &&
    rider.personality === competitiveRiderPersonality
  );
}

const competitiveOptionKeys = Object.freeze(['discipline', 'active', 'rider', 'showType']);

/**
 * The Competitive percent term for one entry: +3 for an active Competitive horse ridden
 * by a Competitive rider in a ridden show in one of the 24 competition disciplines,
 * otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Competitive is active on the horse
 * @param {unknown} [options.rider] - the Rider row of the entry's active assignment, or null
 * @param {string|null} [options.showType] - the show's type; a stored show is always
 *   'ridden', 'conformation' or 'parade', and only 'ridden' can carry the term
 * @returns {number}
 */
export function competitivePercent(options, ...extra) {
  const { discipline, active, ridden } = parseTraitRuleOptions(
    'competitivePercent',
    options,
    extra.length,
    competitiveOptionKeys,
  );
  if (!active || !ridden || !isKnownDiscipline(discipline) || !isCompetitiveRider(options.rider)) {
    return 0;
  }
  return competitiveBonusPercent;
}
