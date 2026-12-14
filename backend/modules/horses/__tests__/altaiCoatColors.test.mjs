/**
 * Altai coat colors (Equoria-skfch, from Dot's color audit; odds are game estimates, never shown to
 * players). Old contract: leopard complex lp/lp 0.55, LP/lp 0.35, LP/LP 0.10, so 45 per cent carried
 * LP and about 40 of every 100 horses showed a leopard-family coat name. New contract (Q-DESK-682 B,
 * one fixed 5-point step, never to a quoted number): visible leopard-family names go from about 40 to
 * about 35 of 100 because the research (FAO "occasional", a newer sample of 10.5 per cent) shows
 * leopard is too common. lp/lp 0.6062, LP/lp 0.3063, LP/LP 0.0875: the 5 points come out of the
 * leopard share and go to the other families in proportion; the one-copy to two-copy ratio stays 7 to 2.
 * The new number is a step toward the evidence, not the evidence figure; Altai stays above it.
 *
 * Classified in this order, as shares of the whole breed (Gray hides everything under it). Every
 * expected value below is a constant worked out from the seed weights, not read from the seed:
 *   Gray 11.00          G/g 0.095 plus G/G 0.015
 *   Leopard 35.05       carriers 0.3938 of the breed that are not Gray (0.3938 x 0.89)
 *   Roan 2.70           Rn/rn 0.05 of the rest (0.89 x 0.6062 x 0.05)
 *   Dun family 6.15     Bay Dun, Red Dun, Grulla and Seal Dun: D/D, D/nd1 or D/nd2 (0.12) on the rest
 *                       that is neither Gray, leopard nor roan (0.89 x 0.6062 x 0.95 x 0.12)
 *   One-copy Sabino 1   5.00
 * Each family is checked on its own seeded stream; the rolls give every tolerance at least 4 standard
 * deviations of sampling error (leopard needs the most: 450,000 rolls for 0.3 points). Documented
 * cost: the audit's large-patch pinto gap (Q-DESK-676), the Cream/Seal Brown question (Q-DESK-677)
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

const points = (count, rolls) => (count / rolls) * 100;

describe('Altai coat colors (Equoria-skfch)', () => {
  let parsed;
  let profile;

  beforeAll(() => {
    parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Altai.txt');
    ({ profile } = parsed);
  });

  const roll = (seed, rolls, tally) => {
    const rng = seededRng(seed);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      tally(genotype, calculateBreedPhenotype(genotype, profile, rng));
    }
  };

  it('is the Altai seed file', () => {
    expect(parsed.name).toBe('Altai');
  });

  it('shows a leopard-family coat on 35.05 of every 100 horses (old contract: about 40)', () => {
    let leopard = 0;
    let carriers = 0;
    let homozygous = 0;
    const rolls = 450000;
    roll(20261217, rolls, (genotype, phenotype) => {
      if (genotype.LP_LeopardComplex !== 'lp/lp') {
        carriers++;
      }
      if (genotype.LP_LeopardComplex === 'LP/LP') {
        homozygous++;
      }
      if (!phenotype.isGrey && phenotype.isAppaloosa) {
        leopard++;
      }
    });
    expect(Math.abs(points(leopard, rolls) - 35.05)).toBeLessThan(tolerance);
    expect(Math.abs(points(carriers, rolls) - 39.38)).toBeLessThan(tolerance);
    expect(Math.abs(points(homozygous, rolls) - 8.75)).toBeLessThan(0.2);
  }, 90000);

  it('keeps Gray at 11', () => {
    let gray = 0;
    const rolls = 200000;
    roll(7001, rolls, (genotype, phenotype) => {
      if (phenotype.isGrey) {
        gray++;
      }
    });
    expect(Math.abs(points(gray, rolls) - 11)).toBeLessThan(tolerance);
  }, 60000);

  it('keeps roan at 2.70', () => {
    let roan = 0;
    const rolls = 100000;
    roll(31337, rolls, (genotype, phenotype) => {
      if (!phenotype.isGrey && !phenotype.isAppaloosa && phenotype.isRoan) {
        roan++;
      }
    });
    expect(Math.abs(points(roan, rolls) - 2.7)).toBeLessThan(tolerance);
  }, 60000);

  it('keeps the dun family (Bay Dun, Red Dun, Grulla, Seal Dun) at 6.15', () => {
    let dun = 0;
    const rolls = 150000;
    roll(424242, rolls, (genotype, phenotype) => {
      if (!phenotype.isGrey && !phenotype.isAppaloosa && !phenotype.isRoan && dunNames.includes(phenotype.colorName)) {
        dun++;
      }
    });
    expect(Math.abs(points(dun, rolls) - 6.15)).toBeLessThan(tolerance);
  }, 60000);

  it('keeps one-copy Sabino 1 at 5, and rolls no white, brindle, Tobiano, Frame or Splash coat or off-list genotype', () => {
    let sabino = 0;
    let offList = 0;
    const unexpected = new Set();
    const rolls = 100000;
    roll(98765, rolls, (genotype, phenotype) => {
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (phenotype.hasSabino) {
        sabino++;
      }
      if (
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSplash
      ) {
        unexpected.add(phenotype.colorName);
      }
    });
    expect(Math.abs(points(sabino, rolls) - 5)).toBeLessThan(tolerance);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  }, 60000);

  it('keeps the seed file honest: the stepped leopard weights and no added pinto or cream route', () => {
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.6062, 'LP/lp': 0.3063, 'LP/LP': 0.0875 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1);
  });
});
