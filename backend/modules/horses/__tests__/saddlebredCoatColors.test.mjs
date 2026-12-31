/**
 * American Saddlebred coat colors (Equoria-de7ts, owner rulings 2026-10-28).
 *
 *   - Dun of any sort does not exist in the breed: nothing with Dun in its name
 *     (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla, any Dun
 *     Champagne) can roll.
 *   - About 7% of Saddlebreds are seal-based (the At agouti allele), giving
 *     Seal Brown in Dark, Light and Sealskin, and Seal Perlino (At + Cr/Cr).
 *   - New shades: Bay Blood/Copper/Wild, Chestnut Golden, Palomino Chocolate.
 *     q321 (2026-10-30): Palomino is Light, Golden, Classic, Dark, Chocolate.
 *   - Every shade of a color is equally likely (q270; q296 2026-10-29 extends it
 *     to Buckskin, the Champagnes and the Cream Champagnes), except Wild Bay.
 *   - Wild Bay is rare (owner ruling Q-DESK-1106 A, 2026-12-23, Equoria-tfe47: "make it rare in Saddlebreds too, and
 *     share its place among the other bay shades"; authorises this change to an existing test). Old contract: seven
 *     equal bay shades, each within 40 percent of a fair seventh, and one weight in every table. New contract: the six
 *     others are equal, by the same rule against a fair sixth of the six; Wild Bay is .0447 to .0545 of the bays
 *     without A+ and .0150 to .0183 of all horses without A+ (4 sampling deviations); every table but Bay has one weight.
 *   - Owner ruling 2026-12-15 (Stacey, chat; authorises this change to an existing test), adds Honey Bay,
 *     Standard Chestnut, Isabella Palomino and Copper Buckskin as shades, and the wild
 *     bay allele A+ at the Abyssinian's rates, which brings Wild Buckskin, Wild Perlino,
 *     Wild Amber Champagne and Wild Amber Cream Champagne. A+ also names its plain bay
 *     Wild Bay, so the shade checks below count only horses without A+ (old contract:
 *     no A+, Palomino five shades at 0.2, Buckskin three shades).
 *
 * Wild Bay is as rare as in the other bay breeds (Equoria-jjeol; owner ruling Q-DESK-1098 B, 2026-12-24:
 * "Saddlebred and Morgan starting horses become as rare in Wild Bay as other breeds"; it authorises changing this
 * test). Old contract: Wild Bay rolled as a birth shade of bay, .0447 to .0545 of the bays without A+, and A+ had
 * the founder weights A+/A+ .002, A+/A .012, A+/a .0323. New contract, the one every other bay breed follows
 * (Equoria-j6cg4): no Wild Bay birth shade, and A+ is 1% of A/A and of A/a, with no A+/A+ founder (about 0.59% of
 * new Saddlebreds carry it, about 0.9% of bay founders are Wild Bay). The six Bay shades are equal again (q296) and
 * the other base colors go back to their shares from before the wild bay allele was added. This replaces any Wild
 * Bay line above.
 *
 * Base color coverage (the families this change moves; stream 20261224, 500,000 genotypes; measured over seeds
 * 20261224 and 1 to 7):
 *   family      founder share %   tolerance (points)   tolerance / sd   worst deviation (points)
 *   chestnut        34.000              0.3                 4.5                 0.129
 *   bay             40.927              0.3                 4.3                 0.119
 *   wild bay         0.389              0.045               5.1                 0.017
 *   seal brown       6.996              0.15                4.2                 0.045
 *   black           17.688              0.3                 5.6                 0.174
 *
 * Equoria-7woyj (owner rulings q309-q316, 2026-10-29): a color family's shade is
 * part of the owner's name (Bay + dark = Mahogany Bay, Seal Brown + sealskin =
 * Sealskin), so the shade checks below count the owner names.
 *
 * Drives the real generator and color engine with the breed's real seed file
 * profile and a seeded RNG, so every run checks the same reproducible sample.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Saddlebred.txt');
const rolls = 100000;

function sealBased(genotype) {
  // The base color alone, from the real engine: Extension + Agouti only.
  const base = calculatePhenotype({ E_Extension: genotype.E_Extension, A_Agouti: genotype.A_Agouti });
  return base.colorName === 'Standard Seal Brown';
}

describe('American Saddlebred coat colors (Equoria-de7ts)', () => {
  let profile;
  const colorCounts = new Map();
  const shadeCounts = new Map();
  // Colors of horses without the wild bay allele: none of them may be Wild Bay.
  const shadeRollCounts = new Map();
  let sealCount = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Saddlebred.txt'));
    const rng = seededRng(20261028);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const { colorName, shade } = calculateBreedPhenotype(genotype, profile, rng);
      colorCounts.set(colorName, (colorCounts.get(colorName) ?? 0) + 1);
      if (!genotype.A_Agouti.includes('A+')) {
        shadeRollCounts.set(colorName, (shadeRollCounts.get(colorName) ?? 0) + 1);
      }
      const key = `${colorName}|${shade}`;
      shadeCounts.set(key, (shadeCounts.get(key) ?? 0) + 1);
      if (sealBased(genotype)) {
        sealCount++;
      }
    }
  });

  it('never rolls a dun color', () => {
    const dunColors = [...colorCounts.keys()].filter(name => /dun|grulla/i.test(name));
    expect(dunColors).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd2/nd2': 1 });
  });

  it('makes about 7% of Saddlebreds seal-based', () => {
    const share = sealCount / rolls;
    expect(share).toBeGreaterThan(0.065);
    expect(share).toBeLessThan(0.075);
  });

  it('rolls Seal Brown and Seal Perlino', () => {
    expect(colorCounts.get('Dark Seal Brown')).toBeGreaterThan(0);
    expect(colorCounts.get('Seal Perlino')).toBeGreaterThan(0);
  });

  // Wild Bay has its own checks below (Equoria-jjeol).
  // Each shade's owner name(s); dark chestnut is Dark Chestnut or Liver Chestnut.
  const newShades = {
    Bay: [['Standard Bay'], ['Mahogany Bay'], ['Golden Bay'], ['Blood Bay'], ['Copper Bay'], ['Honey Bay']],
    Chestnut: [
      ['Red Chestnut'],
      ['Dark Chestnut', 'Liver Chestnut'],
      ['Light Chestnut'],
      ['Golden Chestnut'],
      ['Standard Chestnut'],
    ],
    // q321 (owner 2026-10-30): five Palomino shades; Classic Palomino now rolls.
    Palomino: [
      ['Light Palomino'],
      ['Golden Palomino'],
      ['Classic Palomino'],
      ['Dark Palomino'],
      ['Chocolate Palomino'],
      ['Isabella Palomino'],
    ],
    // Owner 2026-12-10 (Equoria-ra3gs): every seal brown shade, Standard included.
    'Seal Brown': [
      ['Standard Seal Brown'],
      ['Dark Seal Brown'],
      ['Light Seal Brown'],
      ['Black Seal Brown'],
      ['Mahogany Seal Brown'],
      ['Chocolate Seal Brown'],
    ],
  };

  it.each(Object.entries(newShades))('rolls every %s shade, each about equally often', (family, shades) => {
    const count = names => names.reduce((sum, name) => sum + (shadeRollCounts.get(name) ?? 0), 0);
    const total = shades.reduce((sum, names) => sum + count(names), 0);
    expect(colorCounts.has(family)).toBe(false);
    for (const name of shades.flat()) {
      expect([name, shadeCounts.get(`${name}|standard`) > 0]).toEqual([name, true]);
    }
    // Equal weights pending the owner's q270: each shade within 40% of a fair share.
    const fair = total / shades.length;
    for (const names of shades) {
      expect(count(names)).toBeGreaterThan(fair * 0.6);
      expect(count(names)).toBeLessThan(fair * 1.4);
    }
  });

  it('never rolls Wild Bay as a birth shade of bay: it comes only from the A+ allele (Equoria-jjeol)', () => {
    expect(shadeRollCounts.get('Wild Bay') ?? 0).toBe(0);
    expect(shadeCounts.get('Wild Bay|standard')).toBeGreaterThan(0);
  });

  it('gives Wild Bay the founder weights every other bay breed has (Equoria-jjeol)', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.268,
      'A/a': 0.3663,
      'A/A': 0.2178,
      'A/At': 0.036,
      'At/At': 0.01,
      'At/a': 0.096,
      'A+/A': 0.0022,
      'A+/a': 0.0037,
    });
  });

  it('gives new Saddlebreds the base color shares of the coverage table (Equoria-jjeol)', () => {
    const total = 500000;
    const rng = seededRng(20261224);
    const counts = {};
    for (let i = 0; i < total; i++) {
      const base = getBaseColor(generateGenotype(profile, rng));
      counts[base] = (counts[base] ?? 0) + 1;
    }
    // family: [founder share, tolerance], both as fractions of all new horses.
    const expected = {
      chestnut: [0.34, 0.003],
      bay: [0.409266, 0.003],
      wildBay: [0.003894, 0.00045],
      sealBrown: [0.06996, 0.0015],
      black: [0.17688, 0.003],
    };
    expect(Object.keys(counts).sort()).toEqual(Object.keys(expected).sort());
    for (const [family, [share, tolerance]] of Object.entries(expected)) {
      expect([family, Math.abs(counts[family] / total - share) <= tolerance]).toEqual([family, true]);
    }
  });
});

describe('American Saddlebred shade weights (Equoria-de7ts, owner ruling q296)', () => {
  // Owner ruling 2026-10-29 (q296): every Saddlebred color rolls all its shades
  // equally, Buckskin, the Champagnes and the Cream Champagnes included.
  // Q-DESK-1098 B (2026-12-24, Equoria-jjeol) takes Wild Bay out of the Bay table, so Bay is equal again.
  const { profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Saddlebred.txt');

  it.each(Object.entries(profile.shadeBias))('gives every %s shade the same weight', (colorName, weights) => {
    expect(new Set(Object.values(weights)).size).toBe(1);
  });

  it('gives the six bays one equal weight and Wild Bay no birth shade', () => {
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.167,
      standard: 0.167,
      dark: 0.167,
      blood: 0.167,
      copper: 0.167,
      honey: 0.167,
    });
  });

  it('splits plain bay in six equal parts of 10,000 even steps, with no Wild Bay', () => {
    const steps = 10000;
    const counts = {};
    for (let i = 0; i < steps; i++) {
      const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a' };
      const { colorName } = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / steps);
      counts[colorName] = (counts[colorName] ?? 0) + 1;
    }
    expect(counts).toEqual({
      'Golden Bay': 1667,
      'Standard Bay': 1666,
      'Mahogany Bay': 1667,
      'Blood Bay': 1667,
      'Copper Bay': 1666,
      'Honey Bay': 1667,
    });
  });

  it('rolls the six Palomino shades, each a 1/6 share (owner rulings q321 and 2026-12-15)', () => {
    expect(profile.shadeBias.Palomino).toEqual({
      light: 0.167,
      golden: 0.167,
      classic: 0.167,
      dark: 0.167,
      chocolate: 0.167,
      isabella: 0.167,
    });
    const rng = seededRng(20261030);
    const genotype = { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/n' };
    const counts = new Map();
    const total = 50000;
    for (let i = 0; i < total; i++) {
      const { colorName, shade } = calculateBreedPhenotype(genotype, profile, rng);
      expect(shade).toBe('standard');
      counts.set(colorName, (counts.get(colorName) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual([
      'Chocolate Palomino',
      'Classic Palomino',
      'Dark Palomino',
      'Golden Palomino',
      'Isabella Palomino',
      'Light Palomino',
    ]);
    for (const count of counts.values()) {
      expect(count / total).toBeGreaterThan(1 / 6 - 0.01);
      expect(count / total).toBeLessThan(1 / 6 + 0.01);
    }
  });

  it('rolls every Buckskin shade about equally often', () => {
    const rng = seededRng(20261029);
    const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/n' };
    const counts = new Map();
    const total = 30000;
    for (let i = 0; i < total; i++) {
      const { colorName, shade } = calculateBreedPhenotype(genotype, profile, rng);
      expect(shade).toBe('standard');
      counts.set(colorName, (counts.get(colorName) ?? 0) + 1);
    }
    // burnished, cream, golden and (2026-12-15) copper as the owner's names (Equoria-7woyj)
    expect([...counts.keys()].sort()).toEqual([
      'Buttermilk Buckskin',
      'Classic Buckskin',
      'Copper Buckskin',
      'Golden Buckskin',
    ]);
    const fair = total / 4;
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(fair * 0.9);
      expect(count).toBeLessThan(fair * 1.1);
    }
  });
});

describe('shade roll (Equoria-de7ts)', () => {
  it('rolls the shade of any breed by its weights (owner ruling q277)', () => {
    const profile = { shadeBias: { Chestnut: { light: 0.5, golden: 0.5 } } };
    const genotype = { E_Extension: 'e/e', A_Agouti: 'A/a' };
    // Equoria-7woyj: the rolled shade picks the owner's name (light, golden).
    expect(calculateBreedPhenotype(genotype, profile, () => 0).colorName).toBe('Light Chestnut');
    expect(calculateBreedPhenotype(genotype, profile, () => 0.99).colorName).toBe('Golden Chestnut');
  });

  it('picks the shade from the roll, by weight', () => {
    const shadeBias = { Bay: { dark: 0.5, wild: 0.5 } };
    const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a' };
    expect(calculatePhenotype(genotype, shadeBias, () => 0).colorName).toBe('Mahogany Bay');
    expect(calculatePhenotype(genotype, shadeBias, () => 0.99).colorName).toBe('Wild Bay');
  });
});

describe('calculatePhenotype — seal names (Equoria-de7ts)', () => {
  it('names seal brown with double cream Seal Perlino', () => {
    const genotype = { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'Cr/Cr' };
    expect(calculatePhenotype(genotype).colorName).toBe('Seal Perlino');
  });

  it('still names bay with double cream Perlino and seal brown alone Standard Seal Brown', () => {
    expect(calculatePhenotype({ E_Extension: 'E/e', A_Agouti: 'A/At', Cr_Cream: 'Cr/Cr' }).colorName).toBe('Perlino');
    expect(calculatePhenotype({ E_Extension: 'E/e', A_Agouti: 'At/At' }).colorName).toBe('Standard Seal Brown');
  });
});
// throwaway: run by name for Equoria-lvdh1
