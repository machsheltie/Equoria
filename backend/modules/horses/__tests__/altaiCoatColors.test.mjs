/**
 * Altai coat colors (Equoria-skfch, from Dot's color audit; odds are game estimates, never shown to
 * players). Old contract: leopard complex lp/lp 0.55, LP/lp 0.35, LP/LP 0.10, so 45 per cent carried
 * LP and about 40 of every 100 horses showed a leopard-family coat name. New contract (Q-DESK-682 B,
 * one fixed 5-point step, never to a quoted number): visible leopard-family names go from about 40 to
 * about 35.6 of 100 because the research (FAO "occasional", a newer sample of 10.5 per cent) shows
 * leopard is too common. lp/lp 0.6, LP/lp 0.3111, LP/LP 0.0889: the points come out of the
 * leopard share and go to the other families in proportion; the lp/lp genotype moves exactly 5 points
 * and the visible leopard share 4.45; the one-copy to two-copy ratio stays about 3.5 to 1.
 * The new number is a step toward the evidence, not the evidence figure; Altai stays above it.
 *
 * Classified in this order, as shares of the whole breed (Gray hides everything under it). Every
 * expected value below is a constant worked out from the seed weights, not read from the seed:
 *   Gray 11.00          G/g 0.095 plus G/G 0.015
 *   Leopard 35.60       carriers 0.4 of the breed that are not Gray (0.4 x 0.89 = 35.60)
 *   Roan 2.67           Rn/rn 0.05 of the rest (0.89 x 0.6 x 0.05 = 2.67)
 *   Dun family 6.09     Bay Dun, Red Dun, Grulla and Seal Dun: D/D, D/nd1 or D/nd2 (0.12) on the rest
 *                       that is neither Gray, leopard nor roan (0.89 x 0.6 x 0.95 x 0.12 = 6.0876)
 *   One-copy Sabino 1   5.00
 * Seal Brown Roan (0.1846) and Seal Dun (0.4208) are pinned by their own names on a stream with Gray and
 * leopard off and a seal base on (E_ with At/At or At/a): 0.89 x 0.6 x 0.72 x 0.096 = 3.6910 of the breed,
 * times Rn/rn 0.05 for the roan and times dun 0.12 x not roan 0.95 for the dun; tolerance 0.02 points.
 * Cream is n/n only here, so Seal Buckskin and Seal Brown Dunskin cannot occur (checked absent).
 * Whole-breed families share one seeded stream of 410,000 rolls (leopard needs the most: 4 standard
 * deviations of sampling error at 0.3 points); the seal stream is 60,000 rolls. The file runs in about
 * 40 seconds. Seed sweep of the whole-breed stream (scratch, not committed), worst deviation as a share of
 * its tolerance: seeds 20261217, 1, 2, 3, 4, 5 gave at most 54 per cent (homozygous LP/LP at seed 4,
 * 0.108 of 0.2); leopard at most 29, Gray 29, dun 23, Sabino 24, roan 13.
 * Documented cost: the audit's large-patch pinto gap (Q-DESK-676), the Cream/Seal Brown question (Q-DESK-677)
 * and the leopard sub-pattern mix (Q-DESK-678) are owner questions and nothing here changes them; the
 * leopard share also still sits above the sampled 10.5 per cent because only one step is allowed.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Altai.txt');
const dunNames = ['Bay Dun', 'Red Dun', 'Grulla', 'Seal Dun'];
const tolerance = 0.3;
const mainRolls = 410000;
const mainSeed = 20261217;
const sealRolls = 60000;
const sealSeed = 5150;

const points = (count, rolls) => (count / rolls) * 100;

// Seal Brown is E_ (E/E 0.28, E/e 0.44) with At/At 0.01 or At/a 0.086 (A/At is Bay: A is dominant).
// The seal stream holds Gray off (g/g), leopard off (lp/lp) and E_ on; At/At and At/a keep their ratio.
// Its hand-worked share of the whole breed: 0.89 x 0.6 x 0.72 x 0.096 = 3.6910 per cent.
// Seal Brown Roan 0.1846 = that x Rn/rn 0.05 (a dun roan is named Seal Brown Roan too).
// Seal Dun 0.4208 = that x dun 0.12 x not roan 0.95. Cream is n/n only, so no Seal Buckskin or Dunskin.
const sealRoanPoints = 0.1846;
const sealDunPoints = 0.4208;
const sealPointsOfBreed = 3.691;
const sealTolerance = 0.02;

describe('Altai coat colors (Equoria-skfch)', () => {
  let parsed;
  let profile;
  const main = { leopard: 0, homozygous: 0, gray: 0, roan: 0, dun: 0, sabino: 0, offList: 0, unexpected: new Set() };
  const seal = { counts: new Map() };

  const roll = (rollProfile, seed, rolls, tally) => {
    const rng = seededRng(seed);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(rollProfile, rng);
      tally(genotype, calculateBreedPhenotype(genotype, rollProfile, rng));
    }
  };

  beforeAll(() => {
    parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Altai.txt');
    ({ profile } = parsed);
    // One stream gives every whole-breed family: Gray, leopard, roan, dun family and Sabino 1.
    roll(profile, mainSeed, mainRolls, (genotype, phenotype) => {
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          main.offList++;
        }
      }
      if (genotype.LP_LeopardComplex === 'LP/LP') {
        main.homozygous++;
      }
      if (phenotype.isGrey) {
        main.gray++;
      } else if (phenotype.isAppaloosa) {
        main.leopard++;
      } else if (phenotype.isRoan) {
        main.roan++;
      } else if (dunNames.includes(phenotype.colorName)) {
        main.dun++;
      }
      if (phenotype.hasSabino) {
        main.sabino++;
      }
      if (
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSplash
      ) {
        main.unexpected.add(phenotype.colorName);
      }
    });
    // Seal Brown stream: loci forced to the seal base with Gray and leopard off, names counted as is.
    const forced = JSON.parse(JSON.stringify(profile));
    Object.assign(forced.alleleWeights, {
      G_Gray: { 'g/g': 1 },
      LP_LeopardComplex: { 'lp/lp': 1 },
      E_Extension: { 'E/e': 0.44, 'E/E': 0.28 },
      A_Agouti: { 'At/At': 0.01, 'At/a': 0.086 },
    });
    roll(forced, sealSeed, sealRolls, (genotype, phenotype) => {
      seal.counts.set(phenotype.colorName, (seal.counts.get(phenotype.colorName) ?? 0) + 1);
    });
  }, 80000);

  it('is the Altai seed file', () => {
    expect(parsed.name).toBe('Altai');
  });

  it('shows a leopard-family coat on 35.60 of every 100 horses (old contract: about 40)', () => {
    expect(Math.abs(points(main.leopard, mainRolls) - 35.6)).toBeLessThan(tolerance);
    expect(Math.abs(points(main.homozygous, mainRolls) - 8.89)).toBeLessThan(0.2);
  });

  it('moves the visible leopard share and every leopard genotype by at most 5 points from the old contract (Q-DESK-682 B)', () => {
    // Old contract constants, hard-coded: lp/lp 0.55, LP/lp 0.35, LP/LP 0.10 and Gray 0.11 of the breed.
    const oldWeights = { 'lp/lp': 0.55, 'LP/lp': 0.35, 'LP/LP': 0.1 };
    const oldVisible = (oldWeights['LP/lp'] + oldWeights['LP/LP']) * 0.89 * 100;
    const weights = profile.alleleWeights.LP_LeopardComplex;
    const notGray = 1 - profile.alleleWeights.G_Gray['G/g'] - profile.alleleWeights.G_Gray['G/G'];
    const newVisible = (weights['LP/lp'] + weights['LP/LP']) * notGray * 100;
    expect(notGray).toBeCloseTo(0.89, 10);
    expect(oldVisible - newVisible).toBeGreaterThan(0);
    expect(oldVisible - newVisible).toBeLessThanOrEqual(5);
    for (const genotype of Object.keys(oldWeights)) {
      expect(Math.abs(weights[genotype] - oldWeights[genotype]) * 100).toBeLessThanOrEqual(5 + 1e-9);
    }
    expect(weights['lp/lp'] + weights['LP/lp'] + weights['LP/LP']).toBeCloseTo(1, 10);
  });

  it('keeps Gray at 11', () => {
    expect(Math.abs(points(main.gray, mainRolls) - 11)).toBeLessThan(tolerance);
  });

  it('keeps roan at 2.67', () => {
    expect(Math.abs(points(main.roan, mainRolls) - 2.67)).toBeLessThan(tolerance);
  });

  it('keeps the dun family (Bay Dun, Red Dun, Grulla, Seal Dun) at 6.09', () => {
    expect(Math.abs(points(main.dun, mainRolls) - 6.09)).toBeLessThan(tolerance);
  });

  it('keeps one-copy Sabino 1 at 5, and rolls no white, brindle, Tobiano, Frame or Splash coat or off-list genotype', () => {
    expect(Math.abs(points(main.sabino, mainRolls) - 5)).toBeLessThan(tolerance);
    expect([...main.unexpected]).toEqual([]);
    expect(main.offList).toBe(0);
  });

  it('rolls Seal Brown Roan at 0.1846 and Seal Dun at 0.4208 of every 100 horses, each by its own name', () => {
    const ofBreed = name => (points(seal.counts.get(name) ?? 0, sealRolls) * sealPointsOfBreed) / 100;
    expect(Math.abs(ofBreed('Seal Brown Roan') - sealRoanPoints)).toBeLessThan(sealTolerance);
    expect(Math.abs(ofBreed('Seal Dun') - sealDunPoints)).toBeLessThan(sealTolerance);
  });

  it('rolls only seal brown coats on the forced seal base: no Bay Dun, Grulla, Red Dun, Seal Buckskin or Dunskin', () => {
    const names = [...seal.counts.keys()];
    for (const other of [
      'Bay Dun',
      'Red Dun',
      'Grulla',
      'Bay Roan',
      'Red Roan',
      'Blue Roan',
      'Seal Buckskin',
      'Seal Brown Dunskin',
    ]) {
      expect(names).not.toContain(other);
    }
    expect(names).toContain('Seal Brown Roan');
    expect(names).toContain('Seal Dun');
  });

  it('keeps the seed file honest: the stepped leopard weights and no added pinto or cream route', () => {
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.6, 'LP/lp': 0.3111, 'LP/LP': 0.0889 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1);
  });
});
