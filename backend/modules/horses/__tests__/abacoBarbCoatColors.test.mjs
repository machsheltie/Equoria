/**
 * Abaco Barb coat colors (Equoria-oodgh, corrected by Equoria-7r4v7). The Abaco Spanish Colonial
 * Horse is an Equoria RECONSTRUCTION: the few photographed survivors cannot establish historic
 * frequencies, so the targets are game estimates, never observations and never shown to players.
 * As shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Bay 53.58       Standard 26.25, Golden 4.82, Blood 6.43, Copper 4.82, Mahogany 8.57, Honey 2.68
 *   Chestnut 3.42   Light 30, Standard 40, Dark (with Liver) 30 percent of the chestnuts
 *   Roan 11%        Bay Roan and Red Roan (the Arkwild herd records name two Strawberry Roans)
 *   Pinto 32%       the bead's "Splash White" group
 * Old contract (Equoria-oodgh): bay only, so Bay 57 and every roan a Bay Roan. New contract
 * (Dot's audit, owner-requested): Hadar is a documented Chestnut, so e/e 0.06 adds a plain chestnut
 * and a Red Roan; the records give no frequencies, so 6 percent is a small documented default.
 * The categories are classified in the order pinto flag, roan, then the plain base coat; the seed
 * file solves its loci in the same order (sabino SB1/n 0.32, roan Rn/rn 11 / 68 = 0.1618 of the
 * horses the pinto flag leaves, then the E and A loci).
 *
 * KNOWN COSTS (documented deviations): splash white is not added to any breed yet (the splash-carrier
 * census pins the count, pending Q-DESK-665), so the whole white-pattern group is carried by sabino,
 * the nearest supported pattern; the audit calls that a stand-in and it stays until the owner rules.
 * Wild Bay has no shade weight (no sourced low black-point evidence).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs (one stream for the genotypes, its own for the phenotype rolls), so every run checks the same
 * reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Abaco Barb.txt');
const rolls = 100000;

const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 4% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.96;

describe('Abaco Barb coat colors (Equoria-oodgh, Equoria-7r4v7)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // pinto and roan
  const flagCounts = { tobiano: 0, frame: 0, sabino: 0, splash: 0 };
  const flags = new Set();
  const roanNames = new Map();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Abaco Barb.txt'));
    const rng = seededRng(20261211);
    const shadeRng = seededRng(20261212);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const [key, flag] of [
        ['tobiano', 'hasTobiano'],
        ['frame', 'hasFrameOvero'],
        ['sabino', 'hasSabino'],
        ['splash', 'hasSplash'],
      ]) {
        if (phenotype[flag]) {
          flagCounts[key]++;
        }
      }
      for (const flag of ['isAppaloosa', 'isWhite', 'isBrindle', 'isGrey']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const name = phenotype.colorName;
      if (phenotype.hasTobiano || phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash) {
        bump(categories, 'pinto');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
        bump(roanNames, name);
      } else {
        bump(counts, name);
      }
    }
  });

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls pinto 32 and roan 11 of all horses', () => {
    // the sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck
    expect(Math.abs(category('pinto') - 32)).toBeLessThan(0.3);
    expect(Math.abs(category('roan') - 11)).toBeLessThan(0.3);
  });

  it('builds the pinto group from sabino alone (no splash, tobiano or frame overo)', () => {
    expect(flagCounts.sabino).toBe(Math.round(category('pinto') * (rolls / 100)));
    expect(flagCounts.tobiano + flagCounts.frame + flagCounts.splash).toBe(0);
  });

  it('rolls the plain bay coats at 53.58 of all horses and the plain chestnuts at 3.42', () => {
    nearTarget([...bayNames, ...sealBrownNames], 53.58, 0.4);
    nearTarget(sealBrownNames, 53.58 * (1 - bayKept), 0.4);
    nearTarget(chestnutNames, 3.42, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 26.25 * bayKept, 0.4);
    nearTarget(['Golden Bay'], 4.82 * bayKept, 0.25);
    nearTarget(['Blood Bay'], 6.43 * bayKept, 0.25);
    nearTarget(['Copper Bay'], 4.82 * bayKept, 0.25);
    nearTarget(['Mahogany Bay'], 8.57 * bayKept, 0.3);
    nearTarget(['Honey Bay'], 2.68 * bayKept, 0.2);
  });

  it('rolls each chestnut shade at its share of the chestnuts (Dark counts with Liver)', () => {
    nearTarget(['Light Chestnut'], 3.42 * 0.3, 0.1);
    nearTarget(['Red Chestnut'], 3.42 * 0.4, 0.1);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 3.42 * 0.3, 0.1);
  });

  it('rolls both Bay Roan and Red Roan inside the 11 percent roan group', () => {
    const roans = [...roanNames.values()].reduce((sum, n) => sum + n, 0);
    expect((roanNames.get('Red Roan') ?? 0) / roans).toBeGreaterThan(0.04);
    expect((roanNames.get('Red Roan') ?? 0) / roans).toBeLessThan(0.09);
    expect(roanNames.get('Bay Roan') / roans).toBeGreaterThan(0.85);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only bay and chestnut coats outside the pinto and roan groups, never white, brindle, gray or leopard, and no genotype outside the starting list', () => {
    expect(
      [...counts.keys()].filter(name => ![...bayNames, ...sealBrownNames, ...chestnutNames].includes(name)),
    ).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.SB1_Sabino1.sort()).toEqual(['SB1/n', 'n/n']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.06, 'E/e': 0.3, 'E/E': 0.64 });
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
