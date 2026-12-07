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
 * Pure functions, real seed data, real generator, seeded RNG. No mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { evaluateBreedProvenance } from '../services/appearanceBreedProvenance.mjs';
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
