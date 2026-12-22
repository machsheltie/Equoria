/**
 * Tibetan Pony coat colors (Equoria-hsh5n). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md, Tibetan Pony),
 * as shares of the whole generated breed:
 *   Bay 74%        Standard 39.22, Golden 5.92, Blood 7.4, Copper 5.18, Mahogany 13.32, Honey 2.96
 *   Chestnut 4%    Standard 1.2, Red 1.2, Light 0.4, Golden 0.28, Dark + Liver 0.92
 *   Black 3%       Nonfading 2.25, Fading 0.75 (the 3% is provisional in the research)
 *   Gray 19%
 * Representation: gray is the overlay (G/g 0.17, G/G 0.02), so the base mix is the target
 * shares rescaled to the 81% non-gray horses. No dun, roan or tobiano alleles are allowed;
 * the research reports none. Seal brown comes from the owner's 2026-12-11 ruling (Q-DESK-672):
 * every bay breed carries it, so part of the researched bay share now rolls as seal brown.
 * Documented difference from the research table: Dark Chestnut and Liver Chestnut share one
 * shade ("dark"), so only their sum (0.92%) is a target.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Tibetan Pony.txt');
const rolls = 100000;

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 11.49% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8851;
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;

describe('Tibetan Pony coat colors (Equoria-hsh5n)', () => {
  let profile;
  const counts = new Map(); // by color name
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Tibetan Pony.txt'));
    const rng = seededRng(20261212);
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
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points, so 0.4
  // points is about three deviations of the large shares; the small ones get 0.2. The sample
  // is fixed by the seed anyway.
  const near = (names, percent, tolerance = 0.2) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut and black names and the grays', () => {
    const known = new Set([
      ...sealBrownNames,
      'Standard Bay',
      'Golden Bay',
      'Blood Bay',
      'Copper Bay',
      'Mahogany Bay',
      'Honey Bay',
      'Wild Bay',
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Nonfading Black',
      'Fading Black',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the coat families at the research shares: bay 74, chestnut 4, black 3, gray 19', () => {
    near(
      [
        'Standard Bay',
        'Golden Bay',
        'Blood Bay',
        'Copper Bay',
        'Mahogany Bay',
        'Honey Bay',
        'Wild Bay',
        ...sealBrownNames,
      ],
      74,
      0.4,
    );
    near(sealBrownNames, 74 * (1 - bayKept), 0.4);
    near(
      ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
      4,
      0.2,
    );
    near(['Nonfading Black', 'Fading Black'], 3, 0.2);
    near(grayNames(), 19, 0.3);
  });

  it('rolls the bay shades at the research shares', () => {
    near(['Standard Bay'], 39.22 * bayKept * plainBayKept, 0.4);
    near(['Golden Bay'], 5.92 * bayKept * plainBayKept);
    near(['Blood Bay'], 7.4 * bayKept * plainBayKept);
    near(['Copper Bay'], 5.18 * bayKept * plainBayKept);
    near(['Mahogany Bay'], 13.32 * bayKept * plainBayKept, 0.3);
    near(['Honey Bay'], 2.96 * bayKept * plainBayKept);
  });

  it('rolls the chestnut shades at the research shares (Dark and Liver Chestnut together 0.92)', () => {
    near(['Standard Chestnut'], 1.2, 0.1);
    near(['Red Chestnut'], 1.2, 0.1);
    near(['Light Chestnut'], 0.4, 0.1);
    near(['Golden Chestnut'], 0.28, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 0.92, 0.1);
  });

  it('rolls the black shades at the research shares', () => {
    near(['Nonfading Black'], 2.25, 0.15);
    near(['Fading Black'], 0.75, 0.1);
  });

  it('keeps the seed file to supported genes: base color and gray only', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
