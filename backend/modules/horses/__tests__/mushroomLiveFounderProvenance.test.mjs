/**
 * mushroomLiveFounderProvenance.test.mjs
 *
 * Equoria-8xxnf.21: owner ruling q324 against the founder path the game uses
 * today. Mushroom (MFSD12_Mu) belongs to documented Shetland and
 * Miniature-derived populations. Falabella may carry it only as a labeled
 * gameplay-only rare founder. Caspian horse and Pony Of The Americas never
 * carry it.
 *
 * Every live founder (store purchase, onboarding breed choice, POST /horses,
 * a foal with no parent genotype) is minted by legacy generateGenotype from
 * breeds.breedGeneticProfile, which is loaded from backend/data/breeds/*.txt.
 * That path writes colorGenotype, which has no field for a provenance label,
 * and the live namer shows Mushroom from a single copy. So a breed whose
 * MFSD12_Mu provenance is excluded, gameplay-only or undocumented must not be
 * able to mint an M allele from its live profile. The labeled Falabella
 * founder belongs to the dark genome-native generator (Equoria-8xxnf.11),
 * which stays dark until the complete cutover (Q-GEN-CUTOVER).
 *
 * Owner ruling Q-DESK-496 (2026-12-07) set the rate from the real breed:
 * research Equoria-8xxnf.26 found 4% of new Falabellas start with one hidden
 * Mushroom copy (N/Mu), 96% with none, and none with two. The dark provenance
 * policy holds that rate and draws the labeled founder copy for .11 to call.
 *
 * Pure functions, real seed data, real generator, seeded RNG. No mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { evaluateBreedProvenance } from '../services/appearanceBreedProvenance.mjs';
import { drawFounderVariantCopies, getApprovedFounderCarrierRate } from '../services/appearanceFounderCarrierRates.mjs';
import { fromLegacyColorGenotype } from '../services/legacyColorGenotypeConversion.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const breedsDir = resolve(__dirname, '../../../data/breeds');

const seedProfiles = {};
for (const file of readdirSync(breedsDir)) {
  const body = readFileSync(join(breedsDir, file), 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  seedProfiles[name] = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
}

const locus = 'MFSD12_Mushroom';
const draws = 2000;

function hasMushroomAllele(pair) {
  return typeof pair === 'string' && pair.split('/').includes('M');
}

/**
 * Every MFSD12_Mushroom pair the live generator could return for a profile:
 * any positively weighted pair and any allowed pair. Over-inclusive on
 * purpose, so a rare weight cannot slip past a sampled run.
 */
function liveMushroomCandidates(profile) {
  const weights = profile?.alleleWeights?.[locus] ?? {};
  const allowed = profile?.allowedAlleles?.[locus] ?? [];
  const weighted = Object.entries(weights)
    .filter(([, weight]) => weight > 0)
    .map(([pair]) => pair);
  return [...new Set([...weighted, ...allowed])];
}

function canMintMushroomLive(profile) {
  return liveMushroomCandidates(profile).some(hasMushroomAllele);
}

function drawMushroomPairs(profile, seed) {
  const rng = seededRng(seed);
  const seen = new Set();
  for (let i = 0; i < draws; i++) {
    seen.add(generateGenotype(profile, rng)[locus]);
  }
  return seen;
}

const clone = value => JSON.parse(JSON.stringify(value));

/** A copy of a real profile with a Mushroom carrier weight planted in it. */
function withPlantedCarrier(profile) {
  const planted = clone(profile);
  planted.allowedAlleles[locus] = ['N/N', 'M/N'];
  planted.alleleWeights[locus] = { 'N/N': 0.5, 'M/N': 0.5 };
  return planted;
}

