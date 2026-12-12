/**
 * showTraitRules.mjs (Equoria-suky9, Equoria-i1t2k; owner ruling Q-DESK-599 A, 2026-12-11)
 *
 * Which traits a discipline's public trait list names. A show's list names every trait that
 * can change the score THERE, built from the same rules the scorer uses: each entry below
 * asks the scorer's own rule function what the trait does in that discipline under the
 * condition that lets it act (an active trait, a ridden show, and for the traits that follow
 * a rider or a roll, the rider or the roll that triggers them). A trait is listed in a
 * discipline when that effect is not zero; it is beneficial when the effect raises the score
 * and detrimental when it lowers it, so the direction is the sign of the effect, never typed
 * in by hand. Nothing here copies a discipline list: a rule that changes where it applies
 * changes its list with it, and
 * __tests__/disciplineConfigListsOnlyAppliedTraits.test.mjs fails until a new scoring trait
 * is added here, because it scores the real scorer with and without every trait and compares.
 *
 * Traits whose effect is the same in every discipline are listed in every discipline: Heart
 * (a roll: the luck floor), Competitive (a Competitive rider), Fearful and Insecure (a Daring
 * or Competitive rider), Skittish (a startle roll) and Resilient (it cancels the largest
 * penalty the others can cause). They can change the score there, so the list names them.
 *
 * Old contract (Equoria-suky9, 2026-12-11): those six were left out as "not tied to a
 * discipline" (`showTraitsNotTiedToDiscipline`). The ruling supersedes it: a show's list
 * names every trait that changes the score there.
 */

import { biddablePercent, biddableTraitKey } from './biddableAffinity.mjs';
import { bravePercent, braveTraitKey } from './braveAffinity.mjs';
import {
  competitivePercent,
  competitiveRiderPersonality,
  competitiveTraitKey,
} from './competitiveRiderSynergy.mjs';
import {
  confidentSteadiedTemperament,
  confidentTemperamentPercent,
  confidentTraitKey,
} from './confidentComposure.mjs';
import { isKnownDiscipline, temperamentPercent } from './disciplineRules.mjs';
import { excitablePercent, excitableTraitKey } from './excitablePenalty.mjs';
import {
  fearfulPercent,
  fearfulTraitKey,
  fearfulUnsettlingRiderPersonalities,
} from './fearfulRiderPenalty.mjs';
import { fragilePercent, fragileTraitKey } from './fragilePenalty.mjs';
import { insecurePercent, insecureTraitKey } from './insecureRiderPenalty.mjs';
import { resilientCancellation, resilientTraitKey } from './resilientCancellation.mjs';
import { skittishPercent, skittishTraitKey } from './skittishStartlePenalty.mjs';
import { effectiveLuckPercent } from '../services/competitionScoring.mjs';

const ridden = 'ridden';

/** A working rider whose personality triggers a rider-dependent trait. */
const riderOf = personality => ({ personality, retired: false });
const competitiveRider = riderOf(competitiveRiderPersonality);
const unsettlingRider = riderOf(fearfulUnsettlingRiderPersonalities[0]);

/** The luck roll a Heart horse is helped by: the lowest roll the scorer can give. */
const lowestLuckRoll = 1;
/** A startle roll that startles (any roll below the startle chance). */
const startlingRoll = 0;

const active = true;

/** The percent each negative-trait penalty takes in a discipline, when its trigger is met. */
function penaltiesIn(discipline) {
  return {
    fragile: fragilePercent({ discipline, active, showType: ridden }),
    excitable: excitablePercent({ discipline, active, showType: ridden }),
    fearful: fearfulPercent({ discipline, active, rider: unsettlingRider, showType: ridden }),
    insecure: insecurePercent({ discipline, active, rider: unsettlingRider, showType: ridden }),
    skittish: skittishPercent({ discipline, active, showType: ridden, roll: startlingRoll }),
  };
}

const sum = values => Object.values(values).reduce((total, value) => total + value, 0);

/**
 * Every trait that can change a ridden show score, with `effectIn(discipline)`: the percent
 * points the trait adds to (positive) or takes from (negative) the score there, read from the
 * scorer's own rule function under the condition that makes the trait act. Zero means the
 * trait cannot change the score in that discipline.
 */
export const disciplineShowTraitRules = Object.freeze([
  Object.freeze({
    trait: biddableTraitKey,
    effectIn: discipline => biddablePercent({ discipline, active, showType: ridden }),
  }),
  Object.freeze({
    trait: braveTraitKey,
    effectIn: discipline => bravePercent({ discipline, active, showType: ridden }),
  }),
  Object.freeze({
    trait: confidentTraitKey,
    // Confident turns a Nervous horse's negative temperament term into 0; its effect is the
    // difference it makes to that term.
    effectIn: discipline => {
      const matrixPercent = temperamentPercent(discipline, confidentSteadiedTemperament);
      return (
        confidentTemperamentPercent({
          temperament: confidentSteadiedTemperament,
          percent: matrixPercent,
          active,
          showType: ridden,
        }) - matrixPercent
      );
    },
  }),
  Object.freeze({
    trait: excitableTraitKey,
    effectIn: discipline => excitablePercent({ discipline, active, showType: ridden }),
  }),
  Object.freeze({
    trait: fragileTraitKey,
    effectIn: discipline => fragilePercent({ discipline, active, showType: ridden }),
  }),
  Object.freeze({
    // Heart raises the lowest luck rolls to its floor; the lowest roll shows the most it adds.
    trait: 'heart',
    effectIn: discipline =>
      isKnownDiscipline(discipline)
        ? effectiveLuckPercent(lowestLuckRoll, true) - effectiveLuckPercent(lowestLuckRoll, false)
        : 0,
  }),
  Object.freeze({
    trait: competitiveTraitKey,
    effectIn: discipline =>
      competitivePercent({ discipline, active, rider: competitiveRider, showType: ridden }),
  }),
  Object.freeze({
    trait: fearfulTraitKey,
    effectIn: discipline =>
      fearfulPercent({ discipline, active, rider: unsettlingRider, showType: ridden }),
  }),
  Object.freeze({
    trait: insecureTraitKey,
    effectIn: discipline =>
      insecurePercent({ discipline, active, rider: unsettlingRider, showType: ridden }),
  }),
  Object.freeze({
    trait: skittishTraitKey,
    effectIn: discipline =>
      skittishPercent({ discipline, active, showType: ridden, roll: startlingRoll }),
  }),
  Object.freeze({
    // Resilient adds no term of its own: it cancels the largest negative-trait penalty, so its
    // effect is what it gives back when every penalty the others can cause is present.
    trait: resilientTraitKey,
    effectIn: discipline => {
      const penalties = penaltiesIn(discipline);
      const { terms } = resilientCancellation({ active, penalties, showType: ridden });
      return sum(terms) - sum(penalties);
    },
  }),
]);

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
  const effects = disciplineShowTraitRules.map(rule => ({
    trait: rule.trait,
    effect: rule.effectIn(discipline),
  }));
  return {
    favored: effects.filter(({ effect }) => effect > 0).map(({ trait }) => trait),
    penalized: effects.filter(({ effect }) => effect < 0).map(({ trait }) => trait),
  };
}
