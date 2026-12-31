/**
 * pregnancyBonusApprovedTraits.test.mjs (Equoria-9o3n7.4)
 *
 * The pregnancy feed-tier bonus (premium feed during gestation biases foal
 * trait rolls) used to roll on an UNAPPROVED, dead trait pool:
 *   positive: wellNourished, vigorous
 *   negative: undernourished, weakImmunity, lowVigor
 * None had a traitEffects entry OR a TRAIT_DEFINITIONS entry, so a
 * premium-feed roll produced a trait that did NOTHING in competition/training.
 *
 * Per the 9o3n7 canonical roster (§B) and Equoria-sjyvs.1 (which retired unused
 * `traitEffects.mjs`), the pools point only at approved roster traits. This
 * sentinel proves (OPTIMAL_FIX_DISCIPLINE §2):
 *   1. Every trait the repointed pools can emit resolves in epigeneticTraits
 *      TRAIT_DEFINITIONS (roster member), and `fragile` is backed by the live
 *      `fragilePenalty` rule.
 *   2. The 5 former dead names do NOT resolve in TRAIT_DEFINITIONS — proving
 *      the dead emission stays closed.
 *
 * The repointed pools are mirrored here from foalingService.mjs (the module
 * does not export them).
 */

import { describe, it, expect } from '@jest/globals';
import { getTraitDefinition } from '../../traits/index.mjs';
import { calculatePregnancyEpigeneticChances } from '../services/pregnancyBonus.mjs';
import { DISCIPLINES } from '../../../constants/schema.mjs';
import { fragileDisciplineKeys, fragilePercent, hasActiveFragile } from '../../competition/index.mjs';

// Canonical roster traits exercised by the birth / inbreeding / feed-nutrition
// pipeline (Equoria-9o3n7.4, updated by owner ruling 2026-12-04 Equoria-6euf8:
// foalingService's legacy independent bonus pools were replaced by Stage 0
// parent positive-trait inheritance boosts, while `fragile` is inbreeding-only).
const pregnancyBonusPool = [
  'resilient',
  'peopleTrusting', // positive
  'fragile', // negative (inbreeding-only)
];

const formerDeadNames = ['wellNourished', 'vigorous', 'undernourished', 'weakImmunity', 'lowVigor'];

describe('pregnancy-bonus pool is approved + roster-backed (Equoria-9o3n7.4)', () => {
  it.each(pregnancyBonusPool)('"%s" resolves in TRAIT_DEFINITIONS', trait => {
    expect(getTraitDefinition(trait)).not.toBeNull();
  });

  // Fragile's live effect is the rule in rules/fragilePenalty.mjs;
  // this case fails if that rule were removed or emptied (Equoria-rrxpr).
  it('"fragile" is backed by the live fragilePenalty rule in its twelve disciplines', () => {
    expect(pregnancyBonusPool).toContain('fragile');
    expect(fragileDisciplineKeys).toHaveLength(12);
    expect(hasActiveFragile({ negative: ['fragile'] })).toBe(true);
    for (const key of fragileDisciplineKeys) {
      expect(fragilePercent({ discipline: DISCIPLINES[key], active: true })).toBe(-1);
    }
  });

  it.each(formerDeadNames)('former dead trait "%s" does not resolve in TRAIT_DEFINITIONS', name => {
    expect(getTraitDefinition(name)).toBeNull();
  });
});

describe('pregnancy feed-tier mechanic still biases foal outcomes (Equoria-9o3n7.4)', () => {
  it('premium (elite) feeding raises positiveChance vs poor (basic-only) feeding', () => {
    // 7 elite feedings across a 7-day gestation → max positive bias.
    const premium = calculatePregnancyEpigeneticChances({ elite: 7 });
    // 7 basic feedings → 0% per-feeding weight → no positive bias, no missed days.
    const poor = calculatePregnancyEpigeneticChances({ basic: 7 });
    expect(premium.positiveChance).toBeGreaterThan(poor.positiveChance);
    expect(poor.positiveChance).toBe(0);
  });

  // Old contract: under-feeding raised negativeChance (5%/missed day -> fragile).
  // Owner ruling 2026-12-04 (Equoria-6euf8 / BF-13): fragile comes strictly from
  // inbreeding only (never missed feeds); missed feeds instead forfeit the 7-day
  // birth stat boost and dilute positiveChance.
  it('missed days forfeit birthStatBoostPct and never roll fragile (negativeChance = 0)', () => {
    const fed = calculatePregnancyEpigeneticChances({ elite: 7 });
    const neglected = calculatePregnancyEpigeneticChances({ elite: 2 }); // 5 missed days
    expect(fed.birthStatBoostPct).toBe(4);
    expect(neglected.birthStatBoostPct).toBe(0);
    expect(neglected.positiveChance).toBeLessThan(fed.positiveChance);
    expect(neglected.negativeChance).toBe(0);
    expect(fed.negativeChance).toBe(0);
  });
});
// throwaway: run by name for Equoria-lvdh1
