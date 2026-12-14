/**
 * Budyonny founder coat colors (Equoria-juw85, from the owner-requested breed color audit).
 *
 * Old contract (seed before this bead): Chestnut 50, Bay 35, Black 15 before Grey, Grey 10.
 * New contract: one 5-point step in the direction the All-Russian Horse Breeding Institute selection
 * program (2015-24, section 2.3, Tables 9-10) shows: Chestnut 55, Bay 35, Black 10 before Grey, and
 * Grey 5 (Q-DESK-682: small fixed steps, never to a quoted number). Gray masks the base color, so the
 * targets below are percent of the whole breed with the 5 percent gray removed (x 0.95).
 *
 * Documented cost: the program's dated core-mare counts (about 75 percent Chestnut, 4 of 208 Black,
 * no Grey) lie further than one step away, so the mix stays short of them. Palomino (3 of 148
 * private mares in 2004) is not added: it has no usable share and waits on Dot's color research
 * (Q-DESK-752). Chestnut shade weights are unchanged (no published shade figures).
 *
 * Targets are hard-coded constants. Seal Brown (At/At and At/a with E_, 4.519) is part of the Bay
 * family (33.25); plain Bay is 28.731. The seed has no dun, roan, cream, silver or pinto allele
 * pair, so no seal brown modifier coat may roll; each is checked by name. Breeding keeps any
 * non-lethal genotype whose alleles belong to the breed, so these are starting rolls only.
 *
 * Streams: family stream 450000 rolls (tolerance 0.3, at least 4 sampling deviations) and shade
 * stream 1200000 rolls (tolerance 0.15, at least 4 deviations); five other seeds (1-5, 11-15) each passed with
 * a worst deviation of 0.112 / 0.095 points before these seeds were fixed.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Budyonny.txt', import.meta.url);
const familyRolls = 450000;
const shadeRolls = 1200000;
const familyTolerance = 0.3;
const shadeTolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Light Seal Brown',
  'Dark Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
  'Sealskin',
];
const chestnutNames = ['Light Chestnut', 'Red Chestnut', 'Dark Chestnut', 'Liver Chestnut'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const sealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];
const grey = 'GREY';

const familyTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 52.25 },
  { label: 'Bay family', names: [...bayNames, ...sealNames], percent: 33.25 },
  { label: 'Black', names: blackNames, percent: 9.5 },
  { label: 'Seal Brown', names: sealNames, percent: 4.519 },
  { label: 'Grey', names: [grey], percent: 5 },
];

const shadeTargets = [
  { names: ['Light Chestnut'], percent: 14.27 },
  { names: ['Red Chestnut'], percent: 18.97 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 19.01 },
  { names: ['Standard Bay'], percent: 11.4924 },
  { names: ['Golden Bay'], percent: 8.6193 },
  { names: ['Mahogany Bay'], percent: 8.6193 },
  { names: ['Nonfading Black'], percent: 4.75 },
  { names: ['Fading Black'], percent: 4.75 },
  ...sealNames.map(name => ({ names: [name], percent: 4.519 / 7 })),
];

function roll(profile, seed, rolls) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    const key = phenotype.isGrey ? grey : phenotype.colorName;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const flag of [
      'isAppaloosa',
      'isWhite',
      'isRoan',
      'hasTobiano',
      'hasFrameOvero',
      'hasSabino',
      'hasSplash',
      'isBrindle',
    ]) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, rolls };
}

describe('Budyonny coat colors (Equoria-juw85)', () => {
  let name;
  let profile;
  let familyStream;
  let shadeStream;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Budyonny.txt'));
    familyStream = roll(profile, 20261217, familyRolls);
    shadeStream = roll(profile, 20261218, shadeRolls);
  }, 90000);

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, percent, tolerance) =>
    expect([names, Math.abs(share(stream, names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('reads the Budyonny seed and pins the stepped base and gray weights', () => {
    expect(name).toBe('Budyonny');
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.315, 'E/E': 0.135 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2223,
      'A/a': 0.3733,
      'A/A': 0.1991,
      'A/At': 0.0996,
      'At/At': 0.0124,
      'At/a': 0.0933,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.0425, 'G/G': 0.0075 });
  });

  it('rolls only the named bay, seal brown, chestnut and black coats, with no pattern flags', () => {
    for (const stream of [familyStream, shadeStream]) {
      const known = new Set([...bayNames, ...sealNames, ...chestnutNames, ...blackNames, grey]);
      expect([...stream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('never rolls a modifier on the seal brown base', () => {
    for (const modifier of sealModifierNames) {
      expect([modifier, familyStream.counts.has(modifier) || shadeStream.counts.has(modifier)]).toEqual([
        modifier,
        false,
      ]);
    }
  });

  it('rolls each family at its share of the whole breed: Chestnut 52.25, Bay family 33.25, Black 9.5, Grey 5', () => {
    for (const { names, percent } of familyTargets) {
      near(familyStream, names, percent, familyTolerance);
    }
  });

  it('rolls every shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeTargets) {
      near(shadeStream, names, percent, shadeTolerance);
    }
  });
});
