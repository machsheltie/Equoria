/**
 * Friesian Sporthorse coat colors (Equoria-l58we). The bead's targets (an association-scoped game
 * estimate, never an observation, never shown to players), as shares of the whole generated breed:
 *   Black 63%     Nonfading 48.51, Fading 14.49
 *   Bay 22%       Standard 10.78, Golden 1.98, Blood 2.64, Copper 1.98, Mahogany 3.52, Honey 1.1, Wild 0
 *   Tobiano 10%   (a pattern on top of any coat; tobiano horses are counted apart here)
 *   Chestnut 3%   Standard 0.87, Red 0.96, Light 0.33, Golden 0.21, Dark 0.45 + Liver 0.18
 *   Grey 2%       every gray coat together
 * Solved in order: tobiano (TO/to 0.10), gray (G/g 0.0222 of the rest), then the E and A loci on
 * the remaining 88 percent. No cream, dun, roan, splash or leopard, so there is no coat outside
 * the bead's list; the starting list never holds a Cr, D, Rn, SW or LP carrier.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672, Equoria-2raf5): the breed's A copies split
 * 20 percent to At (A/A 0.13 -> 0.0832 + 0.0416 + 0.0052; A/a 0.1288 -> 0.1030 + 0.0258). At/At
 * and At/a horses (0.031 of the 0.2588 bay-based genotypes) roll as seal brown, so seal brown is
 * counted inside the bead's bay 22 and the bay coats keep the rest (bayKept). The only modifiers
 * on the seal brown base are gray (a grayed seal brown horse is a Grey) and tobiano (counted
 * apart), so no Seal Brown Roan or Seal Dun exists in this breed. Wild Bay has no shade weight, so
 * it never rolls. Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by
 * genotype, so the two are tested together.
 *
 * Expected shares are hard-coded from the bead's targets, never computed from the seed. The last
 * test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own
 * weight would cause, so a wrong weight cannot pass.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and its own
 * seeded RNG stream, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Friesian Sporthorse.txt');
// One million rolls (about 40 s alone): the black split (48.51 : 14.49) moves 0.11 points on 200,000.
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
// Bay-based genotypes without an At/At or At/a pair: (A/A + A/At + A/a) of all A-bearing ones.
const bayKept = (0.0832 + 0.0416 + 0.103) / 0.2588;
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
const blackNames = ['Nonfading Black', 'Fading Black'];

// Each shade check: the names counted, the bead's target percent of the whole breed, the tolerance,
// the family and the shadeBias key whose weight sets it, and the family's percent of the breed.
const bayFamily = 22 * bayKept;
const shadeChecks = [
  {
    names: ['Standard Bay'],
    percent: 10.78 * bayKept * plainBayKept,
    tolerance: 0.15,
    family: 'Bay',
    key: 'standard',
    total: bayFamily,
  },
  {
    names: ['Golden Bay'],
    percent: 1.98 * bayKept * plainBayKept,
    tolerance: 0.15,
    family: 'Bay',
    key: 'light',
    total: bayFamily,
  },
  {
    names: ['Blood Bay'],
    percent: 2.64 * bayKept * plainBayKept,
    tolerance: 0.15,
    family: 'Bay',
    key: 'blood',
    total: bayFamily,
  },
  {
    names: ['Copper Bay'],
    percent: 1.98 * bayKept * plainBayKept,
    tolerance: 0.15,
    family: 'Bay',
    key: 'copper',
    total: bayFamily,
  },
  {
    names: ['Mahogany Bay'],
    percent: 3.52 * bayKept * plainBayKept,
    tolerance: 0.15,
    family: 'Bay',
    key: 'dark',
    total: bayFamily,
  },
  {
    names: ['Honey Bay'],
    percent: 1.1 * bayKept * plainBayKept,
    tolerance: 0.1,
    family: 'Bay',
    key: 'honey',
    total: bayFamily,
  },
  { names: ['Standard Chestnut'], percent: 0.87, tolerance: 0.08, family: 'Chestnut', key: 'standard', total: 3 },
  { names: ['Red Chestnut'], percent: 0.96, tolerance: 0.08, family: 'Chestnut', key: 'medium', total: 3 },
  { names: ['Light Chestnut'], percent: 0.33, tolerance: 0.08, family: 'Chestnut', key: 'light', total: 3 },
  { names: ['Golden Chestnut'], percent: 0.21, tolerance: 0.08, family: 'Chestnut', key: 'golden', total: 3 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 0.63,
    tolerance: 0.08,
    family: 'Chestnut',
    key: 'dark',
    total: 3,
  },
  { names: ['Nonfading Black'], percent: 48.51, tolerance: 0.15, family: 'Black', key: 'standard', total: 63 },
  { names: ['Fading Black'], percent: 14.49, tolerance: 0.15, family: 'Black', key: 'faded', total: 63 },
];

describe('Friesian Sporthorse coat colors (Equoria-l58we)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Friesian Sporthorse.txt'));
    const rng = seededRng(2026121472);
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
  }, 150000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano at 10 and gray at 2 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 10) < 0.15).toBe(true);
    near(grayNames(), 2, 0.15);
  });

  it('rolls black 63, bay 22 (seal brown inside it) and chestnut 3 at the targets', () => {
    near(blackNames, 63, 0.3);
    near([...bayNames, ...sealBrownNames], 22, 0.25);
    near(sealBrownNames, 22 * (1 - bayKept), 0.15);
    near(chestnutNames, 3, 0.1);
  });

  it('rolls every one of the six seal brown shades', () => {
    for (const name of sealBrownNames) {
      expect([name, (counts.get(name) ?? 0) > 0]).toEqual([name, true]);
    }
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

  it('rolls the chestnut shades at their shares of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent, tolerance);
    }
  });

  it('rolls nonfading black 48.51 and fading black 14.49', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent, tolerance);
    }
  });

  it('keeps every shade tolerance at or under 0.15 and smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, total } of shadeChecks) {
      expect([names, tolerance <= 0.15]).toEqual([names, true]);
      const weights = profile.shadeBias[family];
      const weightTotal = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / weightTotal) * total;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = weightTotal - weights[key] + changed;
        return Math.abs((changed / changedTotal) * total - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, gray and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
