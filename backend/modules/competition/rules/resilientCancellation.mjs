/**
 * resilientCancellation.mjs (Equoria-2014i)
 *
 * Resilient (Rare, positive; owner ruling 2026-12-07, Q-DESK-513 A, approved as written in the
 * bead) "cancels one bad-trait effect". At each show entry (one outcome), when the horse's
 * active Resilient meets one or more negative-trait penalty terms that apply to that entry,
 * exactly one of them becomes 0: the one with the greatest magnitude, ties broken by the
 * lowest stored trait id. Every other penalty stays. It is not a bonus: with no applicable
 * penalty it changes nothing. It cancels only the effect; the trait stays carried, visible
 * according to its state and inheritable, and nothing here writes the horse's trait column.
 *
 * The penalties it chooses among are the negative traits' own show terms (today Fragile's -1%,
 * Excitable's -3%, Fearful's -3% with a Daring or Competitive rider, Equoria-04snf, and
 * Insecure's -3% with a Daring or Competitive rider, Equoria-r9t0h, and Skittish's -5% startle,
 * Equoria-y1tql). The temperament term is
 * not a trait and is never one of them. A
 * future negative-trait show penalty joins by being passed in `penalties` beside these.
 * Conformation and parade never use a horse's normal traits (Q-DESK-450), so a show whose
 * showType is not 'ridden' is left exactly as given.
 *
 * Resilient's other effect, no staff-personality clash from Strict grooms or Competitive
 * riders and trainers, is in horses/services/staffFamiliarityRules.mjs. It has no other effect:
 * the measures its old wording named do not exist.
 */

import {
  dormantTraitKeys,
  getTraitDefinition,
  hiddenTraitSet,
  publicTraitModifiers,
} from '../../traits/index.mjs';
import { parseTraitRuleOptions } from './disciplineRules.mjs';

/** The stored trait id of Resilient. */
export const resilientTraitKey = 'resilient';

/**
 * Is Resilient active? Only a revealed, switched-on Resilient counts: it must be in the
 * positive list (hidden and dormant are not) and never also hidden or dormant, the same test
 * the familiarity rules' activeTraitSet applies.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveResilient(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).positive.includes(resilientTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(resilientTraitKey) &&
    !dormantTraitKeys(epigeneticModifiers).includes(resilientTraitKey)
  );
}

const resilientOptionKeys = Object.freeze(['active', 'penalties', 'showType']);

// A plain object from any realm: its prototype is null or some realm's Object.prototype.
const isPlainObject = value => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === null || Object.getPrototypeOf(proto) === null;
};

/** Validate the penalty terms: negative roster traits only, each a finite figure of 0 or below. */
function readPenalties(penalties) {
  if (!isPlainObject(penalties)) {
    throw new TypeError('[resilientCancellation] options.penalties must be a plain object');
  }
  for (const [trait, percent] of Object.entries(penalties)) {
    if (getTraitDefinition(trait)?.type !== 'negative') {
      throw new TypeError(`[resilientCancellation] "${trait}" is not a negative roster trait`);
    }
    if (typeof percent !== 'number' || !Number.isFinite(percent) || percent > 0) {
      throw new TypeError(
        `[resilientCancellation] the ${trait} penalty must be a finite number of 0 or below`,
      );
    }
  }
  return penalties;
}

/**
 * The negative-trait terms one entry's score uses, after Resilient.
 * @param {Object} options
 * @param {boolean} options.active - whether Resilient is active on the horse
 * @param {Record<string, number>} options.penalties - each negative trait's term for this entry,
 *   keyed by its stored id (0 where it does not apply)
 * @param {string|null} [options.showType] - the show's type; only 'ridden' can change a term
 * @returns {{terms: Record<string, number>, cancelled: {trait: string, percent: number}|null}}
 *   `terms` has the same keys as `penalties`; `cancelled` names the one term set to 0, if any.
 */
export function resilientCancellation(options, ...extra) {
  const { active, ridden } = parseTraitRuleOptions(
    'resilientCancellation',
    options,
    extra.length,
    resilientOptionKeys,
  );
  const penalties = readPenalties(options.penalties);
  const terms = { ...penalties };
  if (!active || !ridden) {
    return { terms, cancelled: null };
  }
  let chosen = null;
  for (const [trait, percent] of Object.entries(penalties)) {
    if (percent >= 0) {
      continue;
    }
    if (
      chosen === null ||
      percent < chosen.percent ||
      (percent === chosen.percent && trait < chosen.trait)
    ) {
      chosen = { trait, percent };
    }
  }
  if (chosen === null) {
    return { terms, cancelled: null };
  }
  terms[chosen.trait] = 0;
  return { terms, cancelled: chosen };
}
