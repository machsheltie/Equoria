/**
 * Navarrin horse coat colors (Equoria-8gmej). An extinct saddle horse of southwestern France: an
 * Equoria reconstruction, so the bead's targets are game estimates, never observations, and are
 * never shown to players. As shares of the whole generated breed:
 *   Bay 50%        Standard 24.5, Golden 4.5, Blood 6, Copper 4.5, Mahogany 8, Honey 2.5, Wild 0
 *   Chestnut 30%   Standard 8.7, Red 9.6, Light 3.3, Golden 2.1, Dark 4.5 + Liver 1.8
 *   Gray 20%
 * Representation, solved in order: gray first (G/g 0.20; gray hides the base coat), then the E locus
 * gives the bay : chestnut mix 50 : 30 of the other 80 percent (e/e = 0.375). No black can be
 * foaled (only A/A-based pairs), no roan, dun, cream, pinto or leopard among starting horses.
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two gray
 * parents can foal a G/G gray; this test covers starting horses only. Wild Bay has no shade
 * weight, so it never rolls. Dark Chestnut never rolls on its own: the engine names it Liver
 * Chestnut by genotype, so the two are tested together.
 * The seal brown ruling (Q-DESK-672) moves 4% of the bay family (At/At) to seal brown (kept 0.96);
 * the bay target of 50 counts seal brown inside bay.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG (its own stream for the phenotype rolls), so every run checks the same sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Navarrin horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 4% of the bay share (At/At) now rolls as seal brown and the
// bay coats keep the rest (bayKept).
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

describe('Navarrin horse coat colors (Equoria-8gmej)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Navarrin horse.txt'));
    const rng = seededRng(20261214);
    const phenotypeRng = seededRng(20261216);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, phenotypeRng);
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
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and the grays, with no black, roan or pattern flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect(counts.has('Nonfading Black') || counts.has('Fading Black')).toBe(false);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 50 (seal brown inside), chestnut 30, gray 20', () => {
    near([...bayNames, ...sealBrownNames], 50, 0.35);
    near(sealBrownNames, 50 * (1 - bayKept), 0.2);
    near(chestnutNames, 30, 0.35);
    near(grayNames(), 20, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 24.5 * bayKept * plainBayKept, 0.3);
    near(['Golden Bay'], 4.5 * bayKept * plainBayKept, 0.15);
    near(['Blood Bay'], 6 * bayKept * plainBayKept, 0.2);
    near(['Copper Bay'], 4.5 * bayKept * plainBayKept, 0.15);
    near(['Mahogany Bay'], 8 * bayKept * plainBayKept, 0.25);
    near(['Honey Bay'], 2.5 * bayKept * plainBayKept, 0.12);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 6.3)', () => {
    near(['Standard Chestnut'], 8.7, 0.2);
    near(['Red Chestnut'], 9.6, 0.2);
    near(['Light Chestnut'], 3.3, 0.15);
    near(['Golden Chestnut'], 2.1, 0.12);
    near(['Dark Chestnut', 'Liver Chestnut'], 6.3, 0.2);
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // family share of the whole breed (bay without its seal brown part) x 0.05 / total weight
    const total = family => Object.values(profile.shadeBias[family]).reduce((sum, weight) => sum + weight, 0);
    const shift = (familyPercent, family) => (familyPercent * 0.05) / total(family);
    expect(0.3).toBeLessThan(shift(50 * bayKept, 'Bay'));
    expect(0.2).toBeLessThan(shift(30, 'Chestnut'));
  });

  it('keeps the seed file to base color and gray: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
