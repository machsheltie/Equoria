/**
 * Corlay horse coat colors (Equoria-ht42d). The bead's targets (the historical Breton demi-sang de
 * Corlay, an Equoria reconstruction; game estimates, never observations, never shown to players):
 *   Chestnut 35%  Standard 10.15, Red 11.2, Light 3.85, Golden 2.45, Dark 5.25 + Liver 2.1
 *   Bay 25%       Standard 12.25, Golden 2.25, Blood 3, Copper 2.25, Mahogany 4, Honey 1.25, Wild 0
 *   Black 3%      Nonfading 2.31, Fading 0.69
 *   Roan 23%      Gray 5%      Unknown 9%
 * The 9 percent Unknown (historical isabelle descriptions, not assigned to dun versus cream) is a
 * documented game default (spread in proportion): there is no dun or cream locus, so every target
 * is divided by 0.91 and the measured shares are x / 0.91: chestnut 38.46, bay 27.47, roan 25.27,
 * gray 5.49, black 3.30, and each shade is its target / 0.91. Representation, solved in order: gray
 * first (G/g 5/91, gray hides roan and the base coat), then roan (Rn/rn 23/86 of the non-gray
 * horses), then the E and A loci give the chestnut : bay : black mix 35 : 25 : 3 of the other 63
 * percent. Roan is its own family (Bay, Red or Blue Roan; auberes are Red Roan), so the shade
 * shares are of the whole breed among the non-gray, non-roan horses. No dun, cream, pinto or
 * leopard among starting horses. Breeding keeps any non-lethal genotype whose alleles both belong
 * to the breed, so two roan parents can foal an Rn/Rn roan and two gray parents a G/G gray; this
 * test covers starting horses only. Wild Bay has no shade weight, so it never rolls. Dark Chestnut
 * never rolls on its own: the engine names it Liver Chestnut by genotype, so the two are tested
 * together.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Corlay horse.txt');
// Raised from 100,000 (Equoria-j6cg4): the 0.06 black tolerance was only 2.2 sampling deviations.
const rolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 9.37% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.9063;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Corlay horse coat colors (Equoria-ht42d)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Corlay horse.txt'));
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

  it('rolls the families at the targets over 91: chestnut 38.46, bay 27.47, roan 25.27, gray 5.49, black 3.30', () => {
    near([...bayNames, ...sealBrownNames], 27.47, 0.25);
    near(sealBrownNames, 27.47 * (1 - bayKept), 0.25);
    near(chestnutNames, 38.46, 0.3);
    near(grayNames(), 5.49, 0.15);
    near(blackNames, 3.3, 0.12);
    near(roanNames(), 25.27, 0.25);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 13.46 * bayKept, 0.2);
    near(['Golden Bay'], 2.47 * bayKept, 0.15);
    near(['Blood Bay'], 3.3 * bayKept, 0.15);
    near(['Copper Bay'], 2.47 * bayKept, 0.15);
    near(['Mahogany Bay'], 4.4 * bayKept, 0.15);
    near(['Honey Bay'], 1.37 * bayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 2.54, fading 0.76', () => {
    near(['Nonfading Black'], 2.54, 0.1);
    near(['Fading Black'], 0.76, 0.06);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 8.08)', () => {
    near(['Standard Chestnut'], 11.15, 0.2);
    near(['Red Chestnut'], 12.31, 0.2);
    near(['Light Chestnut'], 4.23, 0.12);
    near(['Golden Chestnut'], 2.69, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 8.08, 0.15);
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
