/**
 * French Chaser coat colors (Equoria-o759a). The bead's targets (the French AQPS steeplechase
 * studbook; game estimates, never observations, never shown to players), as shares of the whole
 * generated breed:
 *   Bay 66%        Standard 32.34, Golden 5.94, Blood 7.92, Copper 5.94, Mahogany 10.56, Honey 3.3, Wild 0
 *   Chestnut 23%   Standard 6.67, Red 7.36, Light 2.53, Golden 1.61, Dark 3.45 + Liver 1.38
 *   Grey 11%
 * The three add to 100, so there is no unknown share and no black. Solved in order: gray first
 * (G/g 0.11; gray hides the base coat), then the E locus gives the bay : chestnut mix 66 : 23 of
 * the other 89 percent (e/e 23/89). Every agouti pair carries A or At and none carries a, so no
 * black foal can occur even by breeding. No roan, dun, cream, pinto or leopard among starting
 * horses. Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two
 * gray parents can foal a G/G gray; this test covers starting horses only. Wild Bay has no shade
 * weight, so it never rolls. Dark Chestnut never rolls on its own: the engine names it Liver
 * Chestnut by genotype, so the two are tested together.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At (A/A 0.64, A/At
 * 0.32, At/At 0.04), so 4% of the bay share rolls as seal brown and is counted INSIDE Bay 66; the
 * plain bay shades keep bayKept = 0.96 of each bay target. There is no roan, dun, cream, silver,
 * champagne or pinto allele, so no named modifier coat on the seal brown base (Seal Brown Roan,
 * Seal Dun ...) can occur.
 *
 * Expected shares are the bead's hard-coded targets (below), never computed from the seed's
 * weights. Every tolerance is at most 0.15 points on this test's own seeded stream of one million
 * rolls (the sample takes about a minute; the timeout is sized to the measured run). The last test
 * proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own weight
 * would cause, so a wrong weight cannot pass.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'French Chaser.txt');
// Own seeded stream for these checks (tolerance 0.15 needs this many rolls).
const rolls = 1000000;
const tolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// At/At is 0.04 of the A copies, so the plain bay coats keep 0.96 of the bay target.
const bayKept = 0.96;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];

// Each shade check: the names counted, the target percent of the whole breed, the family and the
// shadeBias key whose weight sets it, and the family's percent (for the weight-shift test).
const bayShare = 66 * bayKept;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 32.1244 * bayKept, family: 'Bay', key: 'standard', familyPercent: bayShare },
  { names: ['Golden Bay'], percent: 5.9004 * bayKept, family: 'Bay', key: 'light', familyPercent: bayShare },
  { names: ['Blood Bay'], percent: 7.8672 * bayKept, family: 'Bay', key: 'blood', familyPercent: bayShare },
  { names: ['Copper Bay'], percent: 5.9004 * bayKept, family: 'Bay', key: 'copper', familyPercent: bayShare },
  { names: ['Mahogany Bay'], percent: 10.4896 * bayKept, family: 'Bay', key: 'dark', familyPercent: bayShare },
  { names: ['Honey Bay'], percent: 3.278 * bayKept, family: 'Bay', key: 'honey', familyPercent: bayShare },
  { names: ['Standard Chestnut'], percent: 6.67, family: 'Chestnut', key: 'standard', familyPercent: 23 },
  { names: ['Red Chestnut'], percent: 7.36, family: 'Chestnut', key: 'medium', familyPercent: 23 },
  { names: ['Light Chestnut'], percent: 2.53, family: 'Chestnut', key: 'light', familyPercent: 23 },
  { names: ['Golden Chestnut'], percent: 1.61, family: 'Chestnut', key: 'golden', familyPercent: 23 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.83, family: 'Chestnut', key: 'dark', familyPercent: 23 },
];

describe('French Chaser coat colors (Equoria-o759a)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'French Chaser.txt'));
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
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, seal brown and chestnut coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls bay 66 (seal brown inside it), chestnut 23 and gray 11 at the targets, and no black', () => {
    near([...bayNames, ...sealBrownNames], 66);
    near(sealBrownNames, 66 * (1 - bayKept));
    near(chestnutNames, 23);
    near(grayNames(), 11);
    expect([...counts.keys()].filter(name => name.includes('Black') && !sealBrownNames.includes(name))).toEqual([]);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares of the whole breed (Dark and Liver together 4.83)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color and gray: every other locus has exactly one allowed pair (agouti: bay and seal brown)', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