describe('q324 Mushroom in the live founder path (Equoria-8xxnf.21)', () => {
  it('finds the three q324 breeds in the seed data', () => {
    for (const breed of ['Falabella', 'Caspian horse', 'Pony Of The Americas']) {
      expect(seedProfiles[breed]).toBeDefined();
    }
  });

  it.each(['Caspian horse', 'Pony Of The Americas'])(
    '%s is excluded by q324 and its live profile never mints Mushroom',
    breed => {
      expect(evaluateBreedProvenance('MFSD12_Mu', breed)).toMatchObject({
        eligible: false,
        reason: 'explicitlyExcludedByRuling',
        rulingRef: 'q324',
      });
      const profile = seedProfiles[breed];
      expect(canMintMushroomLive(profile)).toBe(false);
      expect([...drawMushroomPairs(profile, 0x324)].filter(hasMushroomAllele)).toEqual([]);
    },
  );

  it('Falabella is eligible only as a labeled gameplay-only rare founder, so the unlabeled live profile never mints Mushroom', () => {
    expect(evaluateBreedProvenance('MFSD12_Mu', 'Falabella')).toMatchObject({
      eligible: true,
      evidenceBasis: 'xGameplayOnly',
      rareFounder: true,
      reason: 'gameplayOnlyRareFounder',
      rulingRef: 'q324',
    });
    const profile = seedProfiles.Falabella;
    expect(canMintMushroomLive(profile)).toBe(false);
    expect([...drawMushroomPairs(profile, 0x324)].filter(hasMushroomAllele)).toEqual([]);
  });

  it('a seed breed may mint Mushroom from its live profile only with documented q324 provenance', () => {
    const offenders = Object.entries(seedProfiles)
      .filter(([, profile]) => canMintMushroomLive(profile))
      .filter(([breed]) => evaluateBreedProvenance('MFSD12_Mu', breed).evidenceBasis !== 'documented')
      .map(([breed]) => breed);
    expect(offenders).toEqual([]);
  });

  it('flags a planted Mushroom carrier in each q324-restricted live profile, and the generator would mint it', () => {
    for (const breed of ['Falabella', 'Caspian horse', 'Pony Of The Americas']) {
      const planted = withPlantedCarrier(seedProfiles[breed]);
      expect(canMintMushroomLive(planted)).toBe(true);
      expect(drawMushroomPairs(planted, 0x324).has('M/N')).toBe(true);
    }
  });
});

/** A random source that returns `value` and counts how often it was asked. */
function fixedRandom(value) {
  const random = () => {
    random.calls += 1;
    return value;
  };
  random.calls = 0;
  return random;
}

