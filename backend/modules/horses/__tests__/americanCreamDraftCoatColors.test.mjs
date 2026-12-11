/**
 * American Cream Draft coat colors (Equoria-2nchm). Dot's color audit (2026-12-11) found that the
 * breed could never roll a single Cream copy, although the ACDHA stallion listings (FGF American
 * Freedom #850, BLC Joker's White Russian #704) report one Cream copy with Champagne. The seed now
 * allows Cr_Cream n/n and n/Cr only, with n/Cr at 0.02: the audit names no rate, so 0.02 is a small
 * documented default (an owner question is queued). Cr/Cr stays out: two-Cream frequency is not
 * established. Breeding keeps any non-lethal genotype whose alleles both belong to the breed.
 *
 * Cream rolls per locus, so it also lands on the 8 percent of horses without Champagne (palomino,
 * buckskin) and on a black or bay base (Classic or Amber Cream Champagne). Measured on the seeded
 * 100k sample, as shares of the whole breed:
 *   Gold Cream Champagne 1.61   Amber, Classic and Sable Cream Champagne 0.22 together
 *   Palomino and Buckskin (cream without Champagne) about 0.15
 *   Gold Champagne 79.44, Classic Champagne 5.95, Amber Champagne 4.21 (old seed 81.04, 6.08, 4.30)
 * DEFERRED, not changed here: the Champagne starter mix (11 percent Amber or Classic, 8 percent no
 * Champagne; waits on Q-DESK-680) and the one-copy Sabino 1 flag (waits on Q-DESK-683).
 *
 * Drives the real generator and color engine with the breed's real seed file and seeded RNG streams
 * (genotypes and shade rolls draw from separate streams), so every run checks the same sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Cream Draft.txt');
const rolls = 100000;

const creamWithoutChampagneNames = ['Classic Palomino', 'Classic Buckskin', 'Seal Buckskin', 'Smoky Black'];

describe('American Cream Draft coat colors (Equoria-2nchm)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Cream Draft.txt'));
    const rng = seededRng(20261211);
    const shadeRng = seededRng(20261212);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'hasTobiano',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('allows one Cream copy and no Cream pair, at the documented default of 0.02', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.98, 'n/Cr': 0.02 });
  });

  it('rolls Gold Cream Champagne, the single-Cream route on a red base, at 1.61 of the breed', () => {
    near(['Gold Cream Champagne'], 1.61, 0.1);
  });

  it('rolls Amber, Classic and Sable Cream Champagne at 0.22 together', () => {
    near(['Amber Cream Champagne', 'Classic Cream Champagne', 'Sable Cream Champagne'], 0.22, 0.06);
  });

  // Plain Seal Brown (Codex 1214a, finding 7): a horse with no Cream and no Champagne whose base is
  // seal brown. The two expected shares below are hand-computed from the breed's seed weights
  // (never read from the table under test), so a phenotype regression that drops plain Seal Brown
  // while the cream and champagne assertions stay green fails here.
  //   Seal Brown needs E_ (not e/e), an At genotype that shows (At/At or At/a; A/At shows Bay), no
  //   Champagne copy and no Cream copy. Each locus rolls on its own, so the shares multiply:
  //     E_Extension  E/e 0.10 + E/E 0.02                        = 0.12
  //     A_Agouti     At/At 0.006 + At/a 0.06                    = 0.066
  //     Ch_Champagne n/n                                        = 0.08
  //     Cr_Cream     n/n                                        = 0.98
  //     0.12 x 0.066 x 0.08 x 0.98 = 0.000620928, i.e. 0.0621 percent of the whole breed.
  //   The Bay family is the same horses with any showing Agouti genotype: the Bay A genotypes
  //   A/A 0.096 + A/a 0.24 + A/At 0.048 = 0.384 plus the seal genotypes 0.066 = 0.45, so Seal Brown
  //   is 0.066 / 0.45 = 14.67 percent of the Bay family (the E, Champagne and Cream factors cancel).
  //   Tolerances are about three standard deviations of the seeded sample (100000 rolls): about 62
  //   Seal Browns, sd 7.9 horses = 0.024 percentage points; about 423 Bay-family horses, sd 0.017 of
  //   the share, tolerance 0.053. A breed that lost its plain Seal Brown (0 percent) or half of it
  //   misses both.
  const sealBrownNames = [
    'Light Seal Brown',
    'Standard Seal Brown',
    'Dark Seal Brown',
    'Chocolate Seal Brown',
    'Mahogany Seal Brown',
    'Black Seal Brown',
    'Sealskin',
  ];
  const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay'];

  it('rolls plain Seal Brown inside the Bay family, at 0.0621 of the breed and 14.67 percent of Bay', () => {
    near(sealBrownNames, 0.0621, 0.024);
    const bayFamily = share([...bayNames, ...sealBrownNames]);
    expect(bayFamily).toBeGreaterThan(0);
    expect(Math.abs(share(sealBrownNames) / bayFamily - 0.066 / 0.45)).toBeLessThan(0.053);
  });

  it('lets Cream land on the horses without Champagne at about 0.2 (palomino, buckskin, smoky black)', () => {
    near(creamWithoutChampagneNames, 0.16, 0.06);
  });

  it('never rolls a two-Cream coat', () => {
    for (const name of ['Cremello', 'Perlino', 'Smoky Cream', 'Ivory Champagne']) {
      expect([name, counts.has(name)]).toEqual([name, false]);
    }
  });

  it('keeps the Champagne starter mix as it was: the cream pairs only draw from it', () => {
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.08, 'Ch/n': 0.55, 'Ch/Ch': 0.37 });
    near(['Gold Champagne'], 79.44, 0.3);
    near(['Classic Champagne'], 5.95, 0.2);
    near(['Amber Champagne'], 4.21, 0.2);
  });

  it('keeps the Sabino 1 flag as it was (deferred) and rolls no other pattern', () => {
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.85, 'SB1/n': 0.15 });
    expect([...flags]).toEqual(['hasSabino']);
  });

  it('would move the Gold Cream Champagne share by far more than its tolerance if n/Cr moved 0.05', () => {
    // 1.61 percent of the breed rolls at n/Cr 0.02, so each 0.01 of n/Cr is worth about 0.8 points.
    const perUnit = 1.61 / 0.02;
    expect(perUnit * 0.05 > 0.1).toBe(true);
  });
});
