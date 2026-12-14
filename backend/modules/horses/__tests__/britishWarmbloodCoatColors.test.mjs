/**
 * British Warmblood: documented Tobiano and one-copy Cream (Equoria-rxu6b, Q-DESK-681 A), from Dot's color audit.
 * Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Tobiano (TO_Tobiano) and Cream (Cr_Cream) each locked to one genotype
 * (to/to, n/n), so neither could roll; no Smoky Black Tobiano.
 * Evidence: the studbook's approved stallion list names WH 330 Volatis Defiant, a Group II Tobiano; the WBS-UK graded
 * stallion Myspires High Profile is Smoky Black Tobiano, reported with one copy each of Cream and Tobiano.
 * New contract: each is known only from one or a few registered horses, so each is a very rare roll of 1 in 200
 * founders (Q-DESK-681 A; Cream follows the Q-DESK-693 single-Cream precedent): TO/to 0.005 and n/Cr 0.005. No double
 * copy, Splash, Frame, Sabino, Roan, Champagne, Silver, dominant white or national percentage is inferred (Q-DESK-683 and
 * 684 research is open). Smoky Black Tobiano is reachable when both rare rolls meet on a black horse.
 * Cream palomino and buckskin follow from the single Cream locus and carry the same 1 in 200 share.
 *
 * Each tolerance is at least 5 standard deviations of the sampling error of its stream (400000 rolls, sd 0.011 points
 * at 0.5 per cent). Drives the real generator and color engine with the real seed profile and a fixed seed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'British Warmblood.txt');
const rolls = 400000;

describe('British Warmblood Tobiano and single Cream (Equoria-rxu6b)', () => {
  let profile;
  const counts = new Map();
  let tobianoHorses = 0;
  let creamNames = 0;
  let offList = 0;
  let notCreamCarrier = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'British Warmblood.txt'));
    const rng = seededRng(20261217);
    const bump = key => counts.set(key, (counts.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(`tobiano:${genotype.TO_Tobiano}`);
      bump(`cream:${genotype.Cr_Cream}`);
      if (phenotype.hasTobiano) {
        tobianoHorses++;
      }
      if (/Palomino|Buckskin|Smoky/.test(phenotype.colorName)) {
        creamNames++;
        if (genotype.Cr_Cream !== 'n/Cr') {
          notCreamCarrier++;
        }
      }
      if (phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash || phenotype.isRoan) {
        bump('otherWhite');
      }
    }
  }, 120000);

  const share = count => (count / rolls) * 100;

  it('stores the new lists and weights exactly', () => {
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.995, 'TO/to': 0.005 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
  });

  it('rolls only genotypes the seed lists, never a double copy', () => {
    expect(offList).toBe(0);
    expect(counts.get('tobiano:TO/TO') ?? 0).toBe(0);
    expect(counts.get('cream:Cr/Cr') ?? 0).toBe(0);
  });

  it('rolls Tobiano on 1 in 200 horses (was none)', () => {
    expect(Math.abs(share(counts.get('tobiano:TO/to') ?? 0) - 0.5)).toBeLessThan(0.06);
    expect(Math.abs(share(tobianoHorses) - 0.5)).toBeLessThan(0.06);
  });

  it('rolls one-copy Cream on 1 in 200 horses (was none)', () => {
    expect(Math.abs(share(counts.get('cream:n/Cr') ?? 0) - 0.5)).toBeLessThan(0.06);
  });

  it('shows a Cream color (palomino, buckskin, smoky) only on a one-copy carrier', () => {
    expect(creamNames).toBeGreaterThan(0);
    expect(notCreamCarrier).toBe(0);
  });

  it('adds no Splash, Frame, Sabino or Roan', () => {
    expect(counts.get('otherWhite') ?? 0).toBe(0);
    for (const locus of [
      'SW_SplashWhite',
      'O_FrameOvero',
      'SB1_Sabino1',
      'Rn_Roan',
      'Ch_Champagne',
      'Z_Silver',
      'W_DominantWhite',
    ]) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
  });

  it('names the documented Smoky Black Tobiano appearance on a black horse with one Cream and one Tobiano copy', () => {
    const genotype = {
      ...generateGenotype(profile, () => 0.5),
      E_Extension: 'E/e',
      A_Agouti: 'a/a',
      G_Gray: 'g/g',
      Cr_Cream: 'n/Cr',
      TO_Tobiano: 'TO/to',
    };
    const phenotype = calculateBreedPhenotype(genotype, profile, seededRng(1));
    expect(phenotype.colorName).toBe('Smoky Black');
    expect(phenotype.hasTobiano).toBe(true);
  });

  it('leaves the plain coat weights and white markings alone', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.085, 'G/G': 0.015 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
  });
});
