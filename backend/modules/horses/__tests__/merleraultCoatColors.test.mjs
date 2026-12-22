/**
 * Merlerault coat colors (Equoria-vopqi). The bead's targets (the historic saddle and light carriage
 * type of the Orne in Normandy, an Equoria reconstruction; game estimates, never observations, never
 * shown to players):
 *   Bay 70%       Standard 34.3, Golden 6.3, Blood 8.4, Copper 6.3, Mahogany 11.2, Honey 3.5, Wild 0
 *   Chestnut 30%  Standard 8.7, Red 9.6, Light 3.3, Golden 2.1, Dark 4.5 + Liver 1.8
 * The bead has no Unknown share, no black and no overlay, so the targets are used as given.
 * Representation: only the E locus varies the base (e/e 0.30), and the only agouti pairs are A/A, A/At
 * and At/At, so no black foal can occur even by breeding. Seal brown (owner ruling 2026-12-11,
 * Q-DESK-672, Equoria-2raf5): 4% of the A copies pair as At/At, so 2.8 points of the 70 bay points roll
 * as seal brown (inside Bay 70) and each bay shade keeps 96% of the bead's share. The seed allows no
 * roan, dun, cream, silver, champagne, pinto, gray or leopard allele, so no modifier coat on the seal
 * brown base (Seal Brown Roan, Seal Dun ...) occurs; the test counts any such name as an unknown coat.
 * Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls on its own: the engine
 * names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile. The genotype
 * and the phenotype rolls each have their own seeded stream, so every run checks the same
 * reproducible sample. One million rolls keep the sampling noise (about 0.05 points on the largest
 * share) well under the 0.15-point shade tolerance; the expected shares below are constants from the
 * bead, never computed from the seed file.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Merlerault.txt');
const rolls = 1000000;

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
// Seal brown takes 4% of the bay family (At/At of A copies 0.04); the bay coats keep the rest.
const bayKept = 0.96;
const sealBrownPercent = 70 * (1 - bayKept);
const shadeTolerance = 0.15;

// Each shade check: the names counted, the share of the whole breed (bead percent, times bayKept for bay),
// the family it belongs to and the family's shade key.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 34.0713 * bayKept, family: 'Bay', key: 'standard', familyPercent: 70 * bayKept },
  { names: ['Golden Bay'], percent: 6.258 * bayKept, family: 'Bay', key: 'light', familyPercent: 70 * bayKept },
  { names: ['Blood Bay'], percent: 8.344 * bayKept, family: 'Bay', key: 'blood', familyPercent: 70 * bayKept },
  { names: ['Copper Bay'], percent: 6.258 * bayKept, family: 'Bay', key: 'copper', familyPercent: 70 * bayKept },
  { names: ['Mahogany Bay'], percent: 11.1253 * bayKept, family: 'Bay', key: 'dark', familyPercent: 70 * bayKept },
  { names: ['Honey Bay'], percent: 3.4767 * bayKept, family: 'Bay', key: 'honey', familyPercent: 70 * bayKept },
  { names: ['Standard Chestnut'], percent: 8.7, family: 'Chestnut', key: 'standard', familyPercent: 30 },
  { names: ['Red Chestnut'], percent: 9.6, family: 'Chestnut', key: 'medium', familyPercent: 30 },
  { names: ['Light Chestnut'], percent: 3.3, family: 'Chestnut', key: 'light', familyPercent: 30 },
  { names: ['Golden Chestnut'], percent: 2.1, family: 'Chestnut', key: 'golden', familyPercent: 30 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 6.3, family: 'Chestnut', key: 'dark', familyPercent: 30 },
];

describe('Merlerault coat colors (Equoria-vopqi)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Merlerault.txt'));
    const genotypeRng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, genotypeRng), profile, phenotypeRng);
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
  }, 180000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, seal brown and chestnut coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 70 (seal brown 2.8 inside it), chestnut 30, and no black', () => {
    near([...bayNames, ...sealBrownNames], 70, shadeTolerance);
    near(sealBrownNames, sealBrownPercent, 0.1);
    near(chestnutNames, 30, shadeTolerance);
    expect([...counts.keys()].filter(name => name.includes('Black') && !sealBrownNames.includes(name))).toEqual([]);
  });

  it('rolls each bay shade at its target share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent, shadeTolerance);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const name of sealBrownNames) {
      near([name], sealBrownPercent / 6, 0.08);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their target share of the whole breed (Dark and Liver together 6.3)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent, shadeTolerance);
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
      expect([names, shadeTolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color: every other locus has one allowed pair (agouti: bay and seal brown)', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
