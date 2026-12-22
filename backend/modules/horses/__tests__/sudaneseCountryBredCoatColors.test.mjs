/**
 * Sudanese Country-Bred coat colors (Equoria-5hk2x). The bead's targets (the light riding and
 * racing population of Sudan; game estimates from secondary accounts, never observations, never
 * shown to players):
 *   Bay 42%       Standard 20.58, Golden 3.78, Blood 5.04, Copper 3.78, Mahogany 6.72, Honey 2.1, Wild 0
 *   Chestnut 15%  Standard 4.35, Red 4.8, Light 1.65, Golden 1.05, Dark 2.25 + Liver 0.9
 *   Black 6%      Nonfading 4.62, Fading 1.38
 *   Roan 10%      Gray 8%      Brown (type unresolved) 19%
 * The 19 percent Brown is "type unresolved" in the research, so it is treated as Unknown and
 * spread over the other families in proportion (a documented game default; owner question queued):
 * there is no cream locus and no seal-markings evidence, so every target is divided by 0.81 and the
 * measured shares of the whole breed are bay 51.85, chestnut 18.52, roan 12.35, gray 9.88,
 * black 7.41, and each shade is its target / 0.81. Representation, solved in order: gray first
 * (G/g 8/81, gray hides roan and the base coat), then roan (Rn/rn 10/73 of the non-gray horses),
 * then the E and A loci give the chestnut : bay : black mix 15 : 42 : 6 of the other 63 percent.
 * Roan is its own family (Bay, Red, Blue or Seal Brown Roan), so the shade shares are of the whole
 * breed among the non-gray, non-roan horses.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672, Equoria-2raf5): every bay breed carries At, so
 * 9.49% of the researched bay share (At/At 0.023 + At/a 0.06 of the 0.875 A weight) rolls as seal
 * brown, the brown end of the bay range, and the bay coats keep the rest (bayKept 0.9051). The seal
 * brown share is a cost of the ruling, not a researched figure; it is counted inside bay here. A
 * roan on a seal brown base is named Seal Brown Roan (counted with the roans); it is the one
 * extra named coat this fit produces beyond the bead's list.
 *
 * No dun, cream, pinto or leopard among starting horses. Breeding keeps any non-lethal genotype
 * whose alleles both belong to the breed, so two roan parents can foal an Rn/Rn roan and two gray
 * parents a G/G gray; this test covers starting horses only. Wild Bay has no shade weight, so it
 * never rolls. Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by
 * genotype, so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs. The families, the bay shades and the chestnut and black shades each get their own seeded
 * stream; the shade streams have more rolls so a 0.15-point shade tolerance is a statement about
 * the fit. Expected shares are fixed constants from the bead, never read from the seed file.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sudanese Country-Bred.txt');

const familyRolls = 100000;
const bayShadeRolls = 500000;
const otherShadeRolls = 300000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Seal brown counted inside bay (see header).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.9051;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

const unflagged = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

function roll(profile, seed, rolls, flags) {
  const rng = seededRng(seed);
  const counts = new Map();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    if (flags) {
      for (const flag of unflagged) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return counts;
}

describe('Sudanese Country-Bred coat colors (Equoria-5hk2x)', () => {
  let profile;
  let families;
  let bayShades;
  let otherShades;
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sudanese Country-Bred.txt'));
    families = roll(profile, 20261215, familyRolls, flags);
    bayShades = roll(profile, 20261216, bayShadeRolls);
    otherShades = roll(profile, 20261217, otherShadeRolls);
  }, 90000);

  const shareOf = (counts, rolls, names) => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...families.keys()].filter(name => name.endsWith('Grey'));
  const roanNames = () => [...families.keys()].filter(name => name.endsWith('Roan'));
  // The samples are fixed by the seeds, so a tolerance is a statement about the fit, not about luck.
  const nearFamily = (names, percent, tolerance) =>
    expect([names, Math.abs(shareOf(families, familyRolls, names) * 100 - percent) < tolerance]).toEqual([names, true]);
  const nearBay = (names, percent, tolerance) =>
    expect([names, Math.abs(shareOf(bayShades, bayShadeRolls, names) * 100 - percent) < tolerance]).toEqual([
      names,
      true,
    ]);
  const nearOther = (names, percent, tolerance) =>
    expect([names, Math.abs(shareOf(otherShades, otherShadeRolls, names) * 100 - percent) < tolerance]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats, the grays and the roans, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(
      [...families.keys()].filter(name => !known.has(name) && !name.endsWith('Grey') && !name.endsWith('Roan')),
    ).toEqual([]);
    expect(roanNames().sort()).toEqual(['Bay Roan', 'Blue Roan', 'Red Roan', 'Seal Brown Roan']);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets over 0.81: bay 51.85, chestnut 18.52, roan 12.35, gray 9.88, black 7.41', () => {
    nearFamily([...bayNames, ...sealBrownNames], 51.85, 0.3);
    nearFamily(sealBrownNames, 51.85 * (1 - bayKept), 0.15);
    nearFamily(chestnutNames, 18.52, 0.3);
    nearFamily(grayNames(), 9.88, 0.15);
    nearFamily(blackNames, 7.41, 0.15);
    nearFamily(roanNames(), 12.35, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed (target / 0.81 x bayKept)', () => {
    nearBay(['Standard Bay'], 25.41 * bayKept, 0.15);
    nearBay(['Golden Bay'], 4.67 * bayKept, 0.15);
    nearBay(['Blood Bay'], 6.22 * bayKept, 0.15);
    nearBay(['Copper Bay'], 4.67 * bayKept, 0.15);
    nearBay(['Mahogany Bay'], 8.3 * bayKept, 0.15);
    nearBay(['Honey Bay'], 2.59 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.has('Wild Bay')).toBe(true);
    expect(bayShades.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 5.70, fading 1.70', () => {
    nearOther(['Nonfading Black'], 5.7, 0.15);
    nearOther(['Fading Black'], 1.7, 0.15);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.89)', () => {
    nearOther(['Standard Chestnut'], 5.37, 0.15);
    nearOther(['Red Chestnut'], 5.93, 0.15);
    nearOther(['Light Chestnut'], 2.04, 0.15);
    nearOther(['Golden Chestnut'], 1.3, 0.15);
    nearOther(['Dark Chestnut', 'Liver Chestnut'], 3.89, 0.15);
  });

  it('keeps every shade tolerance (0.15) below the shift a 0.05 change of that shade weight would cause', () => {
    // Share of the whole breed (percent) of each family, constants from the bead (over 0.81).
    const familyShare = { Bay: 51.85 * bayKept, Chestnut: 18.52, Black: 7.41 };
    for (const family of Object.keys(familyShare)) {
      const weights = Object.values(profile.shadeBias[family]);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      for (const weight of weights) {
        const shift = (familyShare[family] * 0.05) / total;
        expect([family, weight, shift > 0.15]).toEqual([family, weight, true]);
      }
    }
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
