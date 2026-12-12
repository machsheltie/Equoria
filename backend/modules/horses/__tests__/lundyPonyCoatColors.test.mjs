/**
 * Lundy Pony coat colors (Equoria-fetlv). The bead's targets (game estimates; never shown to players),
 * as shares of the whole generated breed:
 *   Dun 54%      every dun coat together (Bay Dun, Red Dun, Seal Dun)
 *   Bay 28%      Standard 13.72, Golden 2.52, Blood 3.36, Copper 2.52, Mahogany 4.48, Honey 1.4, Wild 0
 *   Roan 12%     every roan coat together
 *   Chestnut 6%  Standard 1.74, Red 1.92, Light 0.66, Golden 0.42, Dark + Liver 1.26
 *
 * Categories are exclusive and counted in this order: roan (any name with Roan, including the dun roans
 * Bay Dun Roan, Red Dun Roan and Seal Brown Roan), dun (any name with Dun), then the plain horses (bay
 * and seal brown, chestnut). Loci roll independently: roan Rn/rn 0.12, dun D/nd2 54/88 of the rest, and
 * the E/A loci give the base mix on every coat.
 *
 * Dun is carried by the D locus although the research says "without assigning a Dun allele": that is
 * the only dun the engine can show (documented default in the seed header, owner question Q-DESK-708).
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): At is 20 percent of the A copies (A/A 0.64, A/At 0.32, At/At
 * 0.04) and only At/At shows as seal brown, 4 percent of the bay-based horses. Its named coats are
 * counted, not described away: plain Seal Brown (1.12 of the 28 bay), Seal Dun (54 x 0.8235 x 0.04) and
 * Seal Brown Roan (12 x 0.8235 x 0.04). The named bay coats keep 0.96 (bayKept) of each bay target.
 *
 * Every expected share below is a constant taken from the bead's targets (Equoria-fetlv), never read
 * from the shadeBias or alleleWeights under test. Phenotypes are rolled on a seed of their own (one
 * genotype stream, one separate shade-naming stream) for 1,000,000 horses. The last tests prove every
 * shade tolerance is smaller than the shift a 0.05 change in that shade's own weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lundy Pony.txt');
const rolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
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
const dunNames = ['Bay Dun', 'Red Dun', 'Seal Dun'];
const roanNames = ['Bay Roan', 'Red Roan', 'Bay Dun Roan', 'Red Dun Roan', 'Seal Brown Roan'];
const bayKept = 0.96;

// Hard-coded targets from bead Equoria-fetlv (named shade targets are percentages of all horses).
const beadBayShade = {
  'Standard Bay': 13.72,
  'Golden Bay': 2.52,
  'Blood Bay': 3.36,
  'Copper Bay': 2.52,
  'Mahogany Bay': 4.48,
  'Honey Bay': 1.4,
};
const beadChestnutShade = {
  'Standard Chestnut': 1.74,
  'Red Chestnut': 1.92,
  'Light Chestnut': 0.66,
  'Golden Chestnut': 0.42,
  'Dark Chestnut': 0.9,
  'Liver Chestnut': 0.36,
};

// Each shade check: the names counted, the target in points of the whole breed, the shadeBias family
// and key whose weight sets it, the family scale, and the tolerance (none above 0.15).
const bayScale = 28 * bayKept;
const shadeChecks = [
  {
    names: ['Standard Bay'],
    target: beadBayShade['Standard Bay'] * bayKept,
    family: 'Bay',
    key: 'standard',
    scale: bayScale,
    tolerance: 0.15,
  },
  {
    names: ['Golden Bay'],
    target: beadBayShade['Golden Bay'] * bayKept,
    family: 'Bay',
    key: 'light',
    scale: bayScale,
    tolerance: 0.1,
  },
  {
    names: ['Blood Bay'],
    target: beadBayShade['Blood Bay'] * bayKept,
    family: 'Bay',
    key: 'blood',
    scale: bayScale,
    tolerance: 0.12,
  },
  {
    names: ['Copper Bay'],
    target: beadBayShade['Copper Bay'] * bayKept,
    family: 'Bay',
    key: 'copper',
    scale: bayScale,
    tolerance: 0.1,
  },
  {
    names: ['Mahogany Bay'],
    target: beadBayShade['Mahogany Bay'] * bayKept,
    family: 'Bay',
    key: 'dark',
    scale: bayScale,
    tolerance: 0.15,
  },
  {
    names: ['Honey Bay'],
    target: beadBayShade['Honey Bay'] * bayKept,
    family: 'Bay',
    key: 'honey',
    scale: bayScale,
    tolerance: 0.08,
  },
  {
    names: ['Standard Chestnut'],
    target: beadChestnutShade['Standard Chestnut'],
    family: 'Chestnut',
    key: 'standard',
    scale: 6,
    tolerance: 0.1,
  },
  {
    names: ['Red Chestnut'],
    target: beadChestnutShade['Red Chestnut'],
    family: 'Chestnut',
    key: 'medium',
    scale: 6,
    tolerance: 0.1,
  },
  {
    names: ['Light Chestnut'],
    target: beadChestnutShade['Light Chestnut'],
    family: 'Chestnut',
    key: 'light',
    scale: 6,
    tolerance: 0.08,
  },
  {
    names: ['Golden Chestnut'],
    target: beadChestnutShade['Golden Chestnut'],
    family: 'Chestnut',
    key: 'golden',
    scale: 6,
    tolerance: 0.08,
  },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    target: beadChestnutShade['Dark Chestnut'] + beadChestnutShade['Liver Chestnut'],
    family: 'Chestnut',
    key: 'dark',
    scale: 6,
    tolerance: 0.1,
  },
];

describe('Lundy Pony coat colors (Equoria-fetlv)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lundy Pony.txt'));
    const genotypeRng = seededRng(20261214580);
    const shadeRng = seededRng(20261214581);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, genotypeRng), profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasTobiano', 'hasSabino', 'isGrey']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 180000);

  const share = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) - percent) < tolerance]).toEqual([names, true]);

  it('rolls only dun, bay, seal brown, roan and chestnut coats, with no other flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...dunNames, ...roanNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls dun 54, roan 12, bay 28 (seal brown inside it) and chestnut 6 of the whole breed', () => {
    near(dunNames, 54, 0.3);
    near(roanNames, 12, 0.3);
    near([...bayNames, ...sealBrownNames], 28, 0.3);
    near(chestnutNames, 6, 0.3);
  });

  it('counts the seal brown coats: plain Seal Brown, Seal Dun and Seal Brown Roan', () => {
    // 4 percent (At/At) of the bay-based horses in each family: 28 plain bay, 54 x 28/34 dun, 12 x 28/34 roan.
    near(sealBrownNames, 28 * 0.04, 0.15);
    near(['Seal Dun'], 54 * (28 / 34) * 0.04, 0.15);
    near(['Seal Brown Roan'], 12 * (28 / 34) * 0.04, 0.1);
  });

  it('rolls dun on both bases and roan on both: Bay Dun, Red Dun, Bay Roan and Red Roan all appear', () => {
    for (const name of ['Bay Dun', 'Red Dun', 'Seal Dun', 'Bay Roan', 'Red Roan', 'Bay Dun Roan', 'Red Dun Roan']) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls each bay and chestnut shade at its share of the whole breed', () => {
    for (const check of shadeChecks) {
      expect([check.names, Math.abs(share(check.names) - check.target) < check.tolerance]).toEqual([check.names, true]);
    }
  });

  it('never rolls Wild Bay, a black coat or a Grulla (no low black-point evidence, no black base)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
    expect([...counts.keys()].filter(name => /Black$|Grulla|Blue Roan/.test(name) && !name.includes('Seal'))).toEqual(
      [],
    );
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, key, family, scale } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to the intended loci and families', () => {
    const open = ['E_Extension', 'A_Agouti', 'D_Dun', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'e/e']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A/A', 'A/At', 'At/At']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Bay Dun', 'Chestnut', 'Red Dun', 'Seal Brown']);
  });
});
