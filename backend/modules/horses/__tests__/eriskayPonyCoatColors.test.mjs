/**
 * Eriskay Pony coat colors (Equoria-9crtv). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Grey 94%      every gray coat together (no white-gene or cream coats are seeded)
 *   Black 4%      Nonfading 3.08, Fading 0.92
 *   Bay 2%        Standard 0.98, Golden 0.18, Blood 0.24, Copper 0.18, Mahogany 0.32, Honey 0.10, Wild 0
 * Solved in order: gray (G/g 0.92 + G/G 0.02), then the E and A loci on the remaining 6 percent
 * (E/E only, a/a 0.6667 of them is black, A/- 0.3333 is bay). No chestnut, dun, cream, roan or pinto
 * among starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to the
 * breed, so two gray parents can foal a G/G (an ordinary gray); this test covers starting horses only.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): the bay breed carries seal brown. 20% of the
 * A copies are At, so about 15.2% of the bay share (At/At and At/a) rolls as seal brown, counted
 * inside bay (0.30 of the whole breed); the other bay coats keep the rest.
 *
 * Wild Bay has no shade weight, so it never rolls.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a statement
 * about the fit, and a test proves every shade tolerance is smaller than the shift a 0.05 change in
 * that shade's own weight would cause. Black and bay are only 6 percent of the breed, so their
 * shades are too rare for 100k whole-breed rolls to meet that rule: they are measured on their own
 * stream of 500k real genotypes, and the non-gray ones go through the real color engine. Phenotype
 * rolls use a stream of their own, never the genotype stream.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Eriskay Pony.txt');
const rolls = 100000;
const shadeRolls = 500000;
const familyRolls = 1000000;
const familySigmas = 4.2;
const familySeed = 20261231;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const familyTolerance = percent => familySigmas * sampleDeviation(percent, familyRolls);
// Whole-breed family shares in percent, hard-coded (Equoria-48t69 re-check; no number moved). Counted from real
// genotypes only: Grey = any G; Black = a/a without G; Bay = A/- without G, with seal brown (At/At, At/a) inside it.
const familyTargets = [
  { label: 'Grey', percent: 94 },
  { label: 'Black', percent: 4 },
  { label: 'Bay (seal brown included)', percent: 2 },
  { label: 'Seal brown (At/At and At/a, non-Grey)', percent: 0.3042 },
];
// Every seal brown name besides the plain family the real namer can produce: this breed has no Dun, Roan, Cream,
// Silver, Champagne, Pearl, Snowdrop, Sunshine or Mushroom gene, so none of them can ever roll.
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// (At/At 0.004 + At/a 0.0467) / A/- 0.3333 of the bay horses are seal brown.
const sealShare = 0.0507 / 0.3333;

// Hard-coded targets from bead Equoria-9crtv ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Bay 2, Black 4).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Bay': 0.98,
  'Golden Bay': 0.18,
  'Blood Bay': 0.24,
  'Copper Bay': 0.18,
  'Mahogany Bay': 0.32,
  'Honey Bay': 0.1,
  'Nonfading Black': 3.08,
  'Fading Black': 0.92,
};
const beadFamilyTotal = { Bay: 2, Black: 4 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Shade checks on the non-gray stream, as shares of the bay coats that are not seal brown (Bay)
// or of the black horses (Black). The expected share is the shadeBias weight over the family total.
const bayShadeChecks = [
  { names: ['Standard Bay'], key: 'standard' },
  { names: ['Golden Bay'], key: 'light' },
  { names: ['Blood Bay'], key: 'blood' },
  { names: ['Copper Bay'], key: 'copper' },
  { names: ['Mahogany Bay'], key: 'dark' },
  { names: ['Honey Bay'], key: 'honey' },
].map(check => ({ ...check, family: 'Bay', tolerance: 0.015 }));
const blackShadeChecks = [
  { names: ['Nonfading Black'], key: 'standard', family: 'Black', tolerance: 0.01 },
  { names: ['Fading Black'], key: 'faded', family: 'Black', tolerance: 0.01 },
];

describe('Eriskay Pony coat colors (Equoria-9crtv)', () => {
  let profile;
  const counts = new Map();
  const shadeCounts = new Map();
  const flags = new Set();
  const familyCounts = { grey: 0, black: 0, bay: 0, seal: 0 };

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Eriskay Pony.txt'));
    const rng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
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
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Bay and black shades: their own seeded streams (genotypes, then phenotypes).
    const genotypeRng = seededRng(20261218);
    const phenotypeRng = seededRng(20261219);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      if (genotype.G_Gray === 'g/g') {
        const name = calculateBreedPhenotype(genotype, profile, phenotypeRng).colorName;
        shadeCounts.set(name, (shadeCounts.get(name) ?? 0) + 1);
      }
    }
    // Family shares on a stream of their own (genotypes only, so a million rolls stay cheap).
    const familyRng = seededRng(familySeed);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (genotype.G_Gray.includes('G')) {
        familyCounts.grey++;
      } else if (genotype.A_Agouti === 'a/a') {
        familyCounts.black++;
      } else {
        familyCounts.bay++;
        if (['At/At', 'At/a'].includes(genotype.A_Agouti)) {
          familyCounts.seal++;
        }
      }
    }
  }, 240000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const shadeTotal = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0);
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only gray, black, bay and seal brown coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect([...counts.keys()].filter(name => name.includes('Chestnut'))).toEqual([]);
    expect(grayNames().length).toBeGreaterThan(0);
  });

  it('rolls gray 94, black 4 and bay 2 (seal brown inside it) of the whole breed', () => {
    near(grayNames(), 94, 0.2);
    near(blackNames, 4, 0.15);
    near([...bayNames, ...sealBrownNames], 2, 0.1);
  });

  it('rolls seal brown as about 15.2 percent of the bay share, 0.30 of the whole breed', () => {
    near(sealBrownNames, 2 * sealShare, 0.08);
  });

  it('never rolls a dominant white or cream-diluted white coat (grays only; the engine names the gray shade by genotype)', () => {
    // The engine picks the gray's name from a nine-slot genotype list that includes "White Grey";
    // the seed cannot steer it, so only the seed-controlled white coats are ruled out here.
    expect([...counts.keys()].filter(name => /cremello|perlino|dominant white|^white$/i.test(name))).toEqual([]);
    expect(flags.has('isWhite')).toBe(false);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(shadeCounts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each bay shade at its weight over the family total (non-seal bay coats)', () => {
    const family = shadeTotal(bayNames);
    expect(family).toBeGreaterThan(8000);
    for (const { names, family: familyName, tolerance } of bayShadeChecks) {
      const observed = shadeTotal(names) / family;
      const expected = beadShare(names, familyName);
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('rolls Nonfading and Fading Black at 77 and 23 percent of the black horses', () => {
    const family = shadeTotal(blackNames);
    expect(family).toBeGreaterThan(12000);
    for (const { names, family: familyName, tolerance } of blackShadeChecks) {
      const observed = shadeTotal(names) / family;
      const expected = beadShare(names, familyName);
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const shift = (weights, key) => {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = weights[key] / total;
      return [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs(changed / (total - weights[key] + changed) - base);
      });
    };
    for (const { names, tolerance, family, key } of [...bayShadeChecks, ...blackShadeChecks]) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias[family], key))]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color and gray: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
  });

  const familyCount = label =>
    ({
      Grey: familyCounts.grey,
      Black: familyCounts.black,
      'Bay (seal brown included)': familyCounts.bay,
      'Seal brown (At/At and At/a, non-Grey)': familyCounts.seal,
    })[label];

  it('rolls each coat family within 4.2 sampling deviations of its hard-coded share (1M real genotypes)', () => {
    for (const { label, percent } of familyTargets) {
      const observed = (familyCount(label) / familyRolls) * 100;
      expect([label, Math.abs(observed - percent) < familyTolerance(percent)]).toEqual([label, true]);
    }
  });

  it('sizes every family check at 4 sampling deviations or more, from the same constants the checks use', () => {
    const multiples = familyTargets.map(({ label, percent }) => [
      label,
      familyTolerance(percent) / sampleDeviation(percent, familyRolls),
    ]);
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, counts.has(name) || shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        named.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames]);
    expect(absentSealModifierNames.length).toBe(33);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
