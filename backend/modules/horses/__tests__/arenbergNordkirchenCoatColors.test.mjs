/**
 * Arenberg-Nordkirchen founder colors (Equoria-pkflz, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.32, E/e 0.42, E/E 0.26 (32% Chestnut, 46.24% Bay family, 21.76%
 * Black before masking) and independent Grey 15% (g/g 0.85, G/g 0.13, G/G 0.02).
 * New ruling (Q-DESK-682 B): the German conservation society (GEH) names Bay and Dark Bay as the typical colors and
 * describes Chestnut and Grey as less frequent. The research shows Chestnut and Grey too common and Bay too rare, so
 * each of Chestnut and Grey takes one 5-point step down, never a quoted number. Chestnut 32% -> 27%: the 0.05 goes to
 * the bay-capable base in proportion (E/e 0.45, E/E 0.28), so the Bay family reaches 49.64% and Black 23.36% before
 * masking. Grey 15% -> 10% (g/g 0.90, G/g 0.087, G/G 0.013). Agouti (so Dark Bay and the derived mean 545), Dun, shades,
 * modifiers and markings do not move.
 * Documented cost: Black also gains about 1.6 points because it shares the bay-capable base with Bay; the research
 * says nothing about Black, so it is not banned and not separately steered. The shares stay modest steps from the
 * description of Bay and Dark Bay as the characteristic colors; later steps await Stacey. Dun, Cream and Pinto
 * stay off: the cited ancestry (Dulmen, Welsh, riding ponies) does not establish them in this population.
 *
 * Drives the real generator with the real seed profile and fixed seeds, 500,000 rolls per stream, one stream for the
 * Extension and Agouti families and one for Grey. Tolerance 0.3 points is about 4 standard deviations of the sampling
 * error; the same checks passed on 8 different seeds. Expected values are hard-coded.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Arenberg-Nordkirchen.txt');
const rolls = 500000;
const tolerance = 0.003;

describe('Arenberg-Nordkirchen coat colors (Equoria-pkflz)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let grey = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Arenberg-Nordkirchen.txt'));
    const baseRng = seededRng(20261301);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, baseRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
    }
    const greyRng = seededRng(20261302);
    for (let i = 0; i < rolls; i++) {
      if (generateGenotype(profile, greyRng).G_Gray !== 'g/g') {
        grey++;
      }
    }
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Arenberg-Nordkirchen, and only listed genotypes roll', () => {
    expect(breedName).toBe('Arenberg-Nordkirchen');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in the Extension and Grey weights', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.27, 'E/e': 0.45, 'E/E': 0.28 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.087, 'G/G': 0.013 });
    for (const locus of ['E_Extension', 'G_Gray']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('rolls Chestnut about 27% of starters (was 32%)', () => {
    expect(Math.abs(chestnut / rolls - 0.27)).toBeLessThan(tolerance);
  });

  it('rolls the Bay family about 49.64% (was 46.24%) and Black about 23.36% (was 21.76%)', () => {
    expect(Math.abs(bayFamily / rolls - 0.4964)).toBeLessThan(tolerance);
    expect(Math.abs(black / rolls - 0.2336)).toBeLessThan(tolerance);
  });

  it('rolls Grey about 10% of starters (was 15%)', () => {
    expect(Math.abs(grey / rolls - 0.1)).toBeLessThan(tolerance);
  });

  it('leaves Agouti (Dark Bay), the derived mean, Dun, Cream, modifiers and markings unchanged', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.32,
      'A/a': 0.336,
      'A/A': 0.1664,
      'A/At': 0.0832,
      'At/At': 0.0104,
      'At/a': 0.084,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 545, status: 'derived' });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.12, pangare: 0.1, rabicano: 0.05 });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.26, strip: 0.18, blaze: 0.12, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
  });
});
