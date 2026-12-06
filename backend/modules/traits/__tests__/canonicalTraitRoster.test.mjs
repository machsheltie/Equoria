/**
 * Sentinel: canonical horse-trait roster invariants (Equoria-9o3n7.3, §B + §E).
 *
 * Asserts the canonical trait definitions and the live nightly reveal settings
 * use the same owner-approved roster.
 *
 * Invariants (each is sentinel-positive: it FAILS if a regression reintroduces
 * the bad state):
 *   (a) §E — the four dropped names (weatherImmunity/nightVision/fireResistance/
 *       waterPhobia, any casing) appear in NONE of the catalogs.
 *   (b) Owner ruling 2026-10-27 (q117, Equoria-2d55z): TRAIT_DEFINITIONS is
 *       exactly the twenty-trait roster, and the nightly reveal settings carry
 *       no trait off it. Old contract: legendaryBloodline present in all catalogs
 *       (§E); the owner removed it from the roster, so it must now be absent.
 *   (c) §B — no groom-personality name leaks into the horse trait catalog.
 *   (d) §C/§B — no snake_case key survives in TRAIT_DEFINITIONS.
 */

import { describe, it, expect } from '@jest/globals';
import { traitRevealSettings } from '../config/traitRevealSettings.mjs';
import { getTraitsByType, traitRosterIds } from '../../../utils/epigeneticTraits.mjs';

const DROPPED = ['weatherimmunity', 'nightvision', 'fireresistance', 'waterphobia'];
// The specific groom-personality / temperament "ghost" names the 2026-05-21
// review flagged (groomPersonalityTraits / horseTemperamentAnalysis), which the
// spec §B excludes from the horse epigenetic roster. NOTE: this is NOT the
// generic GROOM_PERSONALITY_VALUES set — "calm" and "confident" are legitimate
// horse epigenetic traits AND groom personalities; the ghosts below are names
// that exist ONLY on the groom side and must never appear as horse traits.
const groomGhosts = [
  'spooky',
  'self_assured',
  'selfAssured',
  'timid',
  'friendly',
  'withdrawn',
  'hardy',
  // 'adaptable' was a groom-only name until the owner put Adaptable on the
  // horse trait roster (2026-10-27, q117), so it is no longer a ghost.
  'sensitive',
  'dependent',
  'steady',
  'delicate',
];

const definitionKeys = getTraitsByType('all');
const revealPolarityKeys = Object.keys(traitRevealSettings.traitPolarity);
const revealRarityKeys = Object.keys(traitRevealSettings.traitRarity);
const allKeys = [...definitionKeys, ...revealPolarityKeys, ...revealRarityKeys];

describe('canonical trait roster — §E dropped names', () => {
  it('none of the four dropped traits appear in any catalog', () => {
    const offenders = allKeys.filter(k => DROPPED.includes(k.toLowerCase()));
    expect(offenders).toEqual([]);
  });
});

describe('canonical trait roster — the owner roster of 2026-10-27 (q117)', () => {
  const ROSTER = [
    'brave',
    'confident',
    'outgoing',
    'affectionate',
    'resilient',
    'fearful',
    'insecure',
    'aloof',
    'fragile',
    'skittish',
    'eagerLearner',
    'peopleTrusting',
    'adaptable',
    'heart',
    'focused',
    'excitable',
    'curious',
    'playful',
    'biddable',
    'competitive',
  ];
  it('TRAIT_DEFINITIONS holds exactly the twenty roster traits', () => {
    expect(definitionKeys).toEqual(ROSTER);
    expect([...traitRosterIds]).toEqual(ROSTER);
  });
  it('nightly reveal rarity and polarity cover exactly the owner roster', () => {
    expect(revealPolarityKeys).toEqual(ROSTER);
    expect(revealRarityKeys).toEqual(ROSTER);
  });
  it('legendaryBloodline, in either casing, is in no catalog', () => {
    expect(allKeys).not.toContain('legendaryBloodline');
    expect(allKeys).not.toContain('legendary_bloodline');
  });
});

describe('canonical trait roster — §B groom-personality names excluded', () => {
  it('no groom-personality ghost appears in the horse trait definition catalog', () => {
    const horseKeys = definitionKeys.map(k => k.toLowerCase());
    const leaked = groomGhosts.filter(g => horseKeys.includes(g.toLowerCase()));
    expect(leaked).toEqual([]);
  });
});

describe('canonical trait roster — §C/§B casing (camelCase, zero snake keys)', () => {
  it('no snake_case key survives in TRAIT_DEFINITIONS', () => {
    const snakeOffenders = definitionKeys.filter(k => k.includes('_'));
    expect(snakeOffenders).toEqual([]);
  });
});