describe('q324 Falabella founder carrier rate in the dark provenance policy (Q-DESK-496)', () => {
  it('holds the owner-approved Falabella rate: 4% start with one Mushroom copy', () => {
    expect(getApprovedFounderCarrierRate('MFSD12_Mu', 'Falabella')).toBe(0.04);
    expect(getApprovedFounderCarrierRate('MFSD12_Mu', '  falabella ')).toBe(0.04);
  });

  it('gives every approved rate to a real seed breed that is eligible for the variant', () => {
    const seedBreeds = Object.keys(seedProfiles);
    const withRate = seedBreeds.filter(breed => getApprovedFounderCarrierRate('MFSD12_Mu', breed) !== null);
    expect(withRate).toEqual(['Falabella']);
    for (const breed of withRate) {
      const rate = getApprovedFounderCarrierRate('MFSD12_Mu', breed);
      expect(rate).toBeGreaterThan(0);
      expect(rate).toBeLessThan(1);
      expect(evaluateBreedProvenance('MFSD12_Mu', breed).eligible).toBe(true);
    }
  });

  it('draws one Mushroom copy for a Falabella founder below the rate, labeled gameplay-only', () => {
    expect(drawFounderVariantCopies('MFSD12_Mu', 'Falabella', fixedRandom(0.0399))).toEqual({
      unitId: 'MFSD12_Mu',
      copies: 1,
      evidenceBasis: 'xGameplayOnly',
      reason: 'gameplayOnlyRareFounder',
      rulingRef: 'q324',
    });
  });

  it('draws no copy for a Falabella founder at or above the rate, and never two copies', () => {
    expect(drawFounderVariantCopies('MFSD12_Mu', 'Falabella', fixedRandom(0.04))).toEqual({
      unitId: 'MFSD12_Mu',
      copies: 0,
      evidenceBasis: 'none',
      reason: 'notDrawn',
      rulingRef: 'q324',
    });
    expect(drawFounderVariantCopies('MFSD12_Mu', 'Falabella', fixedRandom(0)).copies).toBe(1);
  });

  it('seeds about 4 in 100 Falabella founders over a seeded run', () => {
    const random = seededRng(0x496);
    const founders = 100000;
    let carriers = 0;
    for (let i = 0; i < founders; i++) {
      const draw = drawFounderVariantCopies('MFSD12_Mu', 'Falabella', random);
      expect(draw.copies === 0 || draw.copies === 1).toBe(true);
      carriers += draw.copies;
    }
    // Binomial sd at 4% of 100,000 is about 62; the bound is about 4.8 sd.
    expect(carriers).toBeGreaterThan(3700);
    expect(carriers).toBeLessThan(4300);
  });

  it.each(['Caspian horse', 'Pony Of The Americas'])(
    '%s founders never receive Mushroom, even on the lowest roll',
    breed => {
      const random = fixedRandom(0);
      expect(drawFounderVariantCopies('MFSD12_Mu', breed, random)).toEqual({
        unitId: 'MFSD12_Mu',
        copies: 0,
        evidenceBasis: 'none',
        reason: 'explicitlyExcludedByRuling',
        rulingRef: 'q324',
      });
      expect(random.calls).toBe(0);
    },
  );

  it('no other seed breed founder receives Mushroom, even on the lowest roll', () => {
    const seeded = Object.keys(seedProfiles)
      .filter(breed => breed !== 'Falabella')
      .filter(breed => drawFounderVariantCopies('MFSD12_Mu', breed, fixedRandom(0)).copies !== 0);
    expect(seeded).toEqual([]);
    expect(drawFounderVariantCopies('MFSD12_Mu', 'Thoroughbred', fixedRandom(0))).toMatchObject({
      copies: 0,
      reason: 'outsideDocumentedProvenance',
    });
  });

  it('an eligible breed with no owner-approved rate seeds nothing', () => {
    const random = fixedRandom(0);
    expect(drawFounderVariantCopies('MFSD12_Mu', 'Shetland Pony', random)).toEqual({
      unitId: 'MFSD12_Mu',
      copies: 0,
      evidenceBasis: 'none',
      reason: 'noApprovedFounderRate',
      rulingRef: 'q324',
    });
    expect(random.calls).toBe(0);
  });

  it.each([1, -0.01, Number.NaN, undefined])('refuses a random source that returns %p', value => {
    expect(() => drawFounderVariantCopies('MFSD12_Mu', 'Falabella', () => value)).toThrow(RangeError);
  });

  it('leaves existing horses alone: a legacy genome converts with legacy provenance, not the founder label', () => {
    const notCarrier = fromLegacyColorGenotype({ MFSD12_Mushroom: 'N/N' }).genome;
    expect(notCarrier.migrationProvenance).toBe('legacyInferred');
    expect(JSON.stringify(notCarrier)).not.toContain('MFSD12_Mu');

    const legacyCarrier = fromLegacyColorGenotype({ MFSD12_Mushroom: 'M/N' }).genome;
    expect(legacyCarrier.migrationProvenance).toBe('legacyInferred');
    expect(JSON.stringify(legacyCarrier)).toContain('MFSD12_Mu');
    expect(JSON.stringify(legacyCarrier)).not.toContain('xGameplayOnly');
  });

  it('stays dark: the horses barrel exports neither founder-rate function', async () => {
    const barrel = await import('../index.mjs');
    expect(Object.hasOwn(barrel, 'drawFounderVariantCopies')).toBe(false);
    expect(Object.hasOwn(barrel, 'getApprovedFounderCarrierRate')).toBe(false);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
