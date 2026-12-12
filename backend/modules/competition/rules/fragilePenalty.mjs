/**
 * fragilePenalty.mjs (Equoria-t2qhe)
 *
 * Fragile (Uncommon, negative; owner-approved, Stacey 2026-12-02): an active Fragile horse
 * scores -1% in twelve strenuous ridden disciplines, and nowhere else. There is no
 * injury system; the weekly vet rule is the only health system and Fragile does not
 * touch it. Conformation and parade never use a horse's normal traits (ruling
 * 2026-12-07, Q-DESK-450), so a show whose showType is not 'ridden' always gets 0,
 * whatever discipline name it carries.
 *
 * The twelve are listed by their canonical DISCIPLINES keys and resolved to the names a
 * show row carries; a key that is not a real discipline throws at import, so a typo cannot
 * silently drop a discipline.
 */

import { DISCIPLINES } from '../../../constants/schema.mjs';
import { isTraitActive } from '../../traits/index.mjs';
import { parseTraitRuleOptions } from './disciplineRules.mjs';

/** The canonical discipline keys Fragile penalises (owner's list, in her order). */
export const fragileDisciplineKeys = Object.freeze([
  'reining',
  'cutting',
  'barrelRacing',
  'roping',
  'teamPenning',
  'rodeo',
  'eventing',
  'showJumping',
  'polo',
  'crossCountry',
  'racing',
  'steeplechase',
]);

export const fragilePenaltyPercent = -1;

/** The stored trait id of Fragile. */
export const fragileTraitKey = 'fragile';

const fragileDisciplineNames = new Set(
  fragileDisciplineKeys.map(key => {
    const name = DISCIPLINES[key];
    if (name === undefined) {
      throw new Error(`[fragilePenalty] "${key}" is not a canonical discipline key`);
    }
    return name;
  }),
);

/**
 * Is Fragile active? Only when revealed in its own polarity's list and never also hidden or
 * dormant, as the one active-trait gate (traits isTraitActive, Equoria-suky9) decides.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveFragile(epigeneticModifiers) {
  return isTraitActive(epigeneticModifiers, fragileTraitKey);
}

/**
 * Does Fragile's penalty apply in this discipline? The one test both the scorer and the
 * public discipline list use (Equoria-suky9, Q-DESK-599).
 * @param {string} discipline
 * @returns {boolean}
 */
export function fragileAppliesInDiscipline(discipline) {
  return fragileDisciplineNames.has(discipline);
}

const fragileOptionKeys = Object.freeze(['discipline', 'active', 'showType']);

/**
 * The Fragile percent term for one entry: -1 for an active Fragile in a ridden show in
 * one of the twelve disciplines, otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Fragile is active on the horse
 * @param {string|null} [options.showType] - the show's type; a stored show is always
 *   'ridden', 'conformation' or 'parade', and only 'ridden' can carry the term
 * @returns {number}
 */
export function fragilePercent(options, ...extra) {
  const { discipline, active, ridden } = parseTraitRuleOptions(
    'fragilePercent',
    options,
    extra.length,
    fragileOptionKeys,
  );
  if (!active || !ridden) {
    return 0;
  }
  return fragileAppliesInDiscipline(discipline) ? fragilePenaltyPercent : 0;
}
