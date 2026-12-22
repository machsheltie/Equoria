/**
 * Western Sudan Pony coat colors (Equoria-v0x9q). The bead's targets (the Darfur, Gharkawi or Kordofani
 * pony of western Sudan; Oklahoma State reports light bay, chestnut and gray; the odds are game
 * estimates, never observations, never shown to players), shares of ALL horses:
 *   Gray 43%
 *   Bay 35%        Standard 11.55, Golden 10.5, Blood 2.8, Copper 2.8, Mahogany 2.8, Honey 4.55, Wild 0
 *   Chestnut 22%   Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3 + Liver 1.32
 *
 * Cost of the seal brown ruling (Q-DESK-672): every bay breed carries At by the A/A split of the
 * recipe (A/A 0.64, A/At 0.32, At/At 0.04). Seal Brown shows only on At/At, so 0.04 of the bay copies
 * roll as seal brown, a coat the bead does not list. The bay family (Bay plus Seal Brown) stays 35:
 * Bay 33.6 and Seal Brown 1.4 (owner question queued). The expected shares below are hard-coded
 * constants from the bead's targets: each bay shade is 0.96 x its bead target (33.6 / 35); the
 * seal brown shades take the ruling's seven equal weights (1.4 / 7 = 0.2 each). Gray 43 and
 * Chestnut 22 are the bead's.
 *
 * Representation, solved in order: gray G/g + G/G first (gray hides the base coat), then the base mix
 * of the 57 percent left: e/e 22 / 57 for chestnut, E/E the rest, all on A/A, A/At and At/At (no black).
 *
 * Modifiers on the seal brown base: none. No roan, dun, cream, pinto, champagne, silver or white
 * exists among starting horses, so no Seal Brown Roan, Seal Dun or similar coat rolls; gray on At is
 * simply Grey.
 *
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two gray parents
 * can foal a G/G gray; this test covers starting horses only. Wild Bay has no shade weight; it
 * comes from the A+ allele and is rare. Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by genotype,
 * so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs. The families, the bay shades and the chestnut shades each get their own seeded stream; the
 * shade streams have more rolls so a 0.15-point shade tolerance is a statement about the fit.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Western Sudan Pony.txt');

const familyRolls = 100000;
const bayShadeRolls = 500000;
const chestnutShadeRolls = 500000;
const sealRolls = 300000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];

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

describe('Western Sudan Pony coat colors (Equoria-v0x9q)', () => {
  let profile;
  let families;
  let bayShades;
  let chestnutShades;
  let sealStream;
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Western Sudan Pony.txt'));
    families = roll(profile, 20261215, familyRolls, flags);
    bayShades = roll(profile, 20261216, bayShadeRolls);
    chestnutShades = roll(profile, 20261217, chestnutShadeRolls);
    sealStream = roll(profile, 20261218, sealRolls);
  }, 170000);

  const shareOf = (counts, rolls, names) => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...families.keys()].filter(name => name.endsWith('Grey'));
  // The samples are fixed by the seeds, so a tolerance is a statement about the fit, not about luck.
  const near = (counts, rolls, names, percent, tolerance) =>
    expect([names, Math.abs(shareOf(counts, rolls, names) * 100 - percent) < tolerance]).toEqual([names, true]);
  const nearFamily = (names, percent, tolerance) => near(families, familyRolls, names, percent, tolerance);
  const nearBay = (names, percent, tolerance) => near(bayShades, bayShadeRolls, names, percent, tolerance);
  const nearChestnut = (names, percent, tolerance) =>
    near(chestnutShades, chestnutShadeRolls, names, percent, tolerance);

  it('rolls only the named coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...chestnutNames, ...sealBrownNames]);
    expect([...families.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    for (const name of [...bayNames, ...chestnutNames.filter(name => name !== 'Liver Chestnut')]) {
      expect([name, families.has(name)]).toEqual([name, true]);
    }
    expect([...flags]).toEqual([]);
  });

  it('rolls no black, ever', () => {
    for (const counts of [families, bayShades, chestnutShades, sealStream]) {
      expect([...counts.keys()].filter(name => /Black$/.test(name) && !/Seal Brown/.test(name))).toEqual([]);
    }
  });

  it('rolls the families: gray 43, bay 33.6 and seal brown 1.4 (cost of the At rule), chestnut 22', () => {
    nearFamily(grayNames(), 43, 0.3);
    nearFamily(bayNames, 33.6, 0.3);
    nearFamily(sealBrownNames, 1.4, 0.3);
    nearFamily([...bayNames, ...sealBrownNames], 35, 0.3);
    nearFamily(chestnutNames, 22, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed (0.96 x the bead target, less the small Wild Bay share)', () => {
    nearBay(['Standard Bay'], 11.0135, 0.15);
    nearBay(['Golden Bay'], 10.0122, 0.15);
    nearBay(['Blood Bay'], 2.6699, 0.15);
    nearBay(['Copper Bay'], 2.6699, 0.15);
    nearBay(['Mahogany Bay'], 2.6699, 0.15);
    nearBay(['Honey Bay'], 4.3386, 0.15);
  });

  it('rolls Wild Bay from the A+ allele at its small share, not from a shade weight', () => {
    expect(families.has('Wild Bay')).toBe(true);
    nearBay(['Wild Bay'], 0.224, 0.05);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its bead target (Dark + Liver together)', () => {
    nearChestnut(['Standard Chestnut'], 6.38, 0.15);
    nearChestnut(['Red Chestnut'], 7.04, 0.15);
    nearChestnut(['Light Chestnut'], 2.42, 0.15);
    nearChestnut(['Golden Chestnut'], 1.54, 0.15);
    nearChestnut(['Dark Chestnut', 'Liver Chestnut'], 4.62, 0.15);
  });

  it('rolls every seal brown shade and no coat on the seal brown base other than the six shades', () => {
    // Seal brown is rare (1.4 of all horses, 0.2 per shade), so a 0.15 tolerance would say little on
    // each shade; every one of the seven must appear, and the family total is held to 0.3.
    for (const name of sealBrownNames) {
      expect([name, sealStream.has(name)]).toEqual([name, true]);
    }
    near(sealStream, sealRolls, sealBrownNames, 1.4, 0.3);
  });

  it('keeps every shade tolerance (0.15) below the shift a 0.05 change of that shade weight would cause', () => {
    const familyShare = { Bay: 33.6, Chestnut: 22 };
    for (const family of Object.keys(familyShare)) {
      const weights = Object.values(profile.shadeBias[family]);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      for (const weight of weights) {
        const shift = (familyShare[family] * 0.05) / total;
        expect([family, weight, shift > 0.15]).toEqual([family, weight, true]);
      }
    }
  });

  it('keeps the seed file to base color and gray: no black, no dun, roan, cream, pinto or white', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E', 'e/e']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
