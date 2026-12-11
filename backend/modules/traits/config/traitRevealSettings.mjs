/**
 * Trait reveal settings (Equoria-2d55z). One object, read by
 * modules/traits/services/traitRevealEngine.mjs.
 *
 * Owner rulings 2026-10-27 (q113-q116, q118, q139):
 *   - Rarity gates: 3 / 6 / 12 / 16 / 19 groomed days for Common / Uncommon /
 *     Rare / Ultra Rare / Legendary. From the groomed day that opens a gate
 *     (that day included, q139) every groomed day rolls a chance for each trait
 *     at or below it. Reaching the next gate adds that tier's traits;
 *     the lower tiers keep rolling. Neglect mirrors this for negative traits.
 *   - A flat 25% chance per qualifying day, whatever the rarity.
 *   - The first 21 days of life only. The birth day is day 1.
 *   - Switching a trait off needs the same day counts of the opposite care,
 *     and grooming can switch off any active negative trait.
 *
 *   - Each trait's rarity (q134) and polarity (q135) are read from the roster
 *     table in modules/traits/rules/epigeneticTraits.mjs, their one source. A trait with no
 *     ruled rarity or polarity would never be touched by the engine.
 */

import { getTraitDefinition, traitRosterIds } from '../rules/epigeneticTraits.mjs';

/** Rarity names the owner ruled (q98), as stored in this file. */
export const traitRarities = Object.freeze([
  'common',
  'uncommon',
  'rare',
  'ultraRare',
  'legendary',
]);

/** Groomed (or neglected) days that open each rarity's gate (q113). */
const gateDays = Object.freeze({ common: 3, uncommon: 6, rare: 12, ultraRare: 16, legendary: 19 });

/** One entry per roster trait, read from its definition (null when not ruled). */
const perTrait = field =>
  Object.freeze(
    Object.fromEntries(traitRosterIds.map(id => [id, getTraitDefinition(id)?.[field] ?? null])),
  );

export const traitRevealSettings = Object.freeze({
  /**
   * Days of grooming (positive traits) or of neglect (negative traits) that open
   * a rarity's gate. The qualifying day that reaches the gate rolls, and so does
   * every qualifying day after it (q139).
   */
  revealDays: Object.freeze({ positive: gateDays, negative: gateDays }),

  /** The same counts of the opposite care switch an active trait off (q116). */
  switchOffDays: Object.freeze({ positive: gateDays, negative: gateDays }),

  /** Chance rolled on each qualifying day, for every rarity (q114). */
  dailyChance: Object.freeze({
    common: 0.25,
    uncommon: 0.25,
    rare: 0.25,
    ultraRare: 0.25,
    legendary: 0.25,
  }),

  /** The last day of life evaluated; the birth day is day 1 (q115). */
  lastDayOfLife: 21,

  /**
   * Whether each roster trait acts positively or negatively (q135): 'positive'
   * or 'negative'.
   */
  traitPolarity: perTrait('type'),

  /**
   * Rarity of each roster trait (q134): one of traitRarities. Players never see
   * it (q112).
   */
  traitRarity: perTrait('rarity'),

  /**
   * Curious (owner ruling 2026-12-07, Q-DESK-444; Equoria-1cyrl): on a groomed
   * day of life up to lastDayOfLife (the last day before age 3) on which the
   * groom did one of these activities, active Curious rolls ONE other eligible
   * carried positive trait at `chance` instead of the daily chance. The ids are
   * the foal care activity ids the "groom horse" press stores
   * (modules/grooms/services/foalCareSchedule.mjs).
   */
  curiousBoost: Object.freeze({
    trait: 'curious',
    activities: Object.freeze(['environmentExploration', 'showgroundExposure']),
    chance: 0.35,
    lastDayOfLife: 21,
  }),

  /**
   * Brave (owner ruling 2026-12-07, Q-DESK-513 A; Equoria-s5zpx): "a desensitizing
   * groom activity counts double toward revealing Brave before 3." A groomed day of
   * life up to lastDayOfLife (the last day before age 3) on which the groom did one
   * of these activities counts `unitsPerDay` groomed days toward Brave's gate instead
   * of one, once per game day however many such activities the day holds. It only
   * moves a Brave the horse carries (hidden, or dormant to turn back on); the gate,
   * the daily chance and every other trait's count are unchanged. The ids are the
   * foal care activity ids the "groom horse" press stores
   * (modules/grooms/services/foalCareSchedule.mjs).
   */
  braveDesensitization: Object.freeze({
    trait: 'brave',
    activities: Object.freeze(['desensitization', 'noiseDesensitization', 'tackDesensitization']),
    unitsPerDay: 2,
    lastDayOfLife: 21,
  }),

  /**
   * Fearful (owner ruling 2026-12-07, Q-DESK-513 A, approved as written in the
   * bead; Equoria-04snf): "Gentle or Patient grooms can deactivate it before 3."
   * Keyed by trait. For a trait listed here, switching it off on groomed days
   * counts only the groomed days of life up to lastDayOfLife (the last day before
   * age 3) on which the groom who did the care has one of these personalities,
   * and only such a day rolls. Its gate (switchOffDays, by rarity: Fearful is
   * Common, three days) and the daily chance are unchanged; it adds no roll. A
   * day by any other groom is no evidence. Revealing, reactivation by neglect and
   * every trait not listed keep the general rule. The personalities are the
   * canonical stored groom personalities (constants/schema.mjs).
   */
  groomCareSwitchOff: Object.freeze({
    fearful: Object.freeze({
      groomPersonalities: Object.freeze(['gentle', 'patient']),
      lastDayOfLife: 21,
    }),
    // Insecure (owner ruling 2026-12-07, Q-DESK-513 A; Equoria-r9t0h): "Gentle or Patient
    // grooms can deactivate it before 3." The same rule as Fearful's; Insecure is Common too.
    // Owner ruling 2026-12-11 (Q-DESK-594 A; Equoria-kst75): a day with an Encouraging or
    // Patient trainer assigned counts exactly like such a grooming day, groomed or not. A day
    // that is both counts once. `trainerPersonalities` is optional: a rule without it counts
    // grooming days only.
    insecure: Object.freeze({
      groomPersonalities: Object.freeze(['gentle', 'patient']),
      trainerPersonalities: Object.freeze(['encouraging', 'patient']),
      lastDayOfLife: 21,
    }),
    // Skittish (owner ruling 2026-12-07, Q-DESK-513 A; Equoria-y1tql): "Patient grooms can
    // deactivate it before 3." The same rule, Patient only; Skittish is Common too.
    skittish: Object.freeze({
      groomPersonalities: Object.freeze(['patient']),
      lastDayOfLife: 21,
    }),
  }),

  /**
   * Insecure (the bead's design, Equoria-r9t0h; the owner ruling Q-DESK-513 A names only
   * Confident switching it off before 3, not the no-roll mechanism). Keyed by the
   * trait switched off. On a day of life up to lastDayOfLife (the last day before age 3) that
   * ends with `byTrait` revealed and active on the horse, an active Insecure becomes dormant
   * (revealed and carried, never hidden or removed), with no roll of its own; a dormant one
   * cannot turn back on that day. A hidden or dormant Confident does nothing, a hidden Insecure
   * stays hidden, and from age 3 nothing changes. No trait excludes another (q334): the
   * horse keeps carrying both.
   */
  activeTraitSwitchOff: Object.freeze({
    insecure: Object.freeze({ byTrait: 'confident', lastDayOfLife: 21 }),
  }),
});

export default traitRevealSettings;
