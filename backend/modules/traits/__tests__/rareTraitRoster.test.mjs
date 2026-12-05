/**
 * Rare-trait roster sentinel (Equoria-6s4p5, updated by Equoria-3hl8c + 9o3n7.5 §E)
 *
 * Pure functions, no DB required.
 *
 * PURPOSE
 * -------
 * Locks the CANONICAL single-source-of-truth state of the "rare" traits after
 * the 9o3n7 casing+roster consolidation:
 *
 *   - legendaryBloodline — previously the ONLY surviving rare trait, later
 *     removed from the roster by owner ruling 2026-10-27 (q117, Equoria-2d55z).
 *     Checked across traitCompetitionImpact and epigeneticTraits
 *     TRAIT_DEFINITIONS (legacy traitEvaluation deleted with Equoria-qw4kp;
 *     unused traitEffects.mjs retired with Equoria-sjyvs.1). The previous
 *     `legendary_bloodline` snake_case fragmentation is gone (Equoria-3hl8c).
 *   - weatherImmunity / nightVision / fireResistance / waterPhobia — these
 *     DO NOT exist in the game (user decision 2026-05-26, spec §E). Every
 *     reference (both casings) was removed from ALL four maps + docs
 *     (Equoria-9o3n7.5). No new fantasy/environmental traits replace them.
 *
 * This sentinel is positive-failing: it FAILS if any dropped name returns to
 * any map, or if legendaryBloodline ever splits casing again.
 */

import { describe, it, expect } from '@jest/globals';
import { getAllTraitCompetitionEffects } from '../../../utils/traitCompetitionImpact.mjs';
import { getTraitDefinition } from '../../../utils/epigeneticTraits.mjs';

// All four dropped names, both casings — must be absent everywhere.
const droppedNames = [
  'weather_immunity',
  'weatherImmunity',
  'night_vision',
  'nightVision',
  'fire_resistance',
  'fireResistance',
  'water_phobia',
  'waterPhobia',
];

describe('rare-trait roster — dropped traits have ZERO code presence (Equoria-9o3n7.5 §E)', () => {
  const competitionMap = getAllTraitCompetitionEffects();

  it.each(droppedNames)('dropped trait "%s" is absent from every code map', name => {
    expect(competitionMap[name]).toBeUndefined();
    expect(getTraitDefinition(name)).toBeNull();
  });
});

describe('rare-trait roster — legendaryBloodline (Equoria-3hl8c; off the roster since 2026-10-27)', () => {
  const competitionMap = getAllTraitCompetitionEffects();

  // Old contract: legendaryBloodline resolved in all four maps with a positive
  // competition bonus. Owner ruling 2026-10-27 (q117, Equoria-2d55z) replaced the
  // trait roster without it, so it is no longer a horse trait: the roster
  // definitions and the effect map drop it. (The legacy traitEvaluation
  // table was deleted with Equoria-qw4kp; traitEffects.mjs with Equoria-sjyvs.1.)
  it('legendaryBloodline is off the roster: no definition and no effect', () => {
    expect(competitionMap.legendaryBloodline).toBeUndefined();
    expect(getTraitDefinition('legendaryBloodline')).toBeNull();
  });

  it('the snake_case legendary_bloodline spelling is GONE from every map', () => {
    expect(competitionMap.legendary_bloodline).toBeUndefined();
    expect(getTraitDefinition('legendary_bloodline')).toBeNull();
  });
});
