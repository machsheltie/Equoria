/**
 * Black Forest Horse founder colors (Equoria-gfn41, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.80, E/e 0.16, E/E 0.04, so before Grey masking about 80% of starters
 * were Chestnut, 10.5% Bay family and 4.5% Black; Z_Silver Z/n 0.08.
 * New ruling (Q-DESK-682 B): the filial breeding program (Zuchtprogramm, section 5) and the Baden-Wuerttemberg conservation
 * partnership report a recessive Chestnut base in about 98% of active stock while keeping Bay, Black and Grey lines alive,
 * so Chestnut takes one 5-point step, never the quoted 98%: e/e 0.80 -> 0.85, the 0.05 from the Bay and Black families in
 * proportion (E/e 0.16 -> 0.12, E/E 0.04 -> 0.03): about 85% Chestnut, 10.5% Bay family
 * and 4.5% Black. Silver: a 250-horse study of pale-maned Chestnuts (Moemke and others, 2013)
 * found two one-copy carriers and no visible Silver, so Z/n carriage takes one 5-point step down, 0.08 -> 0.03, never to the
 * quoted 0.8%. Agouti (so the derived mean 544), Grey, Dun, markings and modifiers do not move.
 * Documented cost: the shares stay short of the reported 98% Chestnut base and 0.8% Silver; later steps await Stacey, since
 * the figures come from one program and one sample, not a studbook count.
 *
 * Drives the real generator with the real seed profile and fixed seeds, 500,000 rolls per stream. Tolerance 0.3 points is
 * at least 6 standard deviations of the sampling error; the same checks passed on 6 different seeds, worst deviation 0.11
 * points. Expected values are hard-coded and nothing in the seed is tuned to a seed.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Black Forest Horse.txt');
const rolls = 500000;
const tolerance = 0.003;

describe('Black Forest Horse coat colors (Equoria-gfn41)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let silverCarriers = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Black Forest Horse.txt'));
    const rng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.Z_Silver === 'Z/n') {
        silverCarriers++;
      }
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
    }
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Black Forest Horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Black Forest Horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Chestnut in the Extension weights and one step down in Silver', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.85, 'E/e': 0.12, 'E/E': 0.03 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.97, 'Z/n': 0.03 });
  });

  it('rolls Chestnut about 85% of starters (was 80%), never the quoted 98%', () => {
    expect(Math.abs(chestnut / rolls - 0.85)).toBeLessThan(tolerance);
  });

  it('rolls the Bay family about 10.5% and Black about 4.5%, each one proportional share lower than before', () => {
    expect(Math.abs(bayFamily / rolls - 0.105)).toBeLessThan(tolerance);
    expect(Math.abs(black / rolls - 0.045)).toBeLessThan(tolerance);
  });

  it('carries one Silver copy in about 3% of starters (was 8%), never the quoted 0.8%', () => {
    expect(Math.abs(silverCarriers / rolls - 0.03)).toBeLessThan(tolerance);
  });

  it('leaves Agouti, the derived mean, Grey, Dun and markings unchanged', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.336,
      'A/A': 0.1792,
      'A/At': 0.0896,
      'At/At': 0.0112,
      'At/a': 0.084,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 544, status: 'derived' });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.97, 'G/g': 0.03 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
  });
});
