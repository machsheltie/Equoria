/**
 * Bhimthadi coat colors (Equoria-n9vo7). The bead's targets (game estimates from the ICAR-NBAGR
 * breed identification and a secondary source, never observations, never shown to players), as
 * shares of the whole generated breed:
 *   Chestnut 72%  Standard 20.88, Red 23.04, Light 7.92, Golden 5.04, Dark 10.8 + Liver 4.32
 *   Bay 15%       Standard 7.35, Golden 1.35, Blood 1.8, Copper 1.35, Mahogany 2.4, Honey 0.75, Wild 0
 *   Grey 6%       every gray coat together
 *   Roan 5%       every roan coat together
 *   Pinto 2%      tobiano (a pattern on top of any coat; tobiano horses are counted apart here)
 * Solved in order: tobiano (TO/to 0.02), gray (G/g 0.06 / 0.98), roan (Rn/rn 0.05 / 0.92), then
 * the E and A loci give chestnut 72 : bay 15 of the other 87 percent (e/e = 72/87). No black is
 * described, so the only A_Agouti pairs are A/A, A/At and At/At. No dun, cream, splash or leopard
 * among starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to the
 * breed, so two tobiano parents can foal a TO/TO, two gray parents a G/G and two roan parents an
 * Rn/Rn; this test covers starting horses only. Wild Bay has no shade weight, so it never rolls.
 * Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by genotype, so the two
 * are tested together.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): At/At is 4 percent of the A copies' genotypes,
 * so 0.6 of the bay 15 rolls as Seal Brown (the brown end of the bay range) and the Bay shades keep
 * 96 percent (bayKept). A roan on At/At is named Seal Brown Roan; it is counted inside the roan 5
 * (5 * 15/87 * 0.04 = 0.0345), and the bay roans are Bay Roan (5 * 15/87 * 0.96 = 0.8276) and Red
 * Roan (5 * 72/87 = 4.1379).
 *
 * The sample is 400,000 rolls on its own seeded stream: at 100,000 the standard chestnut share
 * landed 0.23 off its target on sampling noise alone, so the sample is large enough that every
 * shade lands inside a tolerance of 0.15 points or less, and the last test proves every shade
 * tolerance is smaller than the shift a 0.05 change in that shade's own weight would cause.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bhimthadi.txt');
const rolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.96;
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];

// Each shade, its target as a share of the whole breed (hard-coded from the bead), the tolerance,
// and the family and shadeBias key whose weight sets it.
const bayPercent = 15 * bayKept;
const shadeChecks = [
  {
    names: ['Standard Bay'],
    percent: 7.35 * bayKept * plainBayKept,
    tolerance: 0.15,
    family: 'Bay',
    key: 'standard',
    total: bayPercent,
  },
  {
    names: ['Golden Bay'],
    percent: 1.35 * bayKept * plainBayKept,
    tolerance: 0.1,
    family: 'Bay',
    key: 'light',
    total: bayPercent,
  },
  {
    names: ['Blood Bay'],
    percent: 1.8 * bayKept * plainBayKept,
    tolerance: 0.1,
    family: 'Bay',
    key: 'blood',
    total: bayPercent,
  },
  {
    names: ['Copper Bay'],
    percent: 1.35 * bayKept * plainBayKept,
    tolerance: 0.1,
    family: 'Bay',
    key: 'copper',
    total: bayPercent,
  },
  {
    names: ['Mahogany Bay'],
    percent: 2.4 * bayKept * plainBayKept,
    tolerance: 0.1,
    family: 'Bay',
    key: 'dark',
    total: bayPercent,
  },
  {
    names: ['Honey Bay'],
    percent: 0.75 * bayKept * plainBayKept,
    tolerance: 0.1,
    family: 'Bay',
    key: 'honey',
    total: bayPercent,
  },
  { names: ['Standard Chestnut'], percent: 20.88, tolerance: 0.15, family: 'Chestnut', key: 'standard', total: 72 },
  { names: ['Red Chestnut'], percent: 23.04, tolerance: 0.15, family: 'Chestnut', key: 'medium', total: 72 },
  { names: ['Light Chestnut'], percent: 7.92, tolerance: 0.15, family: 'Chestnut', key: 'light', total: 72 },
  { names: ['Golden Chestnut'], percent: 5.04, tolerance: 0.15, family: 'Chestnut', key: 'golden', total: 72 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 15.12,
    tolerance: 0.15,
    family: 'Chestnut',
    key: 'dark',
    total: 72,
  },
];

describe('Bhimthadi coat colors (Equoria-n9vo7)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bhimthadi.txt'));
    const rng = seededRng(20261214);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobiano++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 45000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const roanNames = () => [...counts.keys()].filter(name => name.endsWith('Roan'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays, the roans and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    expect(
      [...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey') && !name.endsWith('Roan')),
    ).toEqual([]);
    expect(roanNames().sort()).toEqual(['Bay Roan', 'Red Roan', 'Seal Brown Roan']);
    expect([...flags]).toEqual([]);
    expect(tobiano).toBeGreaterThan(0);
  });

  it('rolls the families at the targets: chestnut 72, bay 15, gray 6, roan 5, pinto 2', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 2) < 0.1).toBe(true);
    near(grayNames(), 6, 0.15);
    near(roanNames(), 5, 0.15);
    near(chestnutNames, 72, 0.15);
    near([...bayNames, ...sealBrownNames], 15, 0.15);
  });

  it('rolls seal brown inside bay (0.6 of the 15) and the three roans at their shares of the 5', () => {
    near(sealBrownNames, 15 * (1 - bayKept), 0.1);
    near(['Seal Brown Roan'], (5 * 15 * (1 - bayKept)) / 87, 0.03);
    near(['Bay Roan'], (5 * 15 * bayKept) / 87, 0.1);
    near(['Red Roan'], (5 * 72) / 87, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent, tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('never rolls black: no a allele, so no black coat or Smoky Black', () => {
    expect([...counts.keys()].filter(name => /Black$/.test(name) && !/Seal Brown$/.test(name))).toEqual([]);
    for (const pair of profile.allowedAlleles.A_Agouti) {
      expect(pair.split('/')).not.toContain('a');
    }
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 15.12)', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent, tolerance);
    }
  });

  it('keeps every shade tolerance at 0.15 or less and smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, total: familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance <= 0.15]).toEqual([names, true]);
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, gray, roan and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
  });
});
