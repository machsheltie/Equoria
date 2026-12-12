/**
 * excitablePenalty.mjs (Equoria-p0jtz)
 *
 * Excitable (Common, negative; owner ruling 2026-12-07, Q-DESK-444): an active Excitable
 * horse scores -3% in a ridden show in eleven calm or precise disciplines, and 0%
 * everywhere else. It has no health, injury or care-readiness effect. Conformation and
 * parade never use a horse's normal traits (ruling 2026-12-07, Q-DESK-450), so a show
 * whose showType is not 'ridden' always gets 0, whatever discipline name it carries.
 * Excitable's other effect, a -1 daily familiarity with Energetic grooms, is in
 * horses/services/staffFamiliarityRules.mjs.
 *
 * The eleven are listed once, by their canonical DISCIPLINES keys, and resolved to the
 * names a show row carries; a key that is not a real discipline throws at import, so a
 * typo cannot silently drop a discipline.
 */

import { DISCIPLINES } from '../../../constants/schema.mjs';
import { isTraitActive } from '../../traits/index.mjs';
import { parseTraitRuleOptions } from './disciplineRules.mjs';

/** The stored trait id of Excitable. */
export const excitableTraitKey = 'excitable';

/** The canonical discipline keys Excitable penalizes (owner's list, in her order). */
export const excitableDisciplineKeys = Object.freeze([
  'westernPleasure',
  'cutting',
  'roping',
  'hunter',
  'endurance',
  'eventing',
  'dressage',
  'vaulting',
  'combinedDriving',
  'gymkhana',
  'pleasureDriving',
]);

/** What an active Excitable adds, in percent, in one of the eleven. */
export const excitablePenaltyPercent = -3;

const excitableDisciplineNames = new Set(
  excitableDisciplineKeys.map(key => {
    const name = Object.hasOwn(DISCIPLINES, key) ? DISCIPLINES[key] : undefined;
    if (name === undefined) {
      throw new Error(`[excitablePenalty] "${key}" is not a canonical discipline key`);
    }
    return name;
  }),
);

/**
 * Is Excitable active? Only when revealed in its own polarity's list and never also hidden or
 * dormant, as the one active-trait gate (traits isTraitActive, Equoria-suky9) decides.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveExcitable(epigeneticModifiers) {
  return isTraitActive(epigeneticModifiers, excitableTraitKey);
}

/**
 * Does Excitable's penalty apply in this discipline? The one test both the scorer and the
 * public discipline list use (Equoria-suky9, Q-DESK-599).
 * @param {string} discipline
 * @returns {boolean}
 */
export function excitableAppliesInDiscipline(discipline) {
  return excitableDisciplineNames.has(discipline);
}

const excitableOptionKeys = Object.freeze(['discipline', 'active', 'showType']);

/**
 * The Excitable percent term for one entry: -3 for an active Excitable in a ridden show in
 * one of the eleven disciplines, otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Excitable is active on the horse
 * @param {string|null} [options.showType] - the show's type; a stored show is always
 *   'ridden', 'conformation' or 'parade', and only 'ridden' can carry the term
 * @returns {number}
 */
export function excitablePercent(options, ...extra) {
  const { discipline, active, ridden } = parseTraitRuleOptions(
    'excitablePercent',
    options,
    extra.length,
    excitableOptionKeys,
  );
  if (!active || !ridden) {
    return 0;
  }
  return excitableAppliesInDiscipline(discipline) ? excitablePenaltyPercent : 0;
}
