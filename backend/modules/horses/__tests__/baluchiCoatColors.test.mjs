/**
 * Baluchi coat colors (Equoria-yrq2w). Targets from the bead (Balochi horse of Pakistan; the
 * research names grey, chestnut and bay; odds are game estimates, never observations, never shown
 * to players). Every expected share below is a hard-coded constant from the bead, never computed
 * from the seed file:
 *   Bay 39%       Standard 19.11, Golden 3.51, Blood 4.68, Copper 3.51, Mahogany 6.24, Honey 1.95, Wild 0
 *   Chestnut 36%  Standard 10.44, Red 11.52, Light 3.96, Golden 2.52, Dark 5.4 + Liver 2.16
 *   Gray 25%
 * The bead has no Unknown share and no black. Representation, solved in order: gray first (G/g
 * 0.25, gray hides the base coat), then the E locus gives the bay : chestnut mix 39 : 36 of the
 * other 75 percent (e/e 36/75). The only agouti pairs are A/A, A/At and At/At, so no black foal
 * can occur even by breeding. No roan, dun, cream, pinto, sabino or leopard among starting horses
 * (the earlier profile rolled black, sabino carriers and G/G; this test fails on it). Seal brown
 * (At/At, Q-DESK-672) counts inside bay and has no name modifiers because no modifier gene exists
 * in the breed. Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls on its
 * own: the engine names it Liver Chestnut by genotype, so the two are tested together.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Baluchi.txt');
const rolls = 300000; // 300k rolls: 100k leaves chestnut 0.38 points off by sampling alone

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
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;
// Bead constants (percent of all horses).
const bayTarget = 39;
const chestnutTarget = 36;
const grayTarget = 25;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];

describe('Baluchi coat colors (Equoria-yrq2w)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Baluchi.txt'));
    const rng = seededRng(20261215);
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
  }, 30000);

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

  it('rolls the families at the targets: bay 39, gray 25, chestnut 36, and no black', () => {
    near([...bayNames, ...sealBrownNames], bayTarget, 0.3);
    near(sealBrownNames, bayTarget * (1 - bayKept), 0.3);
    near(chestnutNames, chestnutTarget, 0.3);
    near(grayNames(), grayTarget, 0.3);
    expect([...counts.keys()].filter(name => name.includes('Black') && !sealBrownNames.includes(name))).toEqual([]);
  });

  it('rolls each bay shade at its target share of the whole breed', () => {
    near(['Standard Bay'], 19.11 * bayKept * plainBayKept, 0.15);
    near(['Golden Bay'], 3.51 * bayKept * plainBayKept, 0.15);
    near(['Blood Bay'], 4.68 * bayKept * plainBayKept, 0.15);
    near(['Copper Bay'], 3.51 * bayKept * plainBayKept, 0.15);
    near(['Mahogany Bay'], 6.24 * bayKept * plainBayKept, 0.15);
    near(['Honey Bay'], 1.95 * bayKept * plainBayKept, 0.12);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their target share of the whole breed (Dark and Liver together 7.56)', () => {
    near(['Standard Chestnut'], 10.44, 0.15);
    near(['Red Chestnut'], 11.52, 0.15);
    near(['Light Chestnut'], 3.96, 0.15);
    near(['Golden Chestnut'], 2.52, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 7.56, 0.15);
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
