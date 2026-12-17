/**
 * Epigenetic Trait Assignment at Birth — staged pipeline (Equoria-9o3n7.2 §A,
 * e2flk §D).
 *
 * One ordered pipeline produces a foal's `{ positive, negative, hidden, dormant }`
 * epigenetic modifiers at birth:
 *
 *   Stage 0 — INHERITANCE (§A): each sire/dam epigenetic trait ON THE ROSTER
 *     is inherited at a flat 25% per carrying parent (owner rulings
 *     2026-10-27 q138 and 2026-10-28 q145): one parent carrying it is one 25%
 *     roll; both parents carrying it is one 25% roll for each parent, so about
 *     43.75% overall. The flat rate replaced the rarity- and dam-bond-adjusted
 *     rates (common 50%, rare 15%, legendary 5%, otherwise 40%).
 *   Stage 1 — well-kept mare (her health at foaling is Excellent or Very Good)
 *     → 10% resilient (bible 08 numbers, owner ruling 2026-10-28 q175; the
 *     condition is her health grade, not her pregnancy feed, owner ruling q367,
 *     Equoria-y1jo2). Replaced the unruled 75% resilient + 60% peopleTrusting
 *     bonus. Pregnancy feed does not touch this roll: it drives only the
 *     positive-inheritance bonus and the birth stat boost (BF-13).
 *   Stage 2 — inbreeding → fragile: +5% per duplicate ancestor within three
 *     generations (bible 08; owner rulings BF-13 / BF-13-FINAL 2026-12-04),
 *     with the mare-health multiplier below. `lineage` lists the ancestor
 *     appearances in that window as modules/horses/services/foalInbreeding.mjs
 *     walks them (the horses behind a repeated appearance left out, Q-DESK-819
 *     A); each appearance of a horse beyond its first is one duplicate. Replaced
 *     the unruled severity bands (25% / 50% / 80% by the most repeats of one
 *     horse). Fragile comes from inbreeding only, never from missed feeds.
 *   (The old Stage 3 gave a 70% lineage "disciplineAffinity<Discipline>" trait. Owner
 *   rulings 2026-10-20/21 (Equoria-n7ph5): every horse has exactly one discipline
 *   trait, the +5 birth discipline (modules/horses/services/birthDiscipline.mjs),
 *   which replaces the 23 discipline affinities, so no affinity is given at birth.)
 *   Dedupe, then VISIBILITY. An INHERITED trait takes the state it had on the
 *     parent whose roll passed it on (owner rulings 2026-11-17, q354 and q355):
 *     active (positive[] / negative[]) if it was active and revealed there,
 *     revealed but dormant (dormant[]) if it was revealed but switched off
 *     there, hidden otherwise. When both parents' rolls pass it, the best of
 *     their states wins: active, then dormant, then hidden. So a trait active
 *     on the sire but passed on only by the dam, who has it hidden, is born
 *     hidden. Under q98 it was born active whenever EITHER parent had it
 *     active, whichever parent passed it. A PRENATAL trait (stages 1-2) keeps
 *     the q98 rule (q356): active if either parent has it active and revealed
 *     (`parentActiveTraits`), otherwise hidden. A trait that both kinds of
 *     stage give takes the better of the two states. Hidden traits are
 *     revealed or switched off later only by grooming and neglect days
 *     (modules/traits/services/traitRevealEngine.mjs). This replaced the
 *     rarity/feed visibility rolls (rare 70% / legendary 90% / poor feed 30%
 *     hidden), which made a store-bred foal's traits visible by chance.
 *
 * Only roster traits are generated (owner ruling 2026-10-27, q117: the
 * twenty-trait roster in modules/traits/rules/epigeneticTraits.mjs replaces the old one).
 * The rolls that produced names no longer on it were removed: reactive and
 * lowImmunity from inbreeding, legacyTalent from a strong lineage, and
 * lowImmunity from poor feed. A parent's off-roster trait is never inherited.
 *
 * A mare in Fair health multiplies EVERY negative-trait roll here by 1.25 and a
 * mare in Bad health by 1.5 (owner ruling 2026-10-26, Equoria-pw7cm; kept on
 * top of the 25% by q146): pass the multiplier as `negativeRollMultiplier`.
 * When both parents carry a negative trait, each parent's roll takes it, as
 * every negative inheritance roll did before q145. No other odds move.
 *
 * Determinism: pass `seed` (number) or `rng` (a function returning [0, 1))
 * for reproducible rolls in tests. With neither, Math.random is used.
 *
 * Canonical trait keys (camelCase) only — see backend/modules/traits/rules/epigeneticTraitKeyMap.mjs.
 *
 * Every log line here is per birth and routine, so it is debug (Equoria-erpmu):
 * at info, the flat-rate test's ~37,000 seeded births wrote ~121,000 lines and
 * took 930 s instead of 1 s.
 */

