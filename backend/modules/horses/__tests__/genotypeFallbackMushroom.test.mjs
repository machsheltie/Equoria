/**
 * genotypeFallbackMushroom.test.mjs (Equoria-rolqn)
 *
 * Owner ruling Q-DESK-497 (2026-12-07), option A: the starter-horse fallback
 * color odds give Mushroom a chance of zero, so only the breeds named in q324
 * can ever carry it.
 *
 * The no-breed fallback is `generateGenotype(null)`. Every new player's
 * Thoroughbred starter is minted through it (onboardingService), and so is a
 * Caspian horse or Pony Of The Americas whose breed profile lookup fails
 * (onboardingController sets the profile to null and falls back).
 *
 * Determinism: the generator takes an injected random source and spends one
 * roll per weighted locus, so a constant roll fixes every draw. Sweeping that
 * constant across [0, 1), including the largest double below 1, covers every
 * outcome a single Mushroom draw can have. No statistical looping.
 *
 * The real breed profiles come from backend/data/breeds/*.txt through the
 * same parser the breed sync uses. Nothing in Equoria is mocked.
 */

import { readFile } from 'fs/promises';
import { join } from 'path';
import { describe, it, expect } from '@jest/globals';
import {
  generateGenotype,
  genericStarterWeights,
  sampleWeightedAllele,
} from '../services/genotypeGenerationService.mjs';
import { defaultBreedDataDir, parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const mushroomLocus = 'MFSD12_Mushroom';
const largestRollBelowOne = 1 - Number.EPSILON / 2;

// 0, 0.001, ..., 0.999, then the very top of the roll range.
const rollSweep = [...Array.from({ length: 1000 }, (_, i) => i / 1000), largestRollBelowOne];

function carriesMushroom(pair) {
  return String(pair)
    .split('/')
    .some(allele => allele === 'M' || allele === 'Mu');
}

async function loadBreedProfile(fileName) {
  const raw = await readFile(join(defaultBreedDataDir, fileName), 'utf8');
  return parseBreedSourceFile(raw, fileName).profile;
}

describe('no-breed fallback never mints Mushroom (Q-DESK-497 option A)', () => {
  it('the fallback odds table gives every Mushroom-carrying pair a zero chance', () => {
    const weights = genericStarterWeights[mushroomLocus];
    const mushroomChance = Object.entries(weights)
      .filter(([pair]) => carriesMushroom(pair))
      .reduce((sum, [, weight]) => sum + weight, 0);

    expect(mushroomChance).toBe(0);
    expect(weights['N/N']).toBe(1);
  });

  it('a Thoroughbred starter (fallback path) gets no Mushroom allele at any roll', () => {
    const drawn = new Set();
    for (const roll of rollSweep) {
      drawn.add(generateGenotype(null, () => roll)[mushroomLocus]);
    }
    expect([...drawn]).toEqual(['N/N']);
  });

  it('the top 2% of rolls, where the old fallback minted M/N, now give N/N', () => {
    for (const roll of [0.981, 0.99, 0.999, largestRollBelowOne]) {
      expect(generateGenotype(null, () => roll)[mushroomLocus]).toBe('N/N');
    }
  });

  // q324: Mushroom is never a Caspian horse or Pony Of The Americas allele.
  const neverMushroomBreeds = [['Caspian horse.txt'], ['Pony Of The Americas.txt']];

  it.each(neverMushroomBreeds)(
    '%s: its loaded breed profile gives Mushroom no chance and mints N/N at every roll',
    async fileName => {
      const profile = await loadBreedProfile(fileName);
      const profileWeights = profile.alleleWeights[mushroomLocus];

      // The real profile carries Mushroom data, and none of it can carry Mushroom.
      expect(profileWeights).toBeDefined();
      expect(Object.keys(profileWeights).filter(carriesMushroom)).toEqual([]);
      expect(profile.allowedAlleles[mushroomLocus].filter(carriesMushroom)).toEqual([]);

      for (const roll of rollSweep) {
        expect(generateGenotype(profile, () => roll)[mushroomLocus]).toBe('N/N');
      }
    },
  );

  it.each(neverMushroomBreeds)(
    '%s: a loaded profile with no Mushroom data still mints N/N while its other loci follow the profile',
    async fileName => {
      const profile = await loadBreedProfile(fileName);
      const { [mushroomLocus]: _droppedWeights, ...weightsWithoutMushroom } = profile.alleleWeights;
      const { [mushroomLocus]: _droppedAllowed, ...allowedWithoutMushroom } = profile.allowedAlleles;
      const profileWithoutMushroom = {
        ...profile,
        alleleWeights: weightsWithoutMushroom,
        allowedAlleles: allowedWithoutMushroom,
      };
      expect(profileWithoutMushroom.alleleWeights[mushroomLocus]).toBeUndefined();
      expect(profileWithoutMushroom.allowedAlleles[mushroomLocus]).toBeUndefined();

      const withoutLocus = genotype => {
        const { [mushroomLocus]: _mushroomPair, ...otherLoci } = genotype;
        return otherLoci;
      };
      let differsFromFallback = false;
      for (const roll of rollSweep) {
        const withoutMushroom = generateGenotype(profileWithoutMushroom, () => roll);
        expect(withoutMushroom[mushroomLocus]).toBe('N/N');
        // Still the breed's profile, not the no-breed fallback: every other
        // locus draws exactly what the full loaded profile draws.
        expect(withoutLocus(withoutMushroom)).toEqual(withoutLocus(generateGenotype(profile, () => roll)));
        // Compare pair values locus by locus (not key sets) against the fallback.
        const fromFallback = withoutLocus(generateGenotype(null, () => roll));
        if (Object.entries(fromFallback).some(([locus, pair]) => withoutMushroom[locus] !== pair)) {
          differsFromFallback = true;
        }
      }
      // The comparison above can tell the profile from the fallback.
      expect(differsFromFallback).toBe(true);
    },
  );

  it('a Caspian horse or Pony Of The Americas whose profile lookup fails (null or unusable profile) gets no Mushroom', () => {
    // onboardingController turns a failed or non-object lookup into null.
    for (const failedLookup of [null, undefined, []]) {
      for (const roll of rollSweep) {
        expect(generateGenotype(failedLookup, () => roll)[mushroomLocus]).toBe('N/N');
      }
    }
  });

  it('a seeded run of starters never draws Mushroom', () => {
    const rng = seededRng(4970);
    for (let i = 0; i < 200; i++) {
      expect(carriesMushroom(generateGenotype(null, rng)[mushroomLocus])).toBe(false);
    }
  });
});

describe('breed profiles keep their own Mushroom odds (fix is fallback-only)', () => {
  it('Falabella (the q324 gameplay-only breed) takes its Mushroom pair from its own profile odds, which give Mushroom no chance yet', async () => {
    const falabella = await loadBreedProfile('Falabella.txt');
    const profileWeights = falabella.alleleWeights[mushroomLocus];

    // Falabella's data has no Mushroom chance today. The q324 founder rate
    // (Q-DESK-496: 4% start N/Mu) is Equoria-8xxnf.21's work; when it lands in
    // Falabella.txt this line changes with it.
    expect(Object.keys(profileWeights).filter(carriesMushroom)).toEqual([]);

    for (const roll of rollSweep) {
      expect(generateGenotype(falabella, () => roll)[mushroomLocus]).toBe(
        sampleWeightedAllele(profileWeights, () => roll),
      );
    }
  });

  it('a breed profile that weights M/N still mints M/N: the generator does not block Mushroom itself', () => {
    const q324Profile = {
      allowedAlleles: { [mushroomLocus]: ['N/N', 'M/N'] },
      alleleWeights: { [mushroomLocus]: { 'N/N': 0.95, 'M/N': 0.05 } },
    };

    expect(generateGenotype(q324Profile, () => 0.99)[mushroomLocus]).toBe('M/N');
    expect(generateGenotype(q324Profile, () => 0.5)[mushroomLocus]).toBe('N/N');
  });

  it('only the Mushroom fallback odds changed: other fallback loci still vary', () => {
    expect(Object.keys(genericStarterWeights.Cr_Cream)).toEqual(['n/n', 'Cr/n', 'Cr/Cr']);
    expect(generateGenotype(null, () => largestRollBelowOne).Cr_Cream).toBe('Cr/Cr');
    expect(generateGenotype(null, () => 0).Cr_Cream).toBe('n/n');
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
