/**
 * Skyros Pony coat colors (Equoria-9t04m). The bead's targets (the small Greek pony of Skyros; game
 * estimates from secondary accounts, never observations, never shown to players), shares of ALL horses:
 *   Bay 55%       Standard 26.95, Golden 4.95, Blood 6.6, Copper 4.95, Mahogany 8.8, Honey 2.75, Wild 0
 *   Brown 20%     ("type unresolved", mapped to Seal Brown by owner ruling Q-DESK-672; no shade targets,
 *                 all six shades equal)
 *   Gray 12%      Chestnut 10%  Standard 2.9, Red 3.2, Light 1.1, Golden 0.7, Dark 1.5 + Liver 0.6
 *   Dun 3%        (low-confidence reading of a secondary account)
 *
 * Cost of the seal brown ruling: every bay breed carries At by the 20% split of the A copies. With no
 * black in the bead the A locus holds only A/a, so At/a is 0.2 of the bay-brown pool at most. The bead's
 * brown 20 of a 75 pool is 26.7 percent, which the rule cannot reach; the fit is Bay 60 and Seal Brown 15
 * (the 5 points move from brown to bay; owner question queued). The expected shares below are
 * hard-coded constants: Bay 60 and Seal Brown 15 are 85 x 0.8824 x 0.8 and 85 x 0.8824 x 0.2 (the
 * non-gray, non-dun, non-chestnut horses split 80 : 20 by the rule). Gray 12, Chestnut 10 and Dun 3 are
 * the bead's. Each bay shade is 60 x its weight (target / 55), each seal brown shade 15 / 7, and the
 * chestnut shades are the bead's.
 *
 * Representation, solved in order: gray G/g 0.12 first (gray hides dun and the base coat), then dun
 * D/nd2 3 / 88, then e/e 10 / 85 for chestnut and the A locus (A/a 0.8, At/a 0.2).
 *
 * Modifiers on the seal brown base: a dun on At/a is named Seal Dun (counted in the dun total with Bay
 * Dun and Red Dun, never in Seal Brown). That is the one extra named coat the fit produces beyond the
 * bead's list. Its share is 3 x 0.1765 = 0.53 of all horses. No roan, cream, pinto, leopard or white
 * exists among starting horses.
 *
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two gray parents can
 * foal a G/G gray and two A/a parents an A/A bay; this test covers starting horses only. Wild Bay has no shade
 * weight: it comes from the A+ pairs, rarely. Dark and Liver Chestnut share one shade weight and split it evenly,
 * so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs. The families, the bay shades and the other shades each get their own seeded stream; the shade
 * streams have more rolls so a 0.15-point shade tolerance is a statement about the fit.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1309 B; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: no a/a, so no new horse was black or Grulla. New contract: a/a is .5 percent (from A/a and At/a), so both are sold
 * as rare colors: Black .375 and Grulla .0132 of new horses, Bay 59.703 with Wild Bay, Seal Brown 14.9257.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { noteWrongPlainName } from './plainCoatNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Skyros Pony.txt');

const familyRolls = 100000;
// Equoria-j6cg4: 1,500,000 bay rolls, not 500,000. The 0.15 tolerance is unchanged and now holds four sampling deviations.
const bayShadeRolls = 1500000;
const otherShadeRolls = 300000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Red Dun', 'Seal Dun', 'Grulla'];

const unflagged = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

const wrongNames = new Set();

function roll(profile, seed, rolls, flags) {
  const rng = seededRng(seed);
  const counts = new Map();
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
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

describe('Skyros Pony coat colors (Equoria-9t04m)', () => {
  let profile;
  let families;
  let bayShades;
  let otherShades;
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Skyros Pony.txt'));
    families = roll(profile, 20261215, familyRolls, flags);
    bayShades = roll(profile, 20261216, bayShadeRolls);
    otherShades = roll(profile, 20261217, otherShadeRolls);
  }, 240000);

  const shareOf = (counts, rolls, names) => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...families.keys()].filter(name => name.endsWith('Grey'));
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

  it('rolls only the named coats, the four duns and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    expect([...families.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    for (const name of dunNames) {
      expect([name, families.has(name)]).toEqual([name, true]);
    }
    expect([...flags]).toEqual([]);
  });

  it('gives every horse a name that fits its own genes', () => {
    expect([...wrongNames]).toEqual([]);
  });

  it('rolls rare black and Grulla, in both blacks', () => {
    // About 4.4 sampling deviations of each share at this count.
    nearBay(blackNames, 0.375, 0.022);
    nearBay(['Nonfading Black'], 0.1875, 0.016);
    nearBay(['Fading Black'], 0.1875, 0.016);
    nearBay(['Grulla'], 0.0132, 0.0042);
  });

  it('rolls the families: bay 59.7 and seal brown 14.93 (cost of the 20% At rule), gray 12, chestnut 10, dun 3', () => {
    nearFamily(bayNames, 59.703, 0.3);
    nearFamily(sealBrownNames, 14.9257, 0.3);
    nearFamily(grayNames(), 12, 0.3);
    nearFamily(chestnutNames, 10, 0.3);
    nearFamily(dunNames, 3, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed (59.1026 x target / 55)', () => {
    nearBay(['Standard Bay'], 28.9603, 0.15);
    nearBay(['Golden Bay'], 5.3192, 0.15);
    nearBay(['Blood Bay'], 7.0923, 0.15);
    nearBay(['Copper Bay'], 5.3192, 0.15);
    nearBay(['Mahogany Bay'], 9.4564, 0.15);
    nearBay(['Honey Bay'], 2.9551, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.has('Wild Bay')).toBe(true);
    nearBay(['Wild Bay'], 0.6, 0.05);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at the bead targets (Dark and Liver together 2.1)', () => {
    nearOther(['Standard Chestnut'], 2.9, 0.15);
    nearOther(['Red Chestnut'], 3.2, 0.15);
    nearOther(['Light Chestnut'], 1.1, 0.15);
    nearOther(['Golden Chestnut'], 0.7, 0.15);
    nearOther(['Dark Chestnut', 'Liver Chestnut'], 2.1, 0.15);
  });

  it('rolls the six seal brown shades equally, 14.9257 / 6 each, and the duns at their base shares', () => {
    const each = 14.9257 / 6;
    for (const name of sealBrownNames) {
      nearOther([name], each, 0.15);
    }
    // Dun lands on every base in proportion: bay, seal brown and chestnut, and the few blacks above.
    nearOther(['Bay Dun'], 2.1077, 0.15);
    nearOther(['Seal Dun'], 0.5269, 0.15);
    nearOther(['Red Dun'], 0.3529, 0.15);
  });

  it('keeps every shade tolerance (0.15) below the shift a 0.05 change of that shade weight would cause', () => {
    const familyShare = { Bay: 59.703, Chestnut: 10, 'Seal Brown': 14.9257 };
    for (const family of Object.keys(familyShare)) {
      const weights = Object.values(profile.shadeBias[family]);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      for (const weight of weights) {
        const shift = (familyShare[family] * 0.05) / total;
        expect([family, weight, shift > 0.15]).toEqual([family, weight, true]);
      }
    }
  });

  it('keeps the seed file to base color, gray and dun, with rare black: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/a', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At', 'a/a']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'A/a': 0.788, 'At/a': 0.199, 'A+/a': 0.008, 'a/a': 0.005 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
      'Seal Dun',
    ]);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
