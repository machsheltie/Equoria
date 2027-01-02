/**
 * Clydesdale coat colors (Equoria-63q08, Dot's color audit).
 *
 * Old contract: 45% of founders carried one Sabino 1 copy, W20 did not exist in the breed, and no test
 * checked the breed's colors. New contract (the owner-requested audit): published tests found the specific
 * Sabino 1 allele does not segregate in Clydesdales, so no founder carries it; W20 is a documented
 * Clydesdale white-marking input, but its only figure is an allele frequency in one sample, which sets
 * no breed-wide rate, so W20/w starts at the rare default per Q-DESK-752 (1 in 100 founders, W20/W20 only
 * by breeding). W20 adds face, leg and (two copies) body white and keeps the base coat, so the coat
 * colors below are unchanged: the audit's color evidence (Bay/Brown typical, Black, Roan and Chestnut
 * rarer) publishes no figures and no rank among the rarer colors, and the seed already makes bay the
 * most common family, so no shares moved and none were swapped.
 *
 * Expected values are hard-coded constants worked out from the breed's loci, not read from the seed:
 *   Grey 3.0 (G/g), Roan 7.76 (0.97 x 0.08 of the horses that are not grey); the rest, 89.24, splits
 *   Bay 43.37 (Golden 30%, Standard 40%, Mahogany 30%), Seal Brown 6.83 (six shades, 1/6 each),
 *   Chestnut 22.31 (Light 30%, Red 40%, Dark and Liver 30% together), Black 16.73 (Nonfading and Fading
 *   half each). Seal Brown Roan, the only roan on the seal brown base the breed rolls, is 0.594.
 * There is no cream, dun, silver, tobiano or other spotting, so no other modifier on any base exists.
 *
 * Streams: one 1,000,000-roll phenotype stream for the colors and one 400,000-roll genotype stream for
 * the white loci, each seeded and sized so its tolerance is at least about 4 standard deviations of
 * the sampling error; five other seeds were checked offline and every one passed (worst deviation
 * recorded in the bead report).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old
 * contract: W20/W20 only by breeding. New contract: 0.1 percent of new horses have two copies and 0.9 percent one; as many as
 * before carry W20, and no coat share moves. This replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Clydesdale.txt');
const rolls = 1000000;
const whiteRolls = 400000;

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Clydesdale coat colors (Equoria-63q08)', () => {
  let profile;
  let breedName;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // grey and roan
  const flags = new Set();
  const whites = { 'w/w': 0, 'W20/w': 0, 'W20/W20': 0 };
  let sabinoCarriers = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Clydesdale.txt'));
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

    const colorRng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, colorRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, colorRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of ['isAppaloosa', 'isWhite', 'isBrindle', 'hasTobiano', 'hasFrameOvero', 'hasSplash']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const name = phenotype.colorName;
      if (phenotype.isGrey) {
        bump(categories, 'grey');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
        if (name === 'Seal Brown Roan') {
          bump(categories, 'Seal Brown Roan');
        }
      } else {
        bump(counts, name);
      }
    }

    const whiteRng = seededRng(20261216);
    for (let i = 0; i < whiteRolls; i++) {
      const genotype = generateGenotype(profile, whiteRng);
      whites[genotype.W_DominantWhite]++;
      if (genotype.SB1_Sabino1 !== 'n/n') {
        sabinoCarriers++;
      }
    }
  }, 150000);

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const near = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) - target) < tolerance]).toEqual([names, true]);

  it('parses the seed as the Clydesdale', () => {
    expect(breedName).toBe('Clydesdale');
  });

  it('rolls grey 3.0 and roan 7.76 of all horses', () => {
    expect(Math.abs(category('grey') - 3.0)).toBeLessThan(0.3);
    expect(Math.abs(category('roan') - 7.76)).toBeLessThan(0.3);
  });

  it('rolls the bay family (bay plus seal brown) 50.2, chestnut 22.31 and black 16.73, unchanged by the audit', () => {
    near([...bayNames, ...sealNames], 50.2, 0.3);
    near(chestnutNames, 22.31, 0.3);
    near(blackNames, 16.73, 0.3);
    // bay and brown stay the most common family, as the studbook describes; no rank is published for the rarer ones
    expect(share([...bayNames, ...sealNames])).toBeGreaterThan(share(chestnutNames));
    expect(share([...bayNames, ...sealNames])).toBeGreaterThan(share(blackNames));
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 21.0709, 0.15);
    near(['Golden Bay'], 3.8702, 0.15);
    near(['Blood Bay'], 5.1602, 0.15);
    near(['Copper Bay'], 3.8702, 0.15);
    near(['Mahogany Bay'], 6.8803, 0.15);
    near(['Honey Bay'], 2.1501, 0.15);
    near(['Wild Bay'], 0.3681, 0.03);
  });

  it('rolls each seal brown shade at one sixth of the seal brown share, and Seal Brown Roan on its own', () => {
    for (const name of sealNames) {
      near([name], 1.1375, 0.15);
    }
    expect(Math.abs(category('Seal Brown Roan') - 0.594)).toBeLessThan(0.15);
  });

  it('rolls each chestnut and black shade at its share of the whole breed (Dark and Liver together)', () => {
    near(['Standard Chestnut'], 6.467, 0.15);
    near(['Red Chestnut'], 7.136, 0.15);
    near(['Light Chestnut'], 2.453, 0.15);
    near(['Golden Chestnut'], 1.561, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 4.683, 0.15);
    near(['Nonfading Black'], 8.37, 0.15);
    near(['Fading Black'], 8.37, 0.15);
  });

  it('starts W20 at 1.0 of 100 founders (rare default per Q-DESK-752), a tenth of them W20/W20, and no Sabino 1 carrier', () => {
    expect(Math.abs((whites['W20/w'] / whiteRolls) * 100 - 0.9)).toBeLessThan(0.07);
    expect(Math.abs((whites['w/w'] / whiteRolls) * 100 - 99.0)).toBeLessThan(0.07);
    // 4.2 sampling deviations of 0.1 percent in this stream.
    expect(Math.abs((whites['W20/W20'] / whiteRolls) * 100 - 0.1)).toBeLessThan(0.021);
    expect(sabinoCarriers).toBe(0);
  });

  it('rolls only the named plain coats, never white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([...bayNames, ...sealNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: one W20 pair family, no Sabino 1, no dun, no cream, no lethal listed', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
