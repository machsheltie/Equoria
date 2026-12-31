/**
 * Bidet horse coat colors (Equoria-xqf3y). The bead's targets, as a share of the whole generated breed
 * (game estimates, never observations, never shown to players):
 *   Chestnut 75 / Roan 9 / Buckskin 7 / Dun 7 / Unknown 2
 * Unknown (historical colour words with no game look) is spread over the other families, so the
 * targets become x / 0.98: roan 9.18, dun 7.14, chestnut 76.53, buckskin 7.14.
 *
 * KNOWN COST (owner question queued): cream rolls independently of the base colour, so chestnut 76.53
 * and buckskin 7.14 cannot both be met in a breed that is nearly all chestnut. A least-squares fit
 * over the plain coats (E e/e 0.9695, cream n/Cr 0.03) gives, as a share of all horses, chestnut
 * 78.69, bay 2.48 (seal brown inside it), palomino 2.43 and buckskin 0.08. The Bay and the Palomino are
 * coats the bead does not list; buckskin is far below 7.14. The expected shares below are those
 * hard-coded fit values (never read from the seed), not the bead's targets, for chestnut, bay,
 * palomino and buckskin; roan and dun are the bead's own 9.18 and 7.14.
 *
 * Classified in order: roan (any base, counted first, Seal Brown Roan included), dun (by name: Red
 * Dun, Bay Dun, Seal Dun, Dunskin, Dunalino), Palomino, Buckskin (Seal Buckskin included), Chestnut,
 * then Bay (Seal Brown included). The named chestnut shades are shares of the whole breed: Dark
 * Chestnut and Liver Chestnut are one 0.21 weight because the engine names the shade by genotype.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs. Family and shade tolerances are 0.15 points on a 400000-roll stream of their own (about 25 s,
 * so the setup timeout is 60 s).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { isDoubleCreamName, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bidet horse.txt');
const rolls = 400000;
const tolerance = 0.15;

// Hard-coded expectations, percent of all horses (see the header for how each is derived).
// Two Creams: 0.1 x 0.9082 (no roan) x 0.9213 (no dun) = 0.0837; Palomino and Buckskin keep 29 of their 30 parts.
// A seal brown dun with two Creams is named Seal Perlino and counts there, not in dun:
// 7.1475 x 0.0305 (E_) x 0.04 (At/At) x 0.001 = 0.000009, which changes neither number at four decimals.
const expectedFamilies = {
  roan: 9.18,
  dun: 7.1475,
  chestnut: 78.686,
  palomino: 2.3526,
  bay: 2.4757,
  buckskin: 0.074,
  doubleCream: 0.0837,
};
// Bead chestnut shade split (21.75 / 24 / 8.25 / 5.25 / 15.75 of 75) scaled to the fitted chestnut total.
const expectedChestnutShades = { standard: 22.819, red: 25.18, light: 8.655, golden: 5.508, darkOrLiver: 16.524 };

const familyOf = phenotype => {
  const name = phenotype.colorName;
  if (phenotype.isRoan) {
    return 'roan';
  }
  if (/Dun|Grulla/.test(name)) {
    return 'dun';
  }
  if (isDoubleCreamName(name)) {
    return 'doubleCream';
  }
  if (/Palomino/.test(name)) {
    return 'palomino';
  }
  if (/Buckskin/.test(name)) {
    return 'buckskin';
  }
  if (/Chestnut/.test(name)) {
    return 'chestnut';
  }
  if (/Bay|Seal/.test(name)) {
    return 'bay';
  }
  return `other:${name}`;
};

const rollColors = (profile, seed, count) => {
  const rng = seededRng(seed);
  const families = new Map();
  const names = new Map();
  for (let i = 0; i < count; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    const family = familyOf(phenotype);
    families.set(family, (families.get(family) ?? 0) + 1);
    names.set(phenotype.colorName, (names.get(phenotype.colorName) ?? 0) + 1);
  }
  return { families, names, count };
};

describe('Bidet horse coat colors (Equoria-xqf3y)', () => {
  let profile;
  let result;
  const percentOf = (map, key) => ((map.get(key) ?? 0) / rolls) * 100;
  const sumNames = pattern =>
    [...result.names].filter(([name]) => pattern.test(name)).reduce((sum, [, n]) => sum + n, 0);

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bidet horse.txt'));
    result = rollColors(profile, 20261214, rolls);
  }, 60000);

  it('rolls only the seven families and no unlisted pattern, white or gray coat', () => {
    expect([...result.families.keys()].sort()).toEqual(Object.keys(expectedFamilies).sort());
    for (const name of result.names.keys()) {
      expect(name).not.toMatch(/^Black( Roan)?$|Smoky|Grey|Gray|White|Champagne|Silver|Leopard|Appaloosa/);
    }
  });

  it('rolls each family within 0.15 points of the fitted share (roan 9.18 and dun 7.14 are the bead targets)', () => {
    for (const [family, expected] of Object.entries(expectedFamilies)) {
      expect([family, Math.abs(percentOf(result.families, family) - expected) < tolerance]).toEqual([family, true]);
    }
  });

  it('rolls the roan family distinctly: a seed without the roan allele would miss 9.18 by 9 points', () => {
    expect(percentOf(result.families, 'roan')).toBeGreaterThan(9.18 - tolerance);
    expect(percentOf(result.families, 'dun')).toBeGreaterThan(7.1475 - tolerance);
    expect(percentOf(result.families, 'buckskin')).toBeGreaterThan(0);
    // The tolerance of the families is wider than this share, so it has its own: 4.2 sampling deviations.
    expect(Math.abs(percentOf(result.families, 'doubleCream') - 0.0837)).toBeLessThan(0.0192);
    expect(sumNames(/Buckskin/)).toBeGreaterThan(0);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Cremello Dun',
      'Perlino',
      'Perlino Dun',
      'Perlino Roan',
      'Seal Perlino',
      'Wild Perlino',
    ]);
  });

  it('rolls the five chestnut shades within 0.15 points (Dark and Liver together)', () => {
    const shares = {
      standard: percentOf(result.names, 'Standard Chestnut'),
      red: percentOf(result.names, 'Red Chestnut'),
      light: percentOf(result.names, 'Light Chestnut'),
      golden: percentOf(result.names, 'Golden Chestnut'),
      darkOrLiver: percentOf(result.names, 'Dark Chestnut') + percentOf(result.names, 'Liver Chestnut'),
    };
    for (const [shade, expected] of Object.entries(expectedChestnutShades)) {
      expect([shade, Math.abs(shares[shade] - expected) < tolerance]).toEqual([shade, true]);
    }
  });

  it('keeps every chestnut shade tolerance below the shift a 0.05 change of its own weight would cause', () => {
    const weights = profile.shadeBias.Chestnut;
    const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
    for (const [shade, weight] of Object.entries(weights)) {
      const shifted = (weight + 0.05) / (total + 0.05);
      expect([shade, expectedFamilies.chestnut * (shifted - weight / total) > tolerance]).toEqual([shade, true]);
    }
  });

  it('names a modifier on seal brown for itself and counts it in the modifier family', () => {
    expect(sumNames(/^Seal Brown Roan$/)).toBeGreaterThan(0);
    expect(sumNames(/^Seal Dun$/)).toBeGreaterThan(0);
    expect(sumNames(/Seal Buckskin/)).toBeGreaterThan(0);
    expect(result.families.get('roan')).toBeGreaterThan(sumNames(/Roan/) - 1);
    for (const name of result.names.keys()) {
      expect(name).not.toBe('Bay Seal');
    }
  });

  it('names a seal brown that also carries cream and dun Seal Brown Dunskin (profile carries At, cream and dun)', () => {
    // Together the four are about one horse in 400000 (E_ 3.05 percent, At/At 4, cream 3, dun 7.87, no
    // roan), too rare for the family stream: force the loci and roll a small stream of its own.
    const forced = { E_Extension: 'E/E', A_Agouti: 'At/At', Cr_Cream: 'n/Cr', D_Dun: 'D/nd2', Rn_Roan: 'rn/rn' };
    const allowedAlleles = { ...profile.allowedAlleles };
    const alleleWeights = { ...profile.alleleWeights };
    for (const [locus, pair] of Object.entries(forced)) {
      expect(profile.allowedAlleles[locus]).toContain(pair);
      allowedAlleles[locus] = [pair];
      alleleWeights[locus] = { [pair]: 1 };
    }
    const dunskin = rollColors({ ...profile, allowedAlleles, alleleWeights }, 20261216, 2000);
    expect([...dunskin.names.keys()]).toEqual(['Seal Brown Dunskin']);
  });

  it('carries seal brown (At) with the ruled 0.64 / 0.32 / 0.04 split and no black base', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'A/A': 0.6336, 'A/At': 0.32, 'At/At': 0.04, 'A+/A': 0.0064 });
    expect(sumNames(/Seal Brown$/)).toBeGreaterThan(0);
    expect(Object.keys(profile.shadeBias.Chestnut)).toEqual(['standard', 'medium', 'light', 'golden', 'dark']);
    expect(Object.keys(profile.shadeBias['Seal Brown'])).toHaveLength(6);
  });

  it('holds the roan and dun alleles at the solved weights and allows no other overlay', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9082, 'Rn/rn': 0.0918 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd2/nd2': 0.9213, 'D/nd2': 0.0787 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.97, 'n/Cr': 0.029, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.9695, 'E/e': 0.02, 'E/E': 0.0105 });
    for (const locus of ['G_Gray', 'W_DominantWhite', 'TO_Tobiano', 'Z_Silver', 'Ch_Champagne', 'LP_LeopardComplex']) {
      expect([locus, profile.allowedAlleles[locus].length]).toEqual([locus, 1]);
    }
  });
});
