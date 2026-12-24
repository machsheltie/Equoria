/**
 * Borana founder coat colors (Equoria-jpaka, Dot's color audit).
 *
 * Old contract (seed before this bead): Bay family 85.5, Black 9.5, Chestnut 5 percent of genotype draws
 * (E weights 0.05 / 0.40 / 0.55 for e/e, E/e, E/E; a/a 0.10). New contract (owner rulings Q-DESK-680 A, home
 * population, and Q-DESK-682 B: move only in the direction the research shows, one fixed 5-point step, never to a
 * quoted number): the only field description (Kefena et al. 2012, FAO, Borana section) reports Bay throughout the
 * population studied around Megga. It is a description, not a census, so it is direction evidence only. Bay rises 5
 * points to 90.5, taken half from Black (9.5 -> 7.0) and half from Chestnut (5.0 -> 2.5); recessive carriage is kept.
 * The Seal Brown (At) share of the Bay family stays 12 percent, so the A weights are re-solved in proportion.
 * Shade splits, markings, modifiers and every other locus are unchanged. No white-marking change (Q-DESK-683).
 *
 * Documented cost (constants only, below): the Bay family stays below an all-Bay population after this one step;
 * later steps await Stacey (Q-DESK-682).
 *
 * Targets are percentages of the whole breed, hard-coded. The seed has no Grey, Cream, Dun, Roan, Pinto or Silver
 * allele pair, so only Bay, Seal Brown, Chestnut and Black coats roll (Seal Brown counts inside the Bay family of
 * the draw). Plain shares: Black 7.0005, Bay 79.638, Seal Brown 10.8615, Chestnut 2.5. Chestnut had one
 * shade before Equoria-j6cg4. No seal brown modifier coat can roll;
 * every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 *
 * Streams, each on its own fixed arbitrary seed, sized so each tolerance is at least about 4 standard deviations of
 * sampling error (checked on five other seeds in a scratch run): family 0.3 points on 320,000 rolls; shade streams
 * force the base color and roll only the shade, as breed points (share within the stream times the family percent),
 * tolerance 0.15 or less.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: only some shades
 * of bay and chestnut rolled, and never Wild Bay. New contract: every shade of each color rolls, and Wild Bay is rare and
 * counted inside bay. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const file = new URL('../../../data/breeds/Borana.txt', import.meta.url);
const familyRolls = 320000;
const familySeed = 20261891;
const shadeStreams = [
  {
    id: 'Bay',
    rolls: 1200000,
    seed: 20261892,
    e: { 'E/E': 1 },
    a: { 'A/A': 1 },
    familyPercent: 78.9848,
    tolerance: 0.15,
  },
  {
    id: 'Black',
    rolls: 12000,
    seed: 20261893,
    e: { 'E/E': 1 },
    a: { 'a/a': 1 },
    familyPercent: 7.0005,
    tolerance: 0.15,
  },
  {
    id: 'Chestnut',
    rolls: 12000,
    seed: 20261894,
    e: { 'e/e': 1 },
    a: { 'a/a': 1 },
    familyPercent: 2.5,
    tolerance: 0.05,
  },
  {
    id: 'Seal Brown',
    rolls: 12000,
    seed: 20261895,
    e: { 'E/E': 1 },
    a: { 'At/a': 1 },
    familyPercent: 10.8615,
    tolerance: 0.15,
  },
];
const familyTolerance = 0.3;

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
const sealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];

// Family targets, percent of the whole breed.
const familyTargets = [
  { label: 'Black', names: blackNames, percent: 7.0005 },
  { label: 'Bay', names: bayNames, percent: 79.638 },
  { label: 'Seal Brown', names: sealNames, percent: 10.8615 },
  { label: 'Chestnut', names: chestnutNames, percent: 2.5 },
];

// Shade targets, percent of the whole breed, with the stream and shadeBias key that set them.
const shadeTargets = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', percent: 38.7025 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', percent: 7.1086 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', percent: 9.4782 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', percent: 7.1086 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', percent: 12.6376 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', percent: 3.9492 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', percent: 0.725 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', percent: 0.8 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', percent: 0.275 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', percent: 0.175 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', percent: 0.525 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', percent: 3.50025 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', percent: 3.50025 },
  ...[
    ['Standard Seal Brown', 'standard'],
    ['Light Seal Brown', 'light'],
    ['Dark Seal Brown', 'dark'],
    ['Black Seal Brown', 'black'],
    ['Mahogany Seal Brown', 'mahogany'],
    ['Chocolate Seal Brown', 'chocolate'],
  ].map(([coat, key]) => ({ names: [coat], family: 'Seal Brown', key, percent: 10.8615 / 6 })),
];
// The bay stream forces A/A, so it rolls the plain shades only: 79.638 less the 0.6533 that is Wild Bay.
const familyPercents = { Bay: 78.9848, Black: 7.0005, Chestnut: 2.5, 'Seal Brown': 10.8615 };
const shadeTolerances = { Bay: 0.15, Black: 0.15, Chestnut: 0.05, 'Seal Brown': 0.15 };

// Gap to the field description after one step, constants only (no roll).
const documentedCosts = {
  question: 'Q-DESK-682',
  bayFieldDescriptionPercent: 100,
  bayGameGenotypePercent: 90.5,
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

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Borana coat colors (Equoria-jpaka)', () => {
  let name;
  let profile;
  let familyStream;
  const shadeStreamsById = {};
  const allStreams = () => [familyStream, ...Object.values(shadeStreamsById)];

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Borana.txt'));
    familyStream = roll(profile, familySeed, familyRolls);
    for (const { id, rolls, seed, e, a } of shadeStreams) {
      shadeStreamsById[id] = roll(forcedProfile(profile, { E_Extension: e, A_Agouti: a }), seed, rolls);
    }
  }, 140000);

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, percent, tolerance, familyPercent = 100) =>
    expect([names, Math.abs(share(stream, names) * familyPercent - percent) < tolerance]).toEqual([names, true]);

  it('reads the Borana seed and pins its founder weights', () => {
    expect(name).toBe('Borana');
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.025, 'E/e': 0.425, 'E/E': 0.55 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.0718,
      'A/a': 0.3676,
      'A/A': 0.294,
      'A/At': 0.1485,
      'At/At': 0.0186,
      'At/a': 0.0928,
      'A+/A': 0.003,
      'A+/a': 0.0037,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 532, status: 'derived' });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
  });

  it('leaves white markings and modifiers unchanged', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.05, snip: 0.06 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.05, pangare: 0.15, rabicano: 0.04 });
  });

  it('rolls only the named base coats, with no pattern flags', () => {
    const known = new Set([...bayNames, ...sealNames, ...chestnutNames, ...blackNames]);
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
    near(familyStream, ['Wild Bay'], 0.6533, 0.06);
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
    // The forced bay stream carries no A+ allele, so it never rolls Wild Bay.
    expect(shadeStreamsById.Bay.counts.has('Wild Bay')).toBe(false);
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

  it('records the documented cost to the field description, naming the owner question', () => {
    expect(documentedCosts.question).toBe('Q-DESK-682');
    expect(documentedCosts.bayGameGenotypePercent).toBeLessThan(documentedCosts.bayFieldDescriptionPercent);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, allStreams().some(stream => stream.counts.has(name))]).toEqual([name, false]);
  });
});
