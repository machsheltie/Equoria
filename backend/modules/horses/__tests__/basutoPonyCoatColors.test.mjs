/**
 * Basuto Pony coat colors (Equoria-4z5jn). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Chestnut 46%  Standard 13.34, Red 14.72, Light 5.06, Golden 3.22, Dark 6.9 + Liver 2.76
 *   Bay 43%       Standard 21.07, Golden 3.87, Blood 5.16, Copper 3.87, Mahogany 6.88, Honey 2.15, Wild 0
 *   Grey 8%       every gray coat together
 *   Black 3%      Nonfading 2.31, Fading 0.69
 * Solved in order: gray (G/g 0.08), then the E and A loci on the remaining 92 percent
 * (e/e 0.5, a/a 0.0652 of the E/- horses). No Unknown share, no dun, cream, roan or pinto among
 * starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to the breed,
 * so two gray parents can foal a G/G (an ordinary gray); this test covers starting horses only.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): the bay breed carries seal brown. 20% of
 * the A copies are At, so 9.14% of the bay share (At/At and At/a of the non-black horses with
 * black pigment) rolls as seal brown, counted inside bay (bayKept holds the rest).
 *
 * Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls on its own: the
 * engine names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a
 * statement about the fit, and a test proves every shade tolerance is smaller than the shift a
 * 0.05 change in that shade's own weight would cause. At 3 percent of the breed the black shades
 * are too rare for 100k whole-breed rolls to meet that rule, so they are measured on their own
 * stream: 400k real genotypes are rolled, and the black ones (a/a, E present, not gray) go through
 * the real color engine. Phenotype rolls use a stream of their own, never the genotype stream.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Basuto Pony.txt');
// Raised from 100,000 (Equoria-j6cg4): the Light Chestnut tolerance was only 2.2 sampling deviations.
const rolls = 500000;
const blackRolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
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

// Seal brown is 9.14 percent of the bay share, so the bay coats keep the rest.
const sealShare = 0.0914;
const bayKept = 1 - sealShare;
const bayFamily = 43 * bayKept;
const chestnutFamily = 46;

// Hard-coded targets from bead Equoria-4z5jn ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Chestnut 46, Bay 43, Black 3).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Chestnut': 13.34,
  'Red Chestnut': 14.72,
  'Light Chestnut': 5.06,
  'Golden Chestnut': 3.22,
  'Dark Chestnut': 4.83,
  'Liver Chestnut': 4.83,
  'Standard Bay': 20.9097,
  'Golden Bay': 3.8406,
  'Blood Bay': 5.1207,
  'Copper Bay': 3.8406,
  'Mahogany Bay': 6.8277,
  'Honey Bay': 2.1336,
  'Nonfading Black': 2.31,
  'Fading Black': 0.69,
};
const beadFamilyTotal = { Chestnut: 46, Bay: 43, Black: 3 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Each shade check: the names counted, the shadeBias family and key whose weight sets it, and the
// family's share of the whole breed. The share is family * weight (weights sum to 1); the
// tolerance is the allowed distance from it. Black is checked on its own stream below.
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', familyPercent: bayFamily, tolerance: 0.3 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', familyPercent: bayFamily, tolerance: 0.2 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', familyPercent: bayFamily, tolerance: 0.2 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', familyPercent: bayFamily, tolerance: 0.2 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', familyPercent: bayFamily, tolerance: 0.25 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', familyPercent: bayFamily, tolerance: 0.15 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', familyPercent: chestnutFamily, tolerance: 0.25 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', familyPercent: chestnutFamily, tolerance: 0.25 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', familyPercent: chestnutFamily, tolerance: 0.15 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', familyPercent: chestnutFamily, tolerance: 0.2 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutFamily,
    tolerance: 0.2,
  },
];
// Black shades as a share of the black horses (the dedicated stream).
const blackShadeChecks = [
  { names: ['Nonfading Black'], key: 'standard', tolerance: 0.008 },
  { names: ['Fading Black'], key: 'faded', tolerance: 0.008 },
];

describe('Basuto Pony coat colors (Equoria-4z5jn)', () => {
  let profile;
  const counts = new Map();
  const blackCounts = new Map();
  const flags = new Set();
  let blackHorses = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Basuto Pony.txt'));
    const rng = seededRng(20261215);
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
    // Black shades: their own seeded stream.
    const blackRng = seededRng(20261216);
    for (let i = 0; i < blackRolls; i++) {
      const genotype = generateGenotype(profile, blackRng);
      if (genotype.A_Agouti === 'a/a' && genotype.E_Extension.includes('E') && genotype.G_Gray === 'g/g') {
        blackHorses++;
        const name = calculateBreedPhenotype(genotype, profile, blackRng).colorName;
        blackCounts.set(name, (blackCounts.get(name) ?? 0) + 1);
      }
    }
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only chestnut, bay, seal brown, black and gray coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls chestnut 46, bay 43 (seal brown inside it), gray 8 and black 3 of the whole breed', () => {
    near(chestnutNames, 46, 0.25);
    near([...bayNames, ...sealBrownNames], 43, 0.3);
    near(grayNames(), 8, 0.2);
    near(blackNames, 3, 0.2);
  });

  it('rolls seal brown as 9.14 percent of the bay share, about 3.9 of the whole breed', () => {
    near(sealBrownNames, 43 * sealShare, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls every chestnut and bay shade at its weight times its family share of the whole breed', () => {
    for (const { names, family, familyPercent, tolerance } of shadeChecks) {
      near(names, beadShare(names, family) * familyPercent, tolerance);
    }
  });

  it('rolls Nonfading and Fading Black at 77 and 23 percent of the black horses', () => {
    expect(blackHorses).toBeGreaterThan(10000);
    expect([...blackCounts.keys()].sort()).toEqual([...blackNames].sort());
    for (const { names, tolerance } of blackShadeChecks) {
      const observed = names.reduce((sum, name) => sum + (blackCounts.get(name) ?? 0), 0) / blackHorses;
      const expected = beadShare(names, 'Black');
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const shift = (weights, key, scale) => {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = weights[key] / total;
      return [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed) - base) * scale);
      });
    };
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias[family], key, familyPercent))]).toEqual([
        names,
        true,
      ]);
    }
    for (const { names, tolerance, key } of blackShadeChecks) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias.Black, key, 1))]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color and gray: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
