/**
 * Altai coat colors (Equoria-skfch, from Dot's color audit; odds are game estimates, never shown to
 * players). Old contract: leopard complex lp/lp 0.55, LP/lp 0.35, LP/LP 0.10, so 45 per cent
 * carried LP and about 40 per cent of the whole breed showed a leopard-family coat name. New
 * contract: lp/lp 0.85, LP/lp 0.13, LP/LP 0.02, so 15 per cent carry LP and about 13 per cent show a
 * leopard-family name (the field sampling reports 10.5 per cent leopard-type spotted and the FAO
 * calls it occasional; the weights are calibrated to that evidence, not copied from one sample).
 *
 * Classified in this order, as shares of the whole breed (Gray hides everything under it):
 *   Gray 11            G/g 0.095 plus G/G 0.015
 *   Leopard coats 13.35  carriers 0.15 of the breed that are not Gray (0.15 x 0.89)
 *   Roan 3.8           Rn/rn 0.05 of the rest (shown over the base coats; the measured 100k share is
 *                      a little lower, so the tolerance is 0.35)
 *   Dun family 8.6     Bay Dun, Red Dun and Grulla (D carriers on the rest)
 * One-copy Sabino 1 stays at 5 per cent. The other pattern, dilution and white loci are unchanged and
 * stay single-genotype (no Tobiano, Frame, Splash, Cream, Silver or Champagne). The unconfirmed
 * points in the audit (a dedicated large-patch pinto route, the Cream/Seal Brown question and the
 * leopard sub-pattern mix) are owner questions, not data here.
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
const rolls = 100000;
const dunNames = ['Bay Dun', 'Red Dun', 'Grulla'];

describe('Altai coat colors (Equoria-skfch)', () => {
  let profile;
  let gray = 0;
  let leopard = 0;
  let roan = 0;
  let dun = 0;
  let sabino = 0;
  let lpHomozygous = 0;
  let lpCarriers = 0;
  let offList = 0;
  const unexpected = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Altai.txt'));
    const rng = seededRng(20261214);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.LP_LeopardComplex !== 'lp/lp') {
        lpCarriers++;
      }
      if (genotype.LP_LeopardComplex === 'LP/LP') {
        lpHomozygous++;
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
      if (phenotype.isGrey) {
        gray++;
      } else if (phenotype.isAppaloosa) {
        leopard++;
      } else if (phenotype.isRoan) {
        roan++;
      } else if (dunNames.includes(phenotype.colorName)) {
        dun++;
      }
    }
  });

  const points = count => (count / rolls) * 100;

  it('shows a leopard-family coat on about 13.35 of every 100 horses (old contract: about 40)', () => {
    // one standard deviation of a 13 per cent share over 100,000 rolls is about 0.11 points
    expect(Math.abs(points(leopard) - 13.35)).toBeLessThan(0.4);
    expect(Math.abs(points(lpCarriers) - 15)).toBeLessThan(0.5);
    expect(Math.abs(points(lpHomozygous) - 2)).toBeLessThan(0.3);
  });

  it('keeps Gray at 11, roan near 3.8, the dun family near 8.6 and one-copy Sabino at 5', () => {
    expect(Math.abs(points(gray) - 11)).toBeLessThan(0.4);
    expect(Math.abs(points(roan) - 3.8)).toBeLessThan(0.35);
    expect(Math.abs(points(dun) - 8.6)).toBeLessThan(0.5);
    expect(Math.abs(points(sabino) - 5)).toBeLessThan(0.4);
  });

  it('rolls no white, brindle, Tobiano, Frame or Splash coat and no genotype outside the list', () => {
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: the new leopard weights and no added pinto or cream route', () => {
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.85, 'LP/lp': 0.13, 'LP/LP': 0.02 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1);
  });
});
