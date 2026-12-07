/**
 * fragilePenalty.mjs (Equoria-t2qhe)
 *
 * Fragile (Uncommon, negative; owner-approved, Stacey 2026-12-02): an active Fragile horse
 * scores -1% in twelve strenuous ridden disciplines, and nowhere else. There is no
 * strain measure (owner ruling 2026-10-26) and no injury; the weekly vet rule is the only health system and Fragile does not
 * touch it. Conformation and parade are not ridden disciplines and never reach this rule.
 *
 * The twelve are listed by their canonical DISCIPLINES keys and resolved to the names a
 * show row carries; a key that is not a real discipline throws at import, so a typo cannot
 * silently drop a discipline.
 */

import { DISCIPLINES } from '../../../constants/schema.mjs';
import { hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';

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
 * Is Fragile active? Only a revealed, switched-on Fragile counts: it must be in the
 * negative list (hidden and dormant are not) and never also hidden.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveFragile(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).negative.includes('fragile') &&
    !hiddenTraitSet(epigeneticModifiers).has('fragile')
  );
}

/**
 * The Fragile percent term for one entry: -1 for an active Fragile in one of the twelve
 * disciplines, otherwise 0.
 * @param {string} discipline - the show's discipline name
 * @param {boolean} fragileActive
 * @returns {number}
 */
export function fragilePercent(discipline, fragileActive) {
  return fragileActive && fragileDisciplineNames.has(discipline) ? fragilePenaltyPercent : 0;
}