import logger from '../../../utils/logger.mjs';
import { getTraitDefinition, isRosterTrait } from '../rules/epigeneticTraits.mjs';

/**
 * Small deterministic LCG so seeded runs are reproducible. Mirrors the
 * SeededRandom used in epigeneticTraits.mjs so behaviour matches the ported
 * inheritance model. When no seed is given, falls back to Math.random.
 */
function makeRng(seed) {
  if (seed === undefined || seed === null) {
    return Math.random;
  }
  let state = Number(seed) || 1;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

/** Chance that a foal inherits a trait a parent carries (owner ruling 2026-10-27, q138). */
const inheritanceChance = 0.25;

/**
 * A mare is well kept when her overall health at foaling is Excellent or Very Good
 * (owner ruling q367, Desk 2026-11-23; Equoria-y1jo2), whatever she was fed. The
 * bible 08 chance her foal gets a positive constitution trait is ~10% Resilient /
 * High Immunity-style (owner ruling 2026-10-28, q175: use the bible numbers); High
 * Immunity is not on the trait roster, so the one roster trait the passage names,
 * Resilient, is the outcome.
 */
const wellKeptMareHealthGrades = new Set(['excellent', 'veryGood']);
const wellKeptMareResilientChance = 0.1;

/** Fragile chance, in percent, per duplicate ancestor within three generations (BF-13). */
const fragilePercentPerDuplicate = 5;

/** Whether a carried trait acts positively or negatively (q135), else by the stage that produced it. */
function traitPolarity(trait, fallbackType) {
  const def = getTraitDefinition(trait);
  if (def?.type === 'positive' || def?.type === 'negative') {
    return def.type;
  }
  return fallbackType;
}

/** A foal's birth states for a trait, worst to best: when two apply, the better wins. */
const birthStates = ['hidden', 'dormant', 'active'];

function betterState(a, b) {
  if (a === undefined || b === undefined) {
    return a ?? b;
  }
  return birthStates.indexOf(a) >= birthStates.indexOf(b) ? a : b;
}

/** The state a carried trait has on one parent: active, revealed but dormant, or hidden. */
function stateOnParent(parent, trait) {
  if (parent.active.has(trait)) {
    return 'active';
  }
  return parent.dormant.has(trait) ? 'dormant' : 'hidden';
}

/**
 * Apply epigenetic traits at birth via the staged pipeline.
 *
 * @param {Object} params
 * @param {Object} params.mare - Mare object (bondScore, ...)
 * @param {Array}  params.lineage - ancestor appearances within three generations
 *   (`{ id }`, a horse once per slot it fills, none behind a repeat): the inbreeding count
 * @param {'excellent'|'veryGood'|'good'|'fair'|'bad'} [params.mareHealthGrade] - the mare's
 *   horseHealthGrade at foaling; only Excellent and Very Good make her well kept (q367).
 *   Omitted means not well kept.
 * @param {number} [params.negativeRollMultiplier] - mare-health multiplier on every negative roll (default 1)
 * @param {number} [params.positiveInheritanceBonus] - pregnancy feed bonus in [0, 1] added to each positive parent-trait inheritance roll (Equoria-6euf8 / BF-13; default 0)
 * @param {string[]} [params.sireTraits] - sire's epigenetic traits (pos∪neg∪hidden)
 * @param {string[]} [params.damTraits]  - dam's epigenetic traits (pos∪neg∪hidden)
 * @param {string[]} [params.parentActiveTraits] - traits active and revealed on
 *   either parent (their positive ∪ negative): the q356 rule for prenatal traits
 * @param {string[]} [params.sireActiveTraits] - sire's active, revealed traits (q354);
 *   when omitted, a trait he carries counts active on him if `parentActiveTraits` lists it
 * @param {string[]} [params.damActiveTraits]  - dam's active, revealed traits (q354); same default
 * @param {string[]} [params.sireDormantTraits] - sire's revealed-but-dormant traits (q355)
 * @param {string[]} [params.damDormantTraits]  - dam's revealed-but-dormant traits (q355)
 * @param {number} [params.seed] - deterministic seed for tests
 * @param {() => number} [params.rng] - injected random source for tests (wins over seed)
 * @returns {{positive:string[], negative:string[], hidden:string[], dormant:string[]}}
 */
export function applyEpigeneticTraitsAtBirth({
  mare,
  lineage,
  mareHealthGrade,
  negativeRollMultiplier = 1,
  positiveInheritanceBonus = 0,
  sireTraits = [],
  damTraits = [],
  parentActiveTraits = [],
  sireActiveTraits,
  damActiveTraits,
  sireDormantTraits = [],
  damDormantTraits = [],
  seed,
  rng: injectedRng,
}) {
  logger.debug('[applyEpigeneticTraitsAtBirth] Starting staged trait assignment at birth');

  if (!mare) {
    throw new Error('Mare object is required');
  }

  const rng = typeof injectedRng === 'function' ? injectedRng : makeRng(seed);

  // Classify each candidate trait as 'positive' or 'negative' for visibility
  // fallback when the trait has no definition.
  const positiveCandidates = new Set();
  const negativeCandidates = new Set();
  const addPositive = t => positiveCandidates.add(t);
  const addNegative = t => negativeCandidates.add(t);

  // A negative roll's chance, scaled by the mare's health and capped at certainty.
  const negativeChance = chance => Math.min(1, chance * negativeRollMultiplier);

  logger.debug(`[applyEpigeneticTraitsAtBirth] Mare health grade: ${mareHealthGrade}`);

  // ── Stage 0 — INHERITANCE (§A) ─────────────────────────────────────────────
  // Keep only roster traits from the incoming parent traits (q117). Each
  // distinct trait then rolls the flat rate (q138) once for every parent that
  // carries it (q145): sire's roll first, then dam's. A negative trait's roll
  // still takes the mare-health multiplier (Equoria-pw7cm, q146).
  const rosterTraitsOf = traits =>
    new Set(
      (Array.isArray(traits) ? traits : [])
        .filter(t => typeof t === 'string' && t.length > 0)
        .filter(isRosterTrait),
    );
  const sireCarried = rosterTraitsOf(sireTraits);
  const damCarried = rosterTraitsOf(damTraits);
  const sire = {
    carried: sireCarried,
    active: rosterTraitsOf(sireActiveTraits ?? parentActiveTraits),
    dormant: rosterTraitsOf(sireDormantTraits),
  };
  const dam = {
    carried: damCarried,
    active: rosterTraitsOf(damActiveTraits ?? parentActiveTraits),
    dormant: rosterTraitsOf(damDormantTraits),
  };
  const positiveBonus =
    typeof positiveInheritanceBonus === 'number' && Number.isFinite(positiveInheritanceBonus)
      ? Math.max(0, positiveInheritanceBonus)
      : 0;
  const positiveInheritanceChance = Math.min(1, inheritanceChance + positiveBonus);
  // The best state an inherited trait had on a parent whose roll passed it on
  // (q354, q355). Same rolls, same order as before: only who won is kept.
  const inheritedState = new Map();
  const parentTraits = [...new Set([...sireCarried, ...damCarried])];
  for (const trait of parentTraits) {
    const def = getTraitDefinition(trait);
    const p =
      def?.type === 'negative'
        ? negativeChance(inheritanceChance)
        : def?.type === 'positive'
          ? positiveInheritanceChance
          : inheritanceChance;
    const carriers = [sire, dam].filter(parent => parent.carried.has(trait));
    let inherited = false;
    for (const carrier of carriers) {
      if (rng() < p) {
        inherited = true;
        inheritedState.set(
          trait,
          betterState(inheritedState.get(trait), stateOnParent(carrier, trait)),
        );
      }
    }
    if (inherited) {
      if (def?.type === 'negative') {
        addNegative(trait);
      } else {
        addPositive(trait);
      }
      logger.debug(
        `[applyEpigeneticTraitsAtBirth] Inherited parent trait '${trait}' (p=${p.toFixed(2)})`,
      );
    }
  }

  // ── Stage 1 — well-kept mare (bible 08, q175; health condition q367) ───────
  const prenatal = new Set();
  if (wellKeptMareHealthGrades.has(mareHealthGrade) && rng() < wellKeptMareResilientChance) {
    addPositive('resilient');
    prenatal.add('resilient');
    logger.debug('[applyEpigeneticTraitsAtBirth] Applied resilient (well-kept mare)');
  }

  // ── Stage 2 — inbreeding ────────────────────────────────────────────────────
  const duplicateAncestors = countDuplicateAncestors(lineage);
  if (duplicateAncestors > 0) {
    logger.debug(
      `[applyEpigeneticTraitsAtBirth] Inbreeding: ${duplicateAncestors} duplicate ancestor(s)`,
    );

    const fragileChance = (duplicateAncestors * fragilePercentPerDuplicate) / 100;
    if (rng() < negativeChance(fragileChance)) {
      addNegative('fragile');
      prenatal.add('fragile');
      logger.debug('[applyEpigeneticTraitsAtBirth] Applied fragile (inbreeding)');
    }
  }

  // ── Dedupe + visibility (q354, q355, q356) ──────────────────────────────────
  // Inherited: the best state on a parent that passed it on. Prenatal: active
  // if either parent has it active and revealed (q98 kept by q356), else hidden.
  const activeOnParent = new Set(
    [
      ...(Array.isArray(parentActiveTraits) ? parentActiveTraits : []),
      ...sire.active,
      ...dam.active,
    ].filter(t => typeof t === 'string' && t.length > 0),
  );
  const prenatalState = trait =>
    prenatal.has(trait) ? (activeOnParent.has(trait) ? 'active' : 'hidden') : undefined;
  const result = { positive: [], negative: [], hidden: [], dormant: [] };
  const seen = new Set();

  // Process positives then negatives; a trait that appears in both buckets
  // (shouldn't, but guard) is resolved once on first encounter.
  const ordered = [
    ...[...positiveCandidates].map(t => ({ trait: t, fallback: 'positive' })),
    ...[...negativeCandidates].map(t => ({ trait: t, fallback: 'negative' })),
  ];
  for (const { trait, fallback } of ordered) {
    if (seen.has(trait)) {
      continue;
    }
    seen.add(trait);
    const state = betterState(inheritedState.get(trait), prenatalState(trait)) ?? 'hidden';
    result[state === 'active' ? traitPolarity(trait, fallback) : state].push(trait);
  }

  logger.debug(`[applyEpigeneticTraitsAtBirth] Final traits: ${JSON.stringify(result)}`);
  return result;
}

/**
 * Duplicate ancestors in a list of ancestor appearances: each appearance of a
 * horse beyond its first counts once (a horse in three slots is two).
 * Entries without an id are ignored.
 */
function countDuplicateAncestors(lineage) {
  const seen = new Set();
  let duplicates = 0;
  for (const ancestor of Array.isArray(lineage) ? lineage : []) {
    if (!ancestor || !ancestor.id) {
      continue;
    }
    if (seen.has(ancestor.id)) {
      duplicates += 1;
    } else {
      seen.add(ancestor.id);
    }
  }
  return duplicates;
}

export default applyEpigeneticTraitsAtBirth;
