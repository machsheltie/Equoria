/**
 * Barraquand horse coat colors (Equoria-58abg). The bead's targets, as shares of the whole
 * generated breed:
 *   Bay 100%  Standard 25, Golden 3, Blood 6, Copper 7, Mahogany 55, Honey 4, Wild 0
 * The studbook's initial-entry text defines bay with closely restricted head white and no white leg
 * marks. These odds are game estimates, not observations, and are never shown to players.
 * Representation: base color only (E/E, A_Agouti with no a/a), no chestnut, black, cream, dun, gray,
 * roan or pinto. Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
 * A copies are At (A/A 0.64, A/At 0.32, At/At 0.04). A is dominant over At, so only At/At (4% of the breed)
 * rolls as seal brown; the bay coats keep 96%, each shade at the bead's share times 0.96.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Barraquand horse.txt');
const rolls = 100000;
// The shade shares get their own seeded stream with more rolls: at a 52.8 percent share, 1,000,000 rolls
// give a standard error near 0.05 points, so the 0.15 point tolerance is three standard errors.
const shadeRolls = 1000000;
const shadeTolerance = 0.15;
// Bead targets for each bay shade, as fractions of the bay coats (Equoria-58abg), hard-coded on purpose.
const beadShadeTargets = {
  'Standard Bay': 24.8333,
  'Golden Bay': 2.98,
  'Blood Bay': 5.96,
  'Copper Bay': 6.9533,
  'Mahogany Bay': 54.6333,
  'Honey Bay': 3.9733,
};

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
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

describe('Barraquand horse coat colors (Equoria-58abg)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  const shadeCounts = new Map();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Barraquand horse.txt'));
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

    const shadeRng = seededRng(20261215);
    for (let i = 0; i < shadeRolls; i++) {
      const { colorName } = calculateBreedPhenotype(generateGenotype(profile, shadeRng), profile, shadeRng);
      shadeCounts.set(colorName, (shadeCounts.get(colorName) ?? 0) + 1);
    }
  }, 180000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  const shadeShare = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const nearShade = (names, percent) =>
    expect([names, Math.abs(shadeShare(names) * 100 - percent) < shadeTolerance]).toEqual([names, true]);

  it('rolls only bay and seal brown coats, and no pattern or overlay flags', () => {
    expect([...counts.keys()].filter(name => ![...bayNames, ...sealBrownNames].includes(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls bay at 100 percent of the breed, 4 percent of it as seal brown', () => {
    near([...bayNames, ...sealBrownNames], 100, 0.001);
    nearShade(sealBrownNames, 4);
  });

  it('rolls each bay shade at its share of the whole breed (bead targets times the 0.96 kept)', () => {
    for (const [name, target] of Object.entries(beadShadeTargets)) {
      nearShade([name], target * bayKept);
    }
  });

  it('uses a tolerance smaller than the shift a 0.05 seed weight change causes in that shade', () => {
    // Raising one weight by 0.05 (weights sum to 1) moves that shade from w to (w + 0.05) / 1.05.
    for (const [name, target] of Object.entries(beadShadeTargets)) {
      const weight = target / 100;
      const shiftPoints = ((weight + 0.05) / 1.05 - weight) * 100 * bayKept;
      expect([name, shadeTolerance < shiftPoints]).toEqual([name, true]);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps the seed file to base color: no black, no chestnut, every other locus a single pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'A_Agouti') {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti.some(pair => pair.includes('a') && !pair.includes('At'))).toBe(false);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Seal Brown']);
  });

  it('keeps facial white closely restricted and leg marks nearly absent', () => {
    expect(profile.markingBias.face.none).toBeGreaterThanOrEqual(0.7);
    expect(profile.markingBias.legsGeneralProbability).toBeLessThanOrEqual(0.05);
  });
});
