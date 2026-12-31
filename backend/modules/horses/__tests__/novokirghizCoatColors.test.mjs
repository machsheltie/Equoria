/**
 * Novokirghiz: rare Buckskin (Equoria-1joja, Q-DESK-781 A). Targets are game estimates, never shown to players.
 *
 * Old contract: Cream locked to n/n, so the breed could never be born Buckskin although its Soviet manual lists
 * bulanaya (bay lightened to golden or sandy, black points), which the game calls Buckskin.
 * New contract (Q-DESK-781 A; rate follows Q-DESK-681 A and the Q-DESK-693 single-Cream precedent): one Cream copy
 * (n/Cr) on 1 in 200 founders, never a double copy. Buckskin follows on a bay base; the same single copy turns a
 * chestnut founder Palomino and a black founder Smoky Black; the owner approved that side effect (Q-DESK-785 A,
 * 2026-12-14: "Novokirghiz cream at 1 in 200 is fine as built; the very few Palomino and Smoky Black horses it also
 * makes are all right"). The same copy makes a Seal Brown founder Seal Buckskin, and with one Dun copy Seal Brown
 * Dunskin. Every other locus and the plain coat weights are unchanged.
 *
 * Tolerance is at least 5 standard deviations of the sampling error (400000 rolls, sd 0.011 points at 0.5 per cent).
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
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
import {
  isDoubleCreamName,
  namedBreedPhenotype,
  namesWithTwoCreams,
  noteWrongCreamName,
  sampledWithin,
} from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Novokirghiz.txt');
const rolls = 400000;

describe('Novokirghiz rare Buckskin (Equoria-1joja)', () => {
  let profile;
  const counts = new Map();
  let creamNames = 0;
  let notCreamCarrier = 0;
  let offList = 0;
  const wrongCreamNames = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Novokirghiz.txt'));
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
      bump(`cream:${genotype.Cr_Cream}`);
      if (/Buckskin/.test(phenotype.colorName)) {
        bump('buckskin');
      }
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      if (/Palomino|Buckskin|Smoky|Cremello|Perlino/.test(phenotype.colorName)) {
        creamNames++;
        if (genotype.Cr_Cream !== (isDoubleCreamName(phenotype.colorName) ? 'Cr/Cr' : 'n/Cr')) {
          notCreamCarrier++;
        }
      }
    }
  }, 120000);

  const share = count => (count / rolls) * 100;

  it('stores the new list and weights exactly', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
  });

  it('rolls only genotypes the seed lists', () => {
    expect(offList).toBe(0);
  });

  it('rolls one-copy Cream on 4 in 1,000 horses and two copies on 1 in 1,000 (was 5 in 1,000 with one)', () => {
    expect(Math.abs(share(counts.get('cream:n/Cr') ?? 0) - 0.4)).toBeLessThan(0.06);
    expect(Math.abs(share(counts.get('cream:Cr/Cr') ?? 0) - 0.1)).toBeLessThan(sampledWithin(0.1, rolls));
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Cremello Dun',
      'Perlino',
      'Perlino Dun',
      'Perlino Roan',
      'Seal Perlino',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Wild Perlino',
    ]);
  });

  it('can be born Buckskin (was impossible), as a share of the Cream carriers', () => {
    expect(counts.get('buckskin') ?? 0).toBeGreaterThan(0);
    // Bay family is about 52.5 per cent before 20 per cent Grey: expect roughly 0.4 x 0.525 x 0.8 of founders.
    expect(Math.abs(share(counts.get('buckskin') ?? 0) - 0.168)).toBeLessThan(0.08);
  });

  it('shows a Cream color (palomino, buckskin, smoky) only on a one-copy carrier, and a name of two Creams only on two copies', () => {
    expect(creamNames).toBeGreaterThan(0);
    expect(notCreamCarrier).toBe(0);
  });

  it('names a bay horse with one Cream copy Buckskin', () => {
    const genotype = {
      ...generateGenotype(profile, () => 0.5),
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      G_Gray: 'g/g',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Cr_Cream: 'n/Cr',
    };
    const phenotype = namedBreedPhenotype(genotype, profile, seededRng(1));
    expect(phenotype.colorName).toMatch(/Buckskin/);
  });

  it('names every modifier on the Seal Brown base by its own name', () => {
    const seal = {
      ...generateGenotype(profile, () => 0.5),
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      G_Gray: 'g/g',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Cr_Cream: 'n/n',
    };
    const nameOf = changes => namedBreedPhenotype({ ...seal, ...changes }, profile, seededRng(1)).colorName;
    expect(nameOf({ Rn_Roan: 'Rn/rn' })).toBe('Seal Brown Roan');
    expect(nameOf({ D_Dun: 'D/nd1' })).toBe('Seal Dun');
    expect(nameOf({ Cr_Cream: 'n/Cr' })).toBe('Seal Buckskin');
    expect(nameOf({ Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' })).toBe('Seal Brown Dunskin');
  });

  it('gives Palomino and Buckskin their own shade sets and pins Smoky Black to its one ruled shade', () => {
    // Owner ruling Q-DESK-804..810 (2026-12-15, memory equoria-coat-shade-names-rulings-1215): Smoky Black has one
    // shade, Standard. Old contract (Equoria-1joja): Smoky Black had more than one shade. Pinned to the real key.
    for (const color of ['Palomino', 'Buckskin']) {
      expect(Object.keys(profile.shadeBias[color]).length).toBeGreaterThan(1);
    }
    expect(Object.keys(profile.shadeBias['Smoky Black'])).toEqual(['standard']);
  });

  it('adds no other white, dilution or dun change and leaves the plain coat weights alone', () => {
    for (const locus of [
      'Z_Silver',
      'Ch_Champagne',
      'TO_Tobiano',
      'SW_SplashWhite',
      'O_FrameOvero',
      'SB1_Sabino1',
      'W_DominantWhite',
    ]) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.alleleWeights.G_Gray['g/g'] + profile.alleleWeights.G_Gray['G/g']).toBeCloseTo(1, 6);
    expect(profile.alleleWeights.D_Dun['D/nd1']).toBe(0.03);
  });
});
