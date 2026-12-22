/**
 * Coffin Bay pony coat colors (Equoria-yxq8n). The bead's targets, as shares of the whole generated
 * breed (the Coffin Bay Brumby, a localized Australian semi-feral population; herd frequencies are
 * unverified, so these are game estimates, never observations, never shown to players):
 *   Bay 29%       Standard 14.21, Golden 2.61, Blood 3.48, Copper 2.61, Mahogany 4.64, Honey 1.45, Wild 0
 *   Chestnut 22%  Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3 + Liver 1.32
 *   Black 19%     Nonfading 14.63, Fading 4.37
 *   Gray 11%      Roan 12%      Dun 7%
 * Representation, solved in order: gray first (G/g 0.11, gray hides roan, dun and the base coat), then
 * roan (Rn/rn 0.12 / 0.89 of the non-gray horses), then dun (D/nd2 0.07 / (0.89 x 0.8652) of the rest),
 * then the E and A loci give the bay : chestnut : black mix 29 : 22 : 19 of the other 70 percent. Roan
 * is its own family (Bay, Red or Blue Roan; a dun roan stays roan) and dun shows on any base (Bay Dun,
 * Red Dun, Grulla), so the shade shares are of the whole breed among the plain horses. True dun only
 * (nd1/nd2 is not dun). No cream, pinto or leopard among starting horses. Breeding keeps any
 * non-lethal genotype whose alleles both belong to the breed, so two roan parents can foal an Rn/Rn
 * roan, two duns a D/D dun and two grays a G/G gray; this test covers starting horses only. Wild Bay
 * has no shade weight, so it never rolls. Dark Chestnut never rolls on its own: the engine names it
 * Liver Chestnut by genotype, so the two are tested together.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Coffin Bay pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 13.27% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8673;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Coffin Bay pony coat colors (Equoria-yxq8n)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Coffin Bay pony.txt'));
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
  const isDun = name => /(Dun|Grulla)$/.test(name);
  const dunNames = () => [...counts.keys()].filter(isDun);
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays, the roans and the duns, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(
      [...counts.keys()].filter(
        name => !known.has(name) && !name.endsWith('Grey') && !name.endsWith('Roan') && !isDun(name),
      ),
    ).toEqual([]);
    expect(dunNames().sort()).toEqual(['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun']);
    expect(roanNames().sort()).toEqual([
      'Bay Dun Roan',
      'Bay Roan',
      'Blue Roan',
      'Grulla Roan',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown Roan',
    ]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 29, chestnut 22, black 19, gray 11, roan 12, dun 7', () => {
    near([...bayNames, ...sealBrownNames], 29, 0.3);
    near(sealBrownNames, 29 * (1 - bayKept), 0.3);
    near(chestnutNames, 22, 0.3);
    near(blackNames, 19, 0.3);
    near(grayNames(), 11, 0.25);
    near(roanNames(), 12, 0.2);
    near(dunNames(), 7, 0.2);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 14.21 * bayKept, 0.25);
    near(['Golden Bay'], 2.61 * bayKept, 0.15);
    near(['Blood Bay'], 3.48 * bayKept, 0.15);
    near(['Copper Bay'], 2.61 * bayKept, 0.15);
    near(['Mahogany Bay'], 4.64 * bayKept, 0.2);
    near(['Honey Bay'], 1.45 * bayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 14.63, fading 4.37', () => {
    near(['Nonfading Black'], 14.63, 0.2);
    near(['Fading Black'], 4.37, 0.25);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 4.62)', () => {
    near(['Standard Chestnut'], 6.38, 0.2);
    near(['Red Chestnut'], 7.04, 0.2);
    near(['Light Chestnut'], 2.42, 0.15);
    near(['Golden Chestnut'], 1.54, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 4.62, 0.2);
  });

  it('keeps the seed file to base color, gray, roan and true dun: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Bay Dun Roan',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Grulla',
      'Grulla Roan',
      'Red Dun',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Dun',
    ]);
  });
});
