/**
 * Bali Pony coat colors (Equoria-w3du0). The bead's targets (game estimates, never shown to
 * players), as shares of the whole generated breed:
 *   Dun 94%      every horse that carries the true dun allele D: a black-pointed bay dun (Bay Dun)
 *   Unknown 6%   other local outcomes the research does not name. Documented default: no coat of
 *                its own; these horses roll the same bay base without the dun gene (plain Bay).
 * The base is bay only (no black, chestnut or gray named), so there is no Grulla and no Red Dun.
 * D/nd2 is 0.94 and nd2/nd2 0.06; nd1/nd2 is not dun and is not used.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672, Equoria-2raf5): 20% of the A copies became At
 * (A/A 0.64, A/At 0.32, At/At 0.04), so 4% of horses are At/At. The modifier on that seal brown base
 * keeps its own name and is counted here, never folded into Bay Dun: Seal Dun is 94 x 0.04 = 3.76 and
 * plain Seal Brown is 6 x 0.04 = 0.24. The rest is Bay Dun 94 x 0.96 = 90.24 and plain Bay
 * 6 x 0.96 = 5.76, whose six shades use the standard split (documented default, the bead has none):
 * Standard 0.49, Golden 0.09, Blood 0.12, Copper 0.09, Mahogany 0.16, Honey 0.05 (Wild 0).
 * The bead gives no dun shade targets, so each dun coat has one standard shade.
 *
 * Expected shares below are hard-coded constants from the bead targets, never computed from the
 * seed. The genotype roll and the phenotype (shade) roll each have their own seeded stream.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bali Pony.txt');
// Raised from 100,000 (Equoria-j6cg4): the 0.15 tolerances were only 2.4 sampling deviations.
const rolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Seal Dun: dun on an At/At base, a named modifier coat counted on its own.
const dunNames = ['Bay Dun', 'Seal Dun'];

// Hard-coded from the bead (Equoria-w3du0): 94 dun, 6 unknown (plain bay); At/At is 4 percent.
const shares = {
  dun: 94,
  bayDun: 90.24,
  sealDun: 3.76,
  plainBay: 5.76,
  plainSealBrown: 0.24,
  standardBay: 2.8224,
  goldenBay: 0.5184,
  bloodBay: 0.6912,
  copperBay: 0.5184,
  mahoganyBay: 0.9216,
  honeyBay: 0.288,
};

describe('Bali Pony coat colors (Equoria-w3du0)', () => {
  let profile;
  const counts = new Map();
  const unexpected = new Set();
  let offList = 0;
  let dunCarriers = 0;
  let atAtCarriers = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bali Pony.txt'));
    const genotypeRng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.D_Dun.includes('D')) {
        dunCarriers++;
      }
      if (genotype.A_Agouti === 'At/At') {
        atAtCarriers++;
      }
      if (
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.isGrey ||
        phenotype.isRoan ||
        phenotype.isAppaloosa ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSabino ||
        phenotype.hasSplash
      ) {
        unexpected.add(phenotype.colorName);
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls dun near 94 percent, with the rest an unnamed plain bay base', () => {
    // 100,000 seeded rolls: one standard deviation of a 94% share is about 0.075 points.
    nearTarget(dunNames, shares.dun, 0.3);
    expect(Math.abs((dunCarriers / rolls) * 100 - shares.dun)).toBeLessThan(0.3);
    nearTarget([...bayNames, ...sealBrownNames], 100 - shares.dun, 0.3);
  });

  it('splits dun into Bay Dun 90.24 and Seal Dun 3.76 (the seal brown modifier keeps its own name)', () => {
    nearTarget(['Bay Dun'], shares.bayDun, 0.3);
    nearTarget(['Seal Dun'], shares.sealDun, 0.15);
    expect(Math.abs((atAtCarriers / rolls) * 100 - 4)).toBeLessThan(0.15);
  });

  it('rolls plain seal brown at 0.24 and plain bay at 5.76', () => {
    nearTarget(sealBrownNames, shares.plainSealBrown, 0.08);
    nearTarget(bayNames, shares.plainBay, 0.15);
  });

  it('rolls each plain bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], shares.standardBay, 0.15);
    nearTarget(['Golden Bay'], shares.goldenBay, 0.1);
    nearTarget(['Blood Bay'], shares.bloodBay, 0.1);
    nearTarget(['Copper Bay'], shares.copperBay, 0.1);
    nearTarget(['Mahogany Bay'], shares.mahoganyBay, 0.12);
    nearTarget(['Honey Bay'], shares.honeyBay, 0.08);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only the named coats: no black, Grulla, chestnut, Red Dun, white, gray, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...dunNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: the starting list holds only the loci the breed rolls', () => {
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A+/A', 'A+/A+', 'A+/At', 'A/A', 'A/At', 'At/At']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
