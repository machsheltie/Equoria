/**
 * Comtois horse founder coat colors (Equoria-fx4xa, Dot's color audit).
 *
 * Old contract (seed before this bead): Chestnut 60, Bay family 28, Black 12, Silver (one copy) on
 * 10 percent of horses. New contract (owner ruling Q-DESK-682: move only in the direction the
 * research shows, one fixed 5-point step, never to a quoted number): Lafitte 2023 Tables II and III
 * show Chestnut too common, Bay family too rare and Silver far too rare, so Chestnut 55, Bay family
 * 33, Black 12 (unchanged) and Silver on 15 percent of horses (Z/n 0.15, n/n 0.85).
 *
 * Documented cost (constants only, below): the order is still not the thesis order. Table II counts
 * about 77 percent Bay-based, 20 Chestnut-based, 3 Black-based and about 74 percent Silver Bay; the
 * game stays at Chestnut 55 above Bay 33 and Silver on 15 percent after this one step. Two-copy
 * Silver (28 of 104 stallions in Table III) is not added: its share is not known and goes to Dot's
 * research list (Q-DESK-752). Neither study's rates are copied.
 *
 * Targets are percentages of the whole breed. Chestnut 55. Black 12.0015 splits into plain Black
 * 10.2013 and Silver Black 1.8002. Seal Brown (At/At and At/a with E_) 4.4865 splits into plain
 * 3.8135 and Silver Seal 0.673. Bay 28.512 splits into plain 24.2352 and Silver Bay 4.2768. The seed
 * has no dun, roan, cream, gray or pinto allele pair, so the only seal brown modifier coat that may roll is
 * Silver Seal; every other seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls
 * check. Silver shade keys (Silver Bay, Silver Black) are unchanged by this bead and
 * are not re-measured.
 *
 * Streams, each on its own fixed arbitrary seed, sized so each tolerance is at least about 4
 * standard deviations of sampling error (checked on five other seeds in a scratch run): family 0.3
 * points on 450,000 rolls; the Silver dose 0.3 points on 230,000 genotype draws; shade streams force
 * the base color and Silver off and roll only the shade, as breed points (share within the stream
 * times the family percent), tolerance 0.15 or less.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const file = new URL('../../../data/breeds/Comtois horse.txt', import.meta.url);
const familyRolls = 450000;
const familySeed = 20261301;
const genotypeRolls = 230000;
const genotypeSeed = 20261303;
const sealCoatRolls = 4000;
const sealCoatSeed = 20261305;
const noSilver = { 'n/n': 1 };
const shadeStreams = [
  {
    id: 'Bay',
    rolls: 90000,
    seed: 20261306,
    e: { 'E/E': 1 },
    a: { 'A/A': 1 },
    familyPercent: 24.0287,
    tolerance: 0.15,
  },
  {
    id: 'Black',
    rolls: 20000,
    seed: 20261307,
    e: { 'E/E': 1 },
    a: { 'a/a': 1 },
    familyPercent: 10.2013,
    tolerance: 0.15,
  },
  {
    id: 'Chestnut',
    rolls: 460000,
    seed: 20261308,
    e: { 'e/e': 1 },
    a: { 'a/a': 1 },
    familyPercent: 55,
    tolerance: 0.15,
  },
  {
    id: 'Seal Brown',
    rolls: 2000,
    seed: 20261309,
    e: { 'E/E': 1 },
    a: { 'At/a': 1 },
    familyPercent: 3.8135,
    tolerance: 0.14,
  },
];
const familyTolerance = 0.3;
const genotypeTolerance = 0.3;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Light Seal Brown',
  'Dark Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const silverNames = ['Silver Bay', 'Silver Black', 'Silver Seal'];
const sealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];

// Family targets, percent of the whole breed.
const familyTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 55 },
  { label: 'Plain Black', names: blackNames, percent: 10.2013 },
  { label: 'Silver Black', names: ['Silver Black'], percent: 1.8002 },
  { label: 'Plain Seal Brown', names: sealNames, percent: 3.8135 },
  { label: 'Silver Seal', names: ['Silver Seal'], percent: 0.673 },
  { label: 'Plain Bay', names: bayNames, percent: 24.2352 },
  { label: 'Silver Bay', names: ['Silver Bay'], percent: 4.2768 },
];

// Shade targets, percent of the whole breed, with the stream and shadeBias key that set them.
const shadeTargets = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', percent: 11.7741 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', percent: 2.1626 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', percent: 2.8834 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', percent: 2.1626 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', percent: 3.8446 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', percent: 1.2014 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', percent: 5.10065 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', percent: 5.10065 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', percent: 15.95 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', percent: 17.6 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', percent: 6.05 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', percent: 3.85 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', percent: 11.55 },
  ...[
    ['Standard Seal Brown', 'standard'],
    ['Light Seal Brown', 'light'],
    ['Dark Seal Brown', 'dark'],
    ['Black Seal Brown', 'black'],
    ['Mahogany Seal Brown', 'mahogany'],
    ['Chocolate Seal Brown', 'chocolate'],
  ].map(([coat, key]) => ({ names: [coat], family: 'Seal Brown', key, percent: 3.8135 / 6 })),
];
// The bay stream forces A/A, so it rolls the plain shades: 24.2352 less the 0.2065 that is Wild Bay.
const familyPercents = { Bay: 24.0287, Black: 10.2013, Chestnut: 55, 'Seal Brown': 3.8135 };
const shadeTolerances = { Bay: 0.15, Black: 0.15, Chestnut: 0.15, 'Seal Brown': 0.14 };

// Gaps to the thesis after one step, constants only (no roll): game value against the cited figure.
const documentedCosts = {
  question: 'Q-DESK-682',
  twoCopyQuestion: 'Q-DESK-752',
  silverBayThesisPercent: 74,
  silverAnyGamePercent: 15,
  bayFamilyThesisPercent: 77,
  bayFamilyGamePercent: 33,
  chestnutThesisPercent: 20,
  chestnutGamePercent: 55,
};

const flagNames = ['isAppaloosa', 'isWhite', 'hasTobiano', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle'];

function roll(profile, seed, rolls) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, rolls };
}

const forcedProfile = (profile, loci) => {
  const forced = JSON.parse(JSON.stringify(profile));
  Object.assign(forced.alleleWeights, loci);
  return forced;
};

// Seal brown modifier names this breed's own seed genes can roll. Every other name of the namer is absent.
const rollingSealModifierNames = ['Silver Seal'];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Comtois horse coat colors (Equoria-fx4xa)', () => {
  let name;
  let profile;
  let familyStream;
  let sealCoatStream;
  const shadeStreamsById = {};
  const allStreams = () => [familyStream, sealCoatStream, ...Object.values(shadeStreamsById)];

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Comtois horse.txt'));
    familyStream = roll(profile, familySeed, familyRolls);
    sealCoatStream = roll(
      forcedProfile(profile, { E_Extension: { 'E/E': 1 }, A_Agouti: { 'At/a': 1 } }),
      sealCoatSeed,
      sealCoatRolls,
    );
    for (const { id, rolls, seed, e, a } of shadeStreams) {
      shadeStreamsById[id] = roll(
        forcedProfile(profile, { E_Extension: e, A_Agouti: a, Z_Silver: noSilver }),
        seed,
        rolls,
      );
    }
  }, 150000);

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, percent, tolerance, familyPercent = 100) =>
    expect([names, Math.abs(share(stream, names) * familyPercent - percent) < tolerance]).toEqual([names, true]);

  it('reads the Comtois horse seed and pins its founder weights', () => {
    expect(name).toBe('Comtois horse');
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.3375, 'E/E': 0.1125 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2667,
      'A/a': 0.3485,
      'A/A': 0.1858,
      'A+/A': 0.0019,
      'A+/a': 0.0035,
      'A/At': 0.0939,
      'At/At': 0.0117,
      'At/a': 0.088,
    });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.85, 'Z/n': 0.15 });
  });

  it('rolls only the named bay, seal brown, chestnut, black and silver coats, with no pattern flags', () => {
    const known = new Set([...bayNames, ...sealNames, ...chestnutNames, ...blackNames, ...silverNames]);
    for (const stream of allStreams()) {
      expect([...stream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('never rolls a modifier on the seal brown base, each checked by name', () => {
    for (const modifier of sealModifierNames) {
      expect([modifier, allStreams().some(stream => stream.counts.has(modifier))]).toEqual([modifier, false]);
    }
  });

  it('rolls each color family at its share of the whole breed', () => {
    for (const { names, percent } of familyTargets) {
      near(familyStream, names, percent, familyTolerance);
    }
    // The forced bay stream carries no A+ allele, so Wild Bay is checked here and never rolls there.
    near(familyStream, ['Wild Bay'], 0.2065, 0.06);
    expect(shadeStreamsById.Bay.counts.has('Wild Bay')).toBe(false);
    near(familyStream, [...bayNames, ...sealNames, 'Silver Bay', 'Silver Seal'], 33, familyTolerance);
    near(familyStream, [...blackNames, 'Silver Black'], 12, familyTolerance);
  });

  it('draws one-copy Silver on 15 percent of founders and never two copies', () => {
    const rng = seededRng(genotypeSeed);
    const counts = { 'n/n': 0, 'Z/n': 0, 'Z/Z': 0 };
    for (let i = 0; i < genotypeRolls; i++) {
      counts[generateGenotype(profile, rng).Z_Silver] += 1;
    }
    expect(Math.abs((counts['Z/n'] / genotypeRolls) * 100 - 15)).toBeLessThan(genotypeTolerance);
    expect(Math.abs((counts['n/n'] / genotypeRolls) * 100 - 85)).toBeLessThan(genotypeTolerance);
    expect(counts['Z/Z']).toBe(0);
  });

  it('rolls only seal brown coats on a forced seal brown base, with Silver Seal among them', () => {
    const known = new Set([...sealNames, 'Silver Seal']);
    expect([...sealCoatStream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
    expect(sealCoatStream.counts.has('Silver Seal')).toBe(true);
  });

  it('rolls every forced base color only as coats of its own family', () => {
    const families = { Bay: bayNames, Black: blackNames, Chestnut: chestnutNames, 'Seal Brown': sealNames };
    for (const [id, names] of Object.entries(families)) {
      expect([id, [...shadeStreamsById[id].counts.keys()].filter(coat => !names.includes(coat))]).toEqual([id, []]);
    }
  });

  it('rolls every shade at its share of the whole breed', () => {
    for (const { names, percent, family } of shadeTargets) {
      near(shadeStreamsById[family], names, percent, shadeTolerances[family], familyPercents[family]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key } of shadeTargets) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercents[family];
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * familyPercents[family] - base);
      });
      expect([names, shadeTolerances[family] < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('records the documented cost to the thesis figures, naming the owner questions', () => {
    expect(documentedCosts.question).toBe('Q-DESK-682');
    expect(documentedCosts.twoCopyQuestion).toBe('Q-DESK-752');
    expect(documentedCosts.silverAnyGamePercent).toBeLessThan(documentedCosts.silverBayThesisPercent);
    expect(documentedCosts.bayFamilyGamePercent).toBeLessThan(documentedCosts.bayFamilyThesisPercent);
    expect(documentedCosts.chestnutGamePercent).toBeGreaterThan(documentedCosts.chestnutThesisPercent);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, allStreams().some(stream => stream.counts.has(name))]).toEqual([name, false]);
  });
});
