/**
 * Karacabey horse coat colors (Equoria-emfyc). The bead's targets, as shares of the whole
 * generated breed (an Equoria reconstruction of an extinct population; game estimates, never
 * observations, never shown to players):
 *   Bay 35%       Standard 17.15, Golden 3.15, Blood 4.2, Copper 3.15, Mahogany 5.6, Honey 1.75, Wild 0
 *   Chestnut 28%  Standard 8.12, Red 8.96, Light 3.08, Golden 1.96, Dark 4.2 + Liver 1.68
 *   Black 10%     Nonfading 7.7, Fading 2.3
 *   Gray 22%      Roan 5%
 * Representation, solved in order: gray first (G/g 0.22, gray hides roan and the base coat), then
 * roan (Rn/rn 0.05 / 0.78 of the non-gray horses), then the E and A loci give the bay : chestnut :
 * black mix 35 : 28 : 10 of the other 73 percent. Roan is its own family (Bay, Red or Blue Roan),
 * so the shade shares are of the whole breed among the non-gray, non-roan horses. No dun, cream,
 * pinto or leopard among starting horses. Breeding keeps any non-lethal genotype whose alleles both
 * belong to the breed, so two roan parents can foal an Rn/Rn roan and two gray parents a G/G gray;
 * this test covers starting horses only. Wild Bay has no shade weight, so it never rolls. Dark
 * Chestnut never rolls on its own: the engine names it Liver Chestnut by genotype, so the two are
 * tested together.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Karacabey horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 10.17% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8983;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Karacabey horse coat colors (Equoria-emfyc)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Karacabey horse.txt'));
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

  it('rolls the families at the targets: bay 35, chestnut 28, gray 22, black 10, roan 5', () => {
    near([...bayNames, ...sealBrownNames], 35, 0.3);
    near(sealBrownNames, 35 * (1 - bayKept), 0.3);
    near(chestnutNames, 28, 0.3);
    near(grayNames(), 22, 0.25);
    near(blackNames, 10, 0.2);
    near(roanNames(), 5, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 17.15 * bayKept, 0.25);
    near(['Golden Bay'], 3.15 * bayKept, 0.15);
    near(['Blood Bay'], 4.2 * bayKept, 0.15);
    near(['Copper Bay'], 3.15 * bayKept, 0.15);
    near(['Mahogany Bay'], 5.6 * bayKept, 0.2);
    near(['Honey Bay'], 1.75 * bayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 7.7, fading 2.3', () => {
    near(['Nonfading Black'], 7.7, 0.15);
    near(['Fading Black'], 2.3, 0.1);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 5.88)', () => {
    near(['Standard Chestnut'], 8.12, 0.2);
    near(['Red Chestnut'], 8.96, 0.2);
    near(['Light Chestnut'], 3.08, 0.15);
    near(['Golden Chestnut'], 1.96, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.88, 0.2);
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
