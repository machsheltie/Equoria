/**
 * Dülmener coat colors (Equoria-r2uhu). The bead's targets (game estimates, never shown to
 * players), as shares of the whole generated breed, in three exclusive categories that sum to 100:
 *   Dun 93%     every horse that carries the true dun allele D (Bay Dun on a bay base, Grulla on black)
 *   Bay 5%      Standard 2.45, Golden 0.45, Blood 0.6, Copper 0.45, Mahogany 0.8, Honey 0.25, Wild 0
 *   Black 2%    Nonfading 1.54, Fading 0.46
 * The bead gives no split inside the dun share. That split is a documented game default (spread in
 * proportion): dun horses roll the same base mix as the rest, bay 5/7 and black 2/7, so about 66.4
 * Bay Dun and 26.6 Grulla of every 100 horses; each dun coat has a single standard shade.
 * D/nd2 is 0.93 and nd2/nd2 0.07; nd1/nd2 is not dun and is not used. The starting list has E/E
 * only (no chestnut, so no Red Dun), no cream, silver, champagne, gray, roan, pinto or white genes,
 * so no unknown share is spread. Wild Bay has no shade weight.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Dülmener.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 14.08% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8592;
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Grulla', 'Seal Dun'];

describe('Dülmener coat colors (Equoria-r2uhu)', () => {
  let profile;
  const counts = new Map(); // coats by colour name
  const unexpected = new Set();
  let offList = 0;
  let dunCarriers = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Dülmener.txt'));
    const rng = seededRng(20261213);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.D_Dun.includes('D')) {
        dunCarriers++;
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

  it('rolls the three coat families near the bead targets: dun 93, bay 5, black 2', () => {
    // 100,000 seeded rolls: one standard deviation of a 93% share is about 0.08 points; the sample
    // is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    nearTarget(dunNames, 93, 0.3);
    nearTarget([...bayNames, ...sealBrownNames], 5, 0.2);
    nearTarget(sealBrownNames, 5 * (1 - bayKept), 0.2);
    nearTarget(blackNames, 2, 0.15);
    expect(Math.abs((dunCarriers / rolls) * 100 - 93)).toBeLessThan(0.3);
  });

  it('splits the dun share as the base mix does (documented default): Bay Dun about 66.4, Grulla about 26.6', () => {
    nearTarget(['Bay Dun'], 66.4 * bayKept, 0.5);
    nearTarget(['Seal Dun'], 66.4 * (1 - bayKept), 0.5);
    nearTarget(['Grulla'], 26.6, 0.5);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 2.45 * bayKept, 0.15);
    nearTarget(['Golden Bay'], 0.45 * bayKept, 0.1);
    nearTarget(['Blood Bay'], 0.6 * bayKept, 0.1);
    nearTarget(['Copper Bay'], 0.45 * bayKept, 0.1);
    nearTarget(['Mahogany Bay'], 0.8 * bayKept, 0.12);
    nearTarget(['Honey Bay'], 0.25 * bayKept, 0.08);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades: nonfading 1.54, fading 0.46', () => {
    nearTarget(['Nonfading Black'], 1.54, 0.12);
    nearTarget(['Fading Black'], 0.46, 0.08);
  });

  it('rolls only the named coats, never chestnut, Red Dun, white, gray, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...dunNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: the starting list holds only the loci the breed rolls', () => {
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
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
