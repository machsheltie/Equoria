/**
 * Spanish Norman coat colors (Equoria-dxuby). The bead's targets (the modern Spanish-Norman registry
 * breed; the registry reports predominantly gray with some bays and blacks and no counts; game
 * estimates, never observations, never shown to players), shares of ALL horses:
 *   Gray 78%
 *   Bay 14%       Standard 6.86, Golden 1.26, Blood 1.68, Copper 1.26, Mahogany 2.24, Honey 0.7, Wild 0
 *   Black 8%      Nonfading 6.16, Fading 1.84
 *
 * Cost of the seal brown ruling (Q-DESK-672): every bay breed carries At by the A/A split of the
 * recipe (A/A 0.64p, A/At 0.32p, At/At 0.04p). Seal Brown shows only on At/At, so 0.04 of the bay
 * copies roll as seal brown, a coat the bead does not list. The fit is Bay 13.44 and Seal Brown 0.56
 * (owner question queued). The expected shares below are hard-coded constants from the bead's targets:
 * 22 x 0.6364 = 14.0 of the non-gray pool is bay-brown, of which 96% (13.44) is Bay and 4% (0.56)
 * Seal Brown; each bay shade is 13.44 x (target / 14); the seal brown shades take the ruling's seven
 * equal weights (0.56 / 7 = 0.08 each). Gray 78 and Black 8 are the bead's.
 *
 * Representation, solved in order: gray G/g 0.78 first (gray hides the base coat), then the base mix of
 * the 22 percent left: E/E only (no chestnut), a/a 8 / 22 for black, the rest on A/A, A/At and At/At.
 *
 * Modifiers on the seal brown base: none. No roan, dun, cream, pinto, champagne, silver or white
 * exists among starting horses, so no Seal Brown Roan, Seal Dun or similar coat rolls; gray on At is
 * simply Grey.
 *
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two gray parents
 * can foal a G/G gray; this test covers starting horses only. Wild Bay has no shade weight: it comes from the A+
 * pairs, rarely.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs. The families, the bay shades and the other shades each get their own seeded stream; the shade
 * streams have more rolls so a 0.15-point shade tolerance is a statement about the fit.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Spanish Norman.txt');

const familyRolls = 100000;
const bayShadeRolls = 500000;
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

describe('Spanish Norman coat colors (Equoria-dxuby)', () => {
  let profile;
  let families;
  let bayShades;
  let otherShades;
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Spanish Norman.txt'));
    families = roll(profile, 20261215, familyRolls, flags);
    bayShades = roll(profile, 20261216, bayShadeRolls);
    otherShades = roll(profile, 20261217, otherShadeRolls);
  }, 60000);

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

  it('rolls only the named coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    expect([...families.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    for (const name of [...bayNames, ...blackNames]) {
      expect([name, families.has(name)]).toEqual([name, true]);
    }
    expect([...flags]).toEqual([]);
  });

  it('rolls the families: gray 78, bay 13.44 and seal brown 0.56 (cost of the At rule), black 8', () => {
    nearFamily(grayNames(), 78, 0.3);
    nearFamily(bayNames, 13.44, 0.3);
    nearFamily(sealBrownNames, 0.56, 0.3);
    nearFamily(blackNames, 8, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed (13.44 x target / 14)', () => {
    nearBay(['Standard Bay'], 6.5856, 0.15);
    nearBay(['Golden Bay'], 1.2096, 0.15);
    nearBay(['Blood Bay'], 1.6128, 0.15);
    nearBay(['Copper Bay'], 1.2096, 0.15);
    nearBay(['Mahogany Bay'], 2.1504, 0.15);
    nearBay(['Honey Bay'], 0.672, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.has('Wild Bay')).toBe(true);
    expect(bayShades.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at the bead targets (Nonfading 6.16, Fading 1.84)', () => {
    nearOther(['Nonfading Black'], 6.16, 0.15);
    nearOther(['Fading Black'], 1.84, 0.15);
  });

  it('rolls every seal brown shade and no coat on the seal brown base other than the six shades', () => {
    // Seal brown is rare (0.56 of all horses, 0.08 per shade), so a 0.15 tolerance would say nothing;
    // each of the seven shades must appear in the 300000-roll stream instead.
    for (const name of sealBrownNames) {
      expect([name, otherShades.has(name)]).toEqual([name, true]);
    }
    nearOther(sealBrownNames, 0.56, 0.3);
  });

  it('keeps every shade tolerance (0.15) below the shift a 0.05 change of that shade weight would cause', () => {
    const familyShare = { Bay: 13.44, Black: 8 };
    for (const family of Object.keys(familyShare)) {
      const weights = Object.values(profile.shadeBias[family]);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      for (const weight of weights) {
        const shift = (familyShare[family] * 0.05) / total;
        expect([family, weight, shift > 0.15]).toEqual([family, weight, true]);
      }
    }
  });

  it('keeps the seed file to base color and gray: E/E only, no dun, roan, cream, pinto or white', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'a/a', 'A+/A+', 'A+/A', 'A+/At', 'A+/a']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
  });
});
