/**
 * Abyssinian coat colors (Equoria-8tm3u). Owner ruling 2026-12-10 (chat), verbatim: "Abyssinians- all chestnut, bay,
 * black, seal shades. All palomino, buckskin shades. All gray shades. Yes to nd2. Smoky black, smoky cream, cremello,
 * perlino, seal perlino, wild perlino, sealskin. Anything else does not belong in Abyssinian." Q-DESK-648 A (Seal
 * Buckskin and Wild Buckskin follow from the list), Q-DESK-649 A (about 1 in 12 carries cream, 1 in 14 is seal based,
 * 1 in 30 is wild bay), Q-DESK-650 B (Sabino and Rabicano out; ordinary shading stays). Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed before this bead): no cream, no wild bay allele, Dun nd1/nd1, nd1/nd2 and nd2/nd2, Roan Rn/rn
 * 4 per cent, Sabino SB1/n 3 per cent, Rabicano 5 per cent, shade tables of three shades per family and Red/Blue Roan
 * shades. New contract: the owner's allowed list below.
 *
 * Whole-breed targets (hard-coded): cream carriers n/Cr 7.83 + Cr/Cr 0.50 = 8.33 (1 in 12); seal based
 * 0.72 x (At/At 0.0096 + At/a 0.0896) = 7.1424 (1 in 14); wild bay base 0.72 x A+ pairs 0.0463 = 3.3336 (1 in 30);
 * gray 13 (g/g 0.87). Breeding keeps any non-lethal genotype whose alleles belong to the breed, so two carriers can
 * foal Cr/Cr, A+/A+ or G/G.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Owner ruling 2026-12-23 (Equoria-r8khw, chat; authorises changing this test), her words: "irl abyssinisns come in
 * roan and dun. fix it". Old contract (the 2026-12-10 list): Dun nd2/nd2 only and Roan rn/rn only, so no dun or roan
 * color and no roan shade. New contract: Dun D/D, D/nd2 and nd2/nd2 (still no nd1) and Roan Rn/rn, and the 21 dun
 * and roan colors of her paintings roll as well. Her words give no odds, so these are game estimates (hard-coded):
 * dun D/D 0.5 + D/nd2 9.5 = 10 (1 in 10); roan Rn/rn 5 (1 in 20).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Abyssinian.txt');
const rolls = 200000;

// The owner's list, every shade of each family by its owner name (gray names are any gray).
const allowedNames = [
  // Chestnut (5 shades; dark is Dark or Liver Chestnut)
  'Standard Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  // Bay (every shade; Wild Bay comes from the wild bay allele)
  'Standard Bay',
  'Mahogany Bay',
  'Golden Bay',
  'Blood Bay',
  'Copper Bay',
  'Honey Bay',
  'Wild Bay',
  // Black
  'Nonfading Black',
  'Fading Black',
  // Seal Brown (7 shades)
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
  // Palomino (6 names) and Buckskin (4 names), with Seal and Wild Buckskin (Q-DESK-648 A)
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Seal Buckskin',
  'Wild Buckskin',
  // Double cream and smoky
  'Smoky Black',
  'Smoky Cream',
  'Cremello',
  'Perlino',
  'Seal Perlino',
  'Wild Perlino',
  // Dun (Equoria-r8khw): her 11 dun paintings
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Dunskin',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Dunalino',
  'Cremello Dun',
  'Perlino Dun',
  'Smoky Grulla',
  'Smoky Cream Dun',
  // Roan (Equoria-r8khw): her 10 roan paintings
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Seal Brown Roan',
  'Buckskin Roan',
  'Palomino Roan',
  'Perlino Roan',
  'Bay Dun Roan',
  'Red Dun Roan',
  'Grulla Roan',
].sort();

describe('Abyssinian coat colors (Equoria-8tm3u)', () => {
  let profile;
  const names = new Map();
  const loci = new Map();
  let offList = 0;
  let sealBased = 0;
  let wildBayBase = 0;
  let grayHorses = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Abyssinian.txt'));
    const rng = seededRng(20261217);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const locus of ['Cr_Cream', 'D_Dun', 'Rn_Roan', 'SB1_Sabino1']) {
        bump(loci, `${locus}:${genotype[locus]}`);
      }
      const base = calculatePhenotype({ E_Extension: genotype.E_Extension, A_Agouti: genotype.A_Agouti }).colorName;
      if (base === 'Standard Seal Brown') {
        sealBased++;
      }
      if (base === 'Wild Bay') {
        wildBayBase++;
      }
      if (phenotype.isGrey) {
        grayHorses++;
      } else {
        bump(names, phenotype.colorName);
      }
    }
  }, 120000);

  const share = count => (count / rolls) * 100;

  it('parses the Abyssinian seed and rolls only genotypes it lists', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/A',
      'A+/a',
    ]);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/D', 'D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.booleanModifiersPrevalence.rabicano).toBe(0);
    expect(offList).toBe(0);
  });

  it('rolls dun and roan, but never nd1 or sabino (Equoria-r8khw)', () => {
    expect([...loci.keys()].filter(k => /^(D_Dun|Rn_Roan|SB1_Sabino1):/.test(k)).sort()).toEqual([
      'D_Dun:D/D',
      'D_Dun:D/nd2',
      'D_Dun:nd2/nd2',
      'Rn_Roan:Rn/rn',
      'Rn_Roan:rn/rn',
      'SB1_Sabino1:n/n',
    ]);
  });

  it('is dun in about 1 in 10 and roan in about 1 in 20 (Equoria-r8khw)', () => {
    expect(Math.abs(share(loci.get('D_Dun:D/D')) - 0.5)).toBeLessThan(0.1);
    expect(Math.abs(share(loci.get('D_Dun:D/D') + loci.get('D_Dun:D/nd2')) - 10)).toBeLessThan(0.3);
    expect(Math.abs(share(loci.get('Rn_Roan:Rn/rn')) - 5)).toBeLessThan(0.3);
  });

  it('rolls exactly the owner list (no other color, and every listed one)', () => {
    expect([...names.keys()].sort()).toEqual(allowedNames);
    for (const name of allowedNames) {
      expect([name, names.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('carries cream in about 1 in 12 (Q-DESK-649 A)', () => {
    expect(Math.abs(share(loci.get('Cr_Cream:n/Cr')) - 7.83)).toBeLessThan(0.3);
    expect(Math.abs(share(loci.get('Cr_Cream:Cr/Cr')) - 0.5)).toBeLessThan(0.15);
  });

  it('is seal based in about 1 in 14 and wild bay based in about 1 in 30 (Q-DESK-649 A)', () => {
    expect(Math.abs(share(sealBased) - 7.1424)).toBeLessThan(0.3);
    expect(Math.abs(share(wildBayBase) - 3.3336)).toBeLessThan(0.3);
  });

  it('keeps gray at 13 of 100 horses as before', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.87, 'G/g': 0.11, 'G/G': 0.02 });
    expect(Math.abs(share(grayHorses) - 13)).toBeLessThan(0.3);
  });

  it('stores the owner-list weights exactly', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2656,
      'A/a': 0.3584,
      'A/A': 0.1537,
      'A/At': 0.0768,
      'At/At': 0.0096,
      'At/a': 0.0896,
      'A+/A+': 0.002,
      'A+/A': 0.012,
      'A+/a': 0.0323,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.9167, 'n/Cr': 0.0783, 'Cr/Cr': 0.005 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/D': 0.005, 'D/nd2': 0.095, 'nd2/nd2': 0.9 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 522, status: 'derived' });
  });

  it('lists every shade of each family, with a shade list for each dun and roan color', () => {
    const keys = family => Object.keys(profile.shadeBias[family]).sort();
    expect(keys('Chestnut')).toEqual(['dark', 'golden', 'light', 'medium', 'standard']);
    expect(keys('Bay')).toEqual(['blood', 'copper', 'dark', 'honey', 'light', 'standard']);
    expect(keys('Black')).toEqual(['faded', 'standard']);
    expect(keys('Seal Brown')).toEqual(['black', 'chocolate', 'dark', 'light', 'mahogany', 'standard']);
    expect(keys('Palomino')).toEqual(['chocolate', 'classic', 'dark', 'golden', 'isabella', 'light']);
    expect(keys('Buckskin')).toEqual(['copper', 'cream', 'golden', 'standard']);
    // Old contract: no roan shade at all. New (Equoria-r8khw): each of the 21 dun and roan colors has its shades.
    const duns = ['Grulla', 'Red Dun', 'Bay Dun', 'Dunalino', 'Cremello Dun', 'Smoky Grulla', 'Smoky Cream Dun'];
    const moreDuns = ['Dunskin', 'Perlino Dun', 'Seal Dun', 'Seal Brown Dunskin'];
    const roans = ['Red Roan', 'Blue Roan', 'Red Dun Roan', 'Palomino Roan', 'Grulla Roan', 'Bay Dun Roan'];
    const moreRoans = ['Bay Roan', 'Buckskin Roan', 'Perlino Roan', 'Seal Brown Roan'];
    for (const color of [...duns, ...moreDuns, ...roans, ...moreRoans]) {
      expect([color, Object.keys(profile.shadeBias[color] ?? {}).length >= 3]).toEqual([color, true]);
    }
    expect(keys('Grulla')).toEqual(['dark', 'light', 'mouse', 'slate', 'standard']);
  });
});
