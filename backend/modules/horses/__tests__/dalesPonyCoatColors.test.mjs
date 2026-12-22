/**
 * Dales Pony coat colors (Equoria-1okro). The bead's targets (Dales Pony Society and National Pony
 * Society material; game estimates, never shown to players), as shares of the whole generated breed:
 *   Black 72%   Nonfading 55.44, Fading 16.56 (near-black counts as Black)
 *   Bay 19%     Standard 9.31, Golden 1.71, Blood 2.28, Copper 1.71, Mahogany 3.04, Honey 0.95, Wild 0
 *   Gray 5%     every gray coat together
 *   Roan 4%     every roan coat together (Bay and Blue Roan forms)
 * Representation: loci are solved in order. Gray (G/g 4 + G/G 1 of all horses) hides everything under
 * it and is counted apart. Classic roan (Rn/rn) is 4 / 95 of the non-gray horses, so 4% of all
 * horses; roan horses are counted apart (roan only) and take the breed's base mix underneath. Rn/Rn
 * is never a starting genotype; a foal of two roans can be Rn/Rn, an ordinary roan (not lethal). Base colour is E/E only (no chestnut) with
 * a/a = 72 / 91 of the horses that are neither gray nor roan, so black : bay is 72 : 19. The society's
 * brown range counts as Bay. Wild Bay has no shade weight. No dun, cream, silver or pinto.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Dales Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 11.69% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8831;
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Dales Pony coat colors (Equoria-1okro)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0; // gray horses, counted apart from their base coat
  let roanCount = 0; // roan horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Dales Pony.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        grayCount++;
        continue;
      }
      if (phenotype.isRoan) {
        roanCount++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 72% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, gray and roan: no dun, cream, chestnut or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: black 72, bay 19, gray 5, roan 4', () => {
    expect(Math.abs((grayCount / rolls) * 100 - 5)).toBeLessThan(0.3);
    expect(Math.abs((roanCount / rolls) * 100 - 4)).toBeLessThan(0.3);
    near(blackNames, 72, 0.5);
    near([...bayNames, ...sealBrownNames], 19, 0.4);
    near(sealBrownNames, 19 * (1 - bayKept), 0.4);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 9.31 * bayKept, 0.3);
    near(['Golden Bay'], 1.71 * bayKept, 0.15);
    near(['Blood Bay'], 2.28 * bayKept, 0.2);
    near(['Copper Bay'], 1.71 * bayKept, 0.15);
    near(['Mahogany Bay'], 3.04 * bayKept, 0.2);
    near(['Honey Bay'], 0.95 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 55.44, fading 16.56', () => {
    near(['Nonfading Black'], 55.44, 0.5);
    near(['Fading Black'], 16.56, 0.4);
  });

  it('keeps the seed file to supported genes: gray and classic roan beyond base color, roan never homozygous', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'G_Gray', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
