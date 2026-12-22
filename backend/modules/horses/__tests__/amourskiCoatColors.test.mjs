/**
 * Amourski coat colors (Equoria-i48p6). The bead's targets (the former small horse of the Russian
 * Far East, an Equoria reconstruction; game estimates, never observations, never shown to players):
 *   Bay 47%       Standard 23.03, Golden 4.23, Blood 5.64, Copper 4.23, Mahogany 7.52, Honey 2.35, Wild 0
 *   Chestnut 24%  Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Gray 29%
 * The bead has no Unknown share and no black, so the targets are used as given. Representation,
 * solved in order: gray first (G/g 0.29, gray hides the base coat), then the E locus gives the
 * bay : chestnut mix 47 : 24 of the other 71 percent (e/e 24/71). The only agouti pair is A/A, so
 * no black foal can occur even by breeding. No roan, dun, cream, pinto or leopard among starting
 * horses. Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two
 * gray parents can foal a G/G gray; this test covers starting horses only. Wild Bay has no shade
 * weight, so it never rolls. Dark Chestnut never rolls on its own: the engine names it Liver
 * Chestnut by genotype, so the two are tested together.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Amourski.txt');
// Raised from 100,000 (Equoria-j6cg4) so that every tolerance below is at least 3.8 sampling deviations.
const rolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 4% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.96;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];

describe('Amourski coat colors (Equoria-i48p6)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Amourski.txt'));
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
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay and chestnut coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 47, gray 29, chestnut 24, and no black', () => {
    near([...bayNames, ...sealBrownNames], 47, 0.3);
    near(sealBrownNames, 47 * (1 - bayKept), 0.3);
    near(chestnutNames, 24, 0.25);
    near(grayNames(), 29, 0.25);
    expect([...counts.keys()].filter(name => name.includes('Black') && !sealBrownNames.includes(name))).toEqual([]);
  });

  it('rolls each bay shade at its target share of the whole breed', () => {
    near(['Standard Bay'], 23.03 * bayKept, 0.25);
    near(['Golden Bay'], 4.23 * bayKept, 0.15);
    near(['Blood Bay'], 5.64 * bayKept, 0.15);
    near(['Copper Bay'], 4.23 * bayKept, 0.15);
    near(['Mahogany Bay'], 7.52 * bayKept, 0.2);
    near(['Honey Bay'], 2.35 * bayKept, 0.12);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their target share of the whole breed (Dark and Liver together 5.04)', () => {
    near(['Standard Chestnut'], 6.96, 0.15);
    near(['Red Chestnut'], 7.68, 0.15);
    near(['Light Chestnut'], 2.64, 0.12);
    near(['Golden Chestnut'], 1.68, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.04, 0.12);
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
