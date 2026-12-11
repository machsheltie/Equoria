/**
 * Dosanko coat colors (Equoria-0wgq1). The bead's targets (Japanese native-horse material; game
 * estimates, never shown to players), as shares of the whole generated breed:
 *   Bay 41%        Standard 20.09, Golden 3.69, Blood 4.92, Copper 3.69, Mahogany 6.56, Honey 2.05, Wild 0
 *   Chestnut 25%   Standard 7.25, Red 8, Light 2.75, Golden 1.75, Dark 3.75 + Liver 1.5
 *   Black 12%      Nonfading 9.24, Fading 2.76 (near-black counts as Black)
 *   Roan 22%       every roan coat together (Bay, Red and Blue Roan forms)
 * Representation: classic roan (Rn/rn, 22% of all horses) is rolled apart from the coat, so roan
 * horses count as roan only and the other families are read on the other 78% of the breed; the
 * research gives no bases for the roan forms, so they take the breed's base mix underneath. Rn/Rn is
 * never a starting genotype; a foal of two roans can be Rn/Rn, an ordinary roan (not lethal). The E and A loci give bay : chestnut : black
 * 41 : 25 : 12 of the non-roan horses. Dark Chestnut never rolls on its own; the engine names it
 * Liver Chestnut, so the two are tested together. Wild Bay has no shade weight. No gray, dun, cream
 * or pinto. Pace is a population tendency, so the breed is not gaited.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Dosanko.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 15.37% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8463;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Dosanko coat colors (Equoria-0wgq1)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let roanCount = 0; // roan horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Dosanko.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isGrey',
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
      if (phenotype.isRoan) {
        roanCount++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and roan: no gray, dun or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 41, chestnut 25, black 12, roan 22', () => {
    expect(Math.abs((roanCount / rolls) * 100 - 22)).toBeLessThan(0.4);
    near([...bayNames, ...sealBrownNames], 41, 0.5);
    near(sealBrownNames, 41 * (1 - bayKept), 0.5);
    near(chestnutNames, 25, 0.5);
    near(blackNames, 12, 0.4);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 20.09 * bayKept, 0.4);
    near(['Golden Bay'], 3.69 * bayKept, 0.2);
    near(['Blood Bay'], 4.92 * bayKept, 0.25);
    near(['Copper Bay'], 3.69 * bayKept, 0.2);
    near(['Mahogany Bay'], 6.56 * bayKept, 0.3);
    near(['Honey Bay'], 2.05 * bayKept, 0.2);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 9.24, fading 2.76', () => {
    near(['Nonfading Black'], 9.24, 0.35);
    near(['Fading Black'], 2.76, 0.2);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 5.25)', () => {
    near(['Standard Chestnut'], 7.25, 0.3);
    near(['Red Chestnut'], 8, 0.3);
    near(['Light Chestnut'], 2.75, 0.2);
    near(['Golden Chestnut'], 1.75, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.25, 0.25);
  });

  it('keeps the seed file to supported genes: classic roan beyond base color, never homozygous', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
