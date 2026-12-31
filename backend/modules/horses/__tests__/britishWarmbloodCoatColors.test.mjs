/**
 * British Warmblood: one-copy Cream (Equoria-rxu6b, Q-DESK-681 A), from Dot's color audit; Tobiano removed
 * (Equoria-0tncf, Q-DESK-760: pure-breed evidence only).
 * Targets are game estimates, never shown to players.
 *
 * Owner ruling Q-DESK-760 changed this contract: the Tobiano roll (TO/to 0.005, new contract of Equoria-rxu6b) is
 * gone, because its only support was a ZfdP-designated stallion approved by WBS-UK and no pure British Warmblood
 * Tobiano was shown. Tobiano is locked at to/to again; the single Cream roll below is unchanged.
 *
 * Old contract (seed before Equoria-rxu6b): Tobiano (TO_Tobiano) and Cream (Cr_Cream) each locked to one genotype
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
import { namesWithTwoCreams, sampledWithin } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'British Warmblood.txt');
const rolls = 400000;

describe('British Warmblood single Cream, no Tobiano (Equoria-rxu6b, Equoria-0tncf)', () => {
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
      if (/Palomino|Buckskin|Smoky(?! Cream)/.test(phenotype.colorName)) {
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
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1.0 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
  });

  it('rolls only genotypes the seed lists, never a Tobiano copy', () => {
    expect(offList).toBe(0);
    expect(counts.get('tobiano:TO/TO') ?? 0).toBe(0);
    expect(counts.get('tobiano:TO/to') ?? 0).toBe(0);
  });

  it('rolls no Tobiano horse at all (Q-DESK-760)', () => {
    expect(counts.get('tobiano:to/to')).toBe(rolls);
    expect(tobianoHorses).toBe(0);
  });

  it('rolls one-copy Cream on 4 in 1,000 horses and two copies on 1 in 1,000 (was 5 in 1,000 with one)', () => {
    expect(Math.abs(share(counts.get('cream:n/Cr') ?? 0) - 0.4)).toBeLessThan(0.06);
    expect(Math.abs(share(counts.get('cream:Cr/Cr') ?? 0) - 0.1)).toBeLessThan(sampledWithin(0.1, rolls));
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino']);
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

  it('names Smoky Black on a black horse with one Cream copy, and no Tobiano', () => {
    const genotype = {
      ...generateGenotype(profile, () => 0.5),
      E_Extension: 'E/e',
      A_Agouti: 'a/a',
      G_Gray: 'g/g',
      Cr_Cream: 'n/Cr',
    };
    const phenotype = calculateBreedPhenotype(genotype, profile, seededRng(1));
    expect(phenotype.colorName).toBe('Smoky Black');
    expect(phenotype.hasTobiano).toBe(false);
  });

  it('leaves the plain coat weights and white markings alone', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.085, 'G/G': 0.015 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
  });
});
