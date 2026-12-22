/**
 * Poney du Logone coat colors (Equoria-f479c). The bead's targets, as shares of the whole
 * generated breed:
 *   Roan 42  Bay 32  Chestnut 21  Gray 5
 *   Bay shades: Standard 15.68, Golden 2.88, Blood 3.84, Copper 2.88, Mahogany 5.12, Honey 1.6, Wild 0
 *   Chestnut shades: Standard 6.09, Red (medium) 6.72, Light 2.31, Golden 1.47, Dark 3.15 + Liver 1.26
 * These odds are game estimates, not observations, and are never shown to players. Representation:
 * gray G/g 0.05, then roan Rn/rn 0.42 / 0.95 of the non-gray horses, then the E locus gives the bay :
 * chestnut mix of the remaining 53 percent. No black in the bead, so A_Agouti has no a/a. Wild Bay has no shade
 * weight: it comes from the A+ pairs, rarely. Roan and gray hide the base coat, so the named shades are shares
 * of the whole breed among the non-gray, non-roan horses.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
 * A copies are At (A/A 0.64, A/At 0.32, At/At 0.04). A is dominant over At, so only At/At (4% of the
 * bay horses) rolls as seal brown; the bay coats keep 96%, each shade at the bead's share times 0.96.
 * Seal brown counts inside bay.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNG
 * streams, so every run checks the same reproducible sample. The shares get their own stream with
 * 1,000,000 rolls (standard error near 0.05 points at a 42 percent share), so the 0.15 point
 * tolerance is three standard errors.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Poney du Logone.txt');
const rolls = 100000;
const shareRolls = 1000000;
const tolerance = 0.15;

// Bead targets (Equoria-f479c), hard-coded on purpose: percent of the whole breed.
const familyTargets = { roan: 42, bay: 32, chestnut: 21, gray: 5 };
const bayShadeTargets = {
  'Standard Bay': 15.5755,
  'Golden Bay': 2.8608,
  'Blood Bay': 3.8144,
  'Copper Bay': 2.8608,
  'Mahogany Bay': 5.0859,
  'Honey Bay': 1.5893,
};
const chestnutShadeTargets = {
  'Standard Chestnut': 6.0897,
  'Red Chestnut': 6.7196,
  'Light Chestnut': 2.3099,
  'Golden Chestnut': 1.4699,
  'Dark Chestnut + Liver Chestnut': 4.4097,
};
const chestnutShadeNames = {
  'Standard Chestnut': ['Standard Chestnut'],
  'Red Chestnut': ['Red Chestnut'],
  'Light Chestnut': ['Light Chestnut'],
  'Golden Chestnut': ['Golden Chestnut'],
  'Dark Chestnut + Liver Chestnut': ['Dark Chestnut', 'Liver Chestnut'],
};
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// A/A 0.64 and A/At 0.32 look bay (96%); only At/At 0.04 is seal brown.
const bayKept = 0.96;

const isGray = name => /Gr[ae]y/.test(name);
const isRoan = name => /Roan/.test(name);
const isSealBrown = name => sealBrownNames.includes(name);
const isChestnut = name => /Chestnut/.test(name);
const isBay = name => /Bay$/.test(name) || isSealBrown(name);

describe('Poney du Logone coat colors (Equoria-f479c)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  const shareCounts = new Map();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Poney du Logone.txt'));
    const rng = seededRng(20261214);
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

    const shareRng = seededRng(20261215);
    for (let i = 0; i < shareRolls; i++) {
      const { colorName } = calculateBreedPhenotype(generateGenotype(profile, shareRng), profile, shareRng);
      shareCounts.set(colorName, (shareCounts.get(colorName) ?? 0) + 1);
    }
  }, 180000);

  const shareOf = (names, predicate) =>
    ([...shareCounts]
      .filter(([name]) => (names ? names.includes(name) : predicate(name)))
      .reduce((sum, [, count]) => sum + count, 0) /
      shareRolls) *
    100;
  const near = (label, actual, percent) =>
    expect([label, Math.abs(actual - percent) < tolerance]).toEqual([label, true]);

  it('rolls only roan, bay, seal brown, chestnut and gray coats, and no pattern or overlay flags', () => {
    expect([...counts.keys()].filter(n => !isRoan(n) && !isGray(n) && !isBay(n) && !isChestnut(n))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls roan 42, bay 32 (seal brown inside), chestnut 21 and gray 5 percent of the breed', () => {
    near('roan', shareOf(null, isRoan), familyTargets.roan);
    near('gray', shareOf(null, isGray), familyTargets.gray);
    // Roan and gray names hide the base coat, so the bay and chestnut families are the plain names.
    near(
      'bay',
      shareOf(null, name => !isRoan(name) && !isGray(name) && isBay(name)),
      familyTargets.bay,
    );
    near(
      'chestnut',
      shareOf(null, name => !isRoan(name) && !isGray(name) && isChestnut(name)),
      familyTargets.chestnut,
    );
  });

  it('rolls seal brown at 4 percent of the bay coats (1.28 percent of the breed)', () => {
    near('seal brown', shareOf(sealBrownNames), familyTargets.bay * 0.04);
  });

  it('names the roans by their base: Red Roan, Bay Roan and Seal Brown Roan each at their own share', () => {
    // Roan 42 of the whole breed, split like the base coats: e/e 21/53 is Red Roan (16.6415), the other
    // 32/53 is Bay Roan except the At/At 4 percent, which is Seal Brown Roan (42 * 32/53 * 0.04 = 1.0143).
    // Hard-coded, so a Seal Brown Roan folded into Bay Roan (the total unchanged) fails here.
    const roanNames = [...shareCounts.keys()].filter(isRoan).sort();
    expect(roanNames).toEqual(['Bay Roan', 'Red Roan', 'Seal Brown Roan']);
    near('Red Roan', shareOf(['Red Roan']), 16.6415);
    near('Bay Roan', shareOf(['Bay Roan']), 24.3442);
    near('Seal Brown Roan', shareOf(['Seal Brown Roan']), 1.0143);
  });

  it('rolls each bay shade at its share of the whole breed (bead targets times the 0.96 kept)', () => {
    for (const [name, target] of Object.entries(bayShadeTargets)) {
      near(name, shareOf([name]), target * bayKept);
    }
  });

  it('rolls each chestnut shade at its bead share of the whole breed', () => {
    for (const [label, target] of Object.entries(chestnutShadeTargets)) {
      near(label, shareOf(chestnutShadeNames[label]), target);
    }
  });

  it('uses a tolerance smaller than the shift a 0.05 seed weight change causes in that shade', () => {
    // Raising one weight by 0.05 (weights sum to 1) moves that shade from w to (w + 0.05) / 1.05
    // of its family; a family is 32 * 0.96 (bay) or 21 (chestnut) percent of the breed.
    const cases = [
      ...Object.entries(bayShadeTargets).map(([name, target]) => [
        name,
        target / familyTargets.bay,
        familyTargets.bay * bayKept,
      ]),
      ...Object.entries(chestnutShadeTargets).map(([name, target]) => [
        name,
        target / familyTargets.chestnut,
        familyTargets.chestnut,
      ]),
    ];
    for (const [name, weight, familyPercent] of cases) {
      const shiftPoints = ((weight + 0.05) / 1.05 - weight) * familyPercent;
      expect([name, tolerance < shiftPoints]).toEqual([name, true]);
    }
  });

  it('seeds the shade weights as bead share / family total, with the six seal brown shades even', () => {
    const bay = profile.shadeBias.Bay;
    expect(bay).toEqual({ standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(Object.values(profile.shadeBias['Seal Brown'])).toEqual(Array(6).fill(0.167));
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight or any black coat', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
    expect(profile.allowedAlleles.A_Agouti.some(pair => pair.split('/').includes('a'))).toBe(false);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
  });

  it('allows only roan Rn/rn and gray G/g beyond the base loci, and every other locus is a single pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
  });
});
