/**
 * Calabrese horse coat colors (Equoria-cxhw3). The bead's targets (the modern Calabrese riding
 * horse of Calabria, a reconstruction; game estimates, never observations, never shown to players),
 * as shares of the whole generated breed:
 *   Bay 48%       Standard 20.64, Golden 3.84, Blood 4.8, Copper 3.84, Mahogany 12.48, Honey 2.4, Wild 0
 *   Chestnut 22%  Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3 + Liver 1.32
 *   Black 17%     Nonfading 13.09, Fading 3.91
 *   Gray 13%
 * The bead has no Unknown share, so the targets are used as given. Representation, solved in order:
 * gray first (G/g 0.13, gray hides the base coat), then the E locus gives chestnut 22 of the other
 * 87 percent (e/e 22/87) and the agouti locus gives black 17 of the 65 non-chestnut (a/a 17/65).
 * No roan, dun, cream, pinto or leopard among starting horses. Breeding keeps any non-lethal
 * genotype whose alleles both belong to the breed, so two gray parents can foal a G/G gray; this
 * test covers starting horses only. Wild Bay has no shade weight, so it never rolls. Dark Chestnut
 * never rolls on its own: the engine names it Liver Chestnut by genotype, so the two are tested
 * together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Calabrese horse.txt');
const rolls = 400000;
// Standard Chestnut and the black shades are measured on their own seeded stream, as shares of
// the chestnut and black horses, so a tolerance of 0.15 whole-breed points or less is still
// many standard errors wide.
const familyRolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.88;
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];

describe('Calabrese horse coat colors (Equoria-cxhw3)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  const chestnutCounts = new Map();
  const blackCounts = new Map();
  let chestnutHorses = 0;
  let blackHorses = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Calabrese horse.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Chestnut and black shades: their own seeded stream (gray horses are left out).
    const familyRng = seededRng(20261212);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (genotype.G_Gray !== 'g/g') {
        continue;
      }
      const isChestnut = genotype.E_Extension === 'e/e';
      const isBlack = !isChestnut && genotype.A_Agouti === 'a/a';
      if (isChestnut || isBlack) {
        const name = calculateBreedPhenotype(genotype, profile, familyRng).colorName;
        const tally = isChestnut ? chestnutCounts : blackCounts;
        tally.set(name, (tally.get(name) ?? 0) + 1);
        if (isChestnut) {
          chestnutHorses++;
        } else {
          blackHorses++;
        }
      }
    }
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut and black coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 48, chestnut 22, black 17, gray 13', () => {
    near([...bayNames, ...sealBrownNames], 48, 0.3);
    near(sealBrownNames, 48 * (1 - bayKept), 0.3);
    near(chestnutNames, 22, 0.25);
    near(blackNames, 17, 0.25);
    near(grayNames(), 13, 0.25);
  });

  it('rolls each bay shade at its target share of the whole breed', () => {
    near(['Standard Bay'], 20.64 * bayKept, 0.25);
    near(['Golden Bay'], 3.84 * bayKept, 0.15);
    near(['Blood Bay'], 4.8 * bayKept, 0.15);
    near(['Copper Bay'], 3.84 * bayKept, 0.15);
    near(['Mahogany Bay'], 12.48 * bayKept, 0.2);
    near(['Honey Bay'], 2.4 * bayKept, 0.12);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their target share of the whole breed (Dark and Liver together 4.62)', () => {
    near(['Red Chestnut'], 7.04, 0.15);
    near(['Light Chestnut'], 2.42, 0.12);
    near(['Golden Chestnut'], 1.54, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 4.62, 0.12);
  });

  // Share of the family's own horses, so the tolerance reads as a fraction of the family.
  const familyShare = (tally, horses, names) => names.reduce((sum, name) => sum + (tally.get(name) ?? 0), 0) / horses;
  // targetPercent is the bead (Equoria-cxhw3) named shade target (percent of all horses); familyPercent is the
  // bead coat odds (Chestnut 22, Black 17). Expected share = targetPercent / familyPercent, hard-coded, never
  // read from the shadeBias table under test.
  // Standard Chestnut 6.38 of the whole breed is 0.29 of the chestnut horses (0.15 points = 0.0068).
  const familyChecks = [
    {
      names: ['Standard Chestnut'],
      family: 'Chestnut',
      key: 'standard',
      familyPercent: 22,
      targetPercent: 6.38,
      tolerance: 0.005,
    },
    {
      names: ['Nonfading Black'],
      family: 'Black',
      key: 'standard',
      familyPercent: 17,
      targetPercent: 13.09,
      tolerance: 0.006,
    },
    {
      names: ['Fading Black'],
      family: 'Black',
      key: 'faded',
      familyPercent: 17,
      targetPercent: 3.91,
      tolerance: 0.006,
    },
  ];

  it('rolls Standard Chestnut at 6.38 of the whole breed (0.29 of the chestnut horses)', () => {
    expect(chestnutHorses).toBeGreaterThan(50000);
    const { names, familyPercent, targetPercent, tolerance } = familyChecks[0];
    const observed = familyShare(chestnutCounts, chestnutHorses, names);
    expect([names, Math.abs(observed - targetPercent / familyPercent) < tolerance]).toEqual([names, true]);
  });

  it('rolls the black shades at their target share of the whole breed: nonfading 13.09, fading 3.91', () => {
    expect(blackHorses).toBeGreaterThan(50000);
    expect([...blackCounts.keys()].sort()).toEqual([...blackNames].sort());
    for (const { names, familyPercent, targetPercent, tolerance } of familyChecks.slice(1)) {
      const observed = familyShare(blackCounts, blackHorses, names);
      expect([names, Math.abs(observed - targetPercent / familyPercent) < tolerance]).toEqual([names, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const bayPercent = 48 * bayKept;
    const checks = [
      ['Bay', 'standard', 0.25, bayPercent],
      ['Bay', 'light', 0.15, bayPercent],
      ['Bay', 'blood', 0.15, bayPercent],
      ['Bay', 'copper', 0.15, bayPercent],
      ['Bay', 'dark', 0.2, bayPercent],
      ['Bay', 'honey', 0.12, bayPercent],
      ['Chestnut', 'medium', 0.15, 22],
      ['Chestnut', 'light', 0.12, 22],
      ['Chestnut', 'golden', 0.1, 22],
      ['Chestnut', 'dark', 0.12, 22],
    ];
    // Family-stream checks: the tolerance is a fraction of the family, so its scale is 1.
    for (const { family, key, tolerance } of familyChecks) {
      checks.push([family, key, tolerance, 1]);
    }
    for (const [family, key, tolerance, familyPercent] of checks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([family, key, tolerance < Math.min(...shifts)]).toEqual([family, key, true]);
    }
  });

  it('keeps the seed file to base color and gray: every other locus has exactly one allowed pair (agouti: bay and seal brown)', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
