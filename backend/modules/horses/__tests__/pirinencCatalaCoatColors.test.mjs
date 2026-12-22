/**
 * Pirinenc Català coat colors (Equoria-2f3rr). The bead's targets, as shares of the whole
 * generated breed (the pure studbook; game estimates, never observations, never shown to players):
 *   Chestnut 55%  Standard 15.95, Red 17.6, Light 6.05, Golden 3.85, Dark 8.25 + Liver 3.3
 *   Bay 30%       Standard 14.7, Golden 2.7, Blood 3.6, Copper 2.7, Mahogany 4.8, Honey 1.5, Wild 0
 *   Black 10%     Nonfading 7.7, Fading 2.3
 *   Gray 3%       Roan 2%
 * Representation, solved in order: gray first (G/g 0.03, gray hides roan and the base coat), then
 * roan (Rn/rn 0.02 / 0.97 of the non-gray horses), then the E and A loci give the chestnut : bay :
 * black mix 55 : 30 : 10 of the other 95 percent. Roan is its own family (Bay, Red or Blue Roan),
 * so the shade shares are of the whole breed among the non-gray, non-roan horses. No dun, cream,
 * pinto or leopard among starting horses (the pure standard excludes pied coats). Breeding keeps any
 * non-lethal genotype whose alleles both belong to the breed, so two roan parents can foal an Rn/Rn
 * roan and two gray parents a G/G gray; this test covers starting horses only. Wild Bay has no shade
 * weight, so it never rolls. Dark Chestnut never rolls on its own: the engine names it Liver
 * Chestnut by genotype, so the two are tested together.
 * The seal brown ruling (Q-DESK-672) moves 10.4% of the bay family to seal brown (kept 0.896).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Pirinenc Català.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 10.4% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.896;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Pirinenc Català coat colors (Equoria-2f3rr)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Pirinenc Català.txt'));
    const rng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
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
  const roanNames = () => [...counts.keys()].filter(name => name.endsWith('Roan'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays and the roans, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(
      [...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey') && !name.endsWith('Roan')),
    ).toEqual([]);
    expect(roanNames().sort()).toEqual(['Bay Roan', 'Blue Roan', 'Red Roan', 'Seal Brown Roan']);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: chestnut 55, bay 30, gray 3, black 10, roan 2', () => {
    near([...bayNames, ...sealBrownNames], 30, 0.3);
    near(sealBrownNames, 30 * (1 - bayKept), 0.25);
    near(chestnutNames, 55, 0.35);
    near(grayNames(), 3, 0.15);
    near(blackNames, 10, 0.2);
    near(roanNames(), 2, 0.12);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 14.7 * bayKept, 0.25);
    near(['Golden Bay'], 2.7 * bayKept, 0.15);
    near(['Blood Bay'], 3.6 * bayKept, 0.15);
    near(['Copper Bay'], 2.7 * bayKept, 0.15);
    near(['Mahogany Bay'], 4.8 * bayKept, 0.2);
    near(['Honey Bay'], 1.5 * bayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 7.7, fading 2.3', () => {
    near(['Nonfading Black'], 7.7, 0.15);
    near(['Fading Black'], 2.3, 0.1);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 11.55)', () => {
    near(['Standard Chestnut'], 15.95, 0.3);
    near(['Red Chestnut'], 17.6, 0.3);
    near(['Light Chestnut'], 6.05, 0.2);
    near(['Golden Chestnut'], 3.85, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 11.55, 0.25);
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // family share of the whole breed (bay without its seal brown part) x 0.05 / total weight
    const total = family => Object.values(profile.shadeBias[family]).reduce((sum, weight) => sum + weight, 0);
    const shift = (familyPercent, family) => (familyPercent * 0.05) / total(family);
    // tightest tolerance used above per family
    expect(0.1).toBeLessThan(shift(30 * bayKept, 'Bay'));
    expect(0.15).toBeLessThan(shift(55, 'Chestnut'));
    expect(0.1).toBeLessThan(shift(10, 'Black') + 1e-9);
  });

  it('keeps the seed file to base color, gray and roan: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
  });
});
