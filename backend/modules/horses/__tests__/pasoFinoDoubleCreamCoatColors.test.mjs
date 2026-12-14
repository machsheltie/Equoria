/**
 * Paso Fino rare double Cream (Equoria-egmvc, Q-DESK-681 A). Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Cr_Cream n/n 0.9, n/Cr 0.1, no double Cream, so Cremello, Perlino and the
 * other double-Cream coats could not roll as founders.
 * Evidence: PFHA documents both appearances in its color chart and a named pure Puerto Rican Cremello stallion is a
 * registered purebred, so the gene is known and the breed has these colors. That is an occurrence, not a frequency.
 * New contract: double Cream (Cr/Cr) is a very rare founder roll, about 1 in 200 (0.005), taken from n/n alone
 * (0.9 -> 0.895); single Cream stays 0.1. Whole-breed double Cream 0.5 per cent of starting horses.
 * Not changed here: Dun, Frame, Sabino 1, Tobiano, Roan, Grey, Silver, Champagne, white markings, Agouti.
 * Each tolerance is at least 4 standard deviations of the sampling error of its own seeded stream (Cream locus only:
 * 400000 rolls, standard deviation of the rare share 0.011 points against a 0.06 tolerance).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Paso Fino.txt');
const creamRolls = 400000;
const fullRolls = 150000;
const doubleCreamNames = ['Cremello', 'Perlino', 'Smoky Cream', 'Seal Perlino', 'Silver Perlino', 'Silver Smoky Cream'];

describe('Paso Fino rare double Cream (Equoria-egmvc)', () => {
  let profile;
  let parsedName;
  const creamCounts = new Map();
  const names = new Map();
  let offList = 0;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Paso Fino.txt');
    profile = parsed.profile;
    parsedName = parsed.name;
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

    const creamOnly = {
      ...profile,
      allowedAlleles: { Cr_Cream: profile.allowedAlleles.Cr_Cream },
      alleleWeights: { Cr_Cream: profile.alleleWeights.Cr_Cream },
    };
    let rng = seededRng(20261741);
    for (let i = 0; i < creamRolls; i++) {
      bump(creamCounts, generateGenotype(creamOnly, rng).Cr_Cream);
    }

    rng = seededRng(20261742);
    for (let i = 0; i < fullRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(names, calculateBreedPhenotype(genotype, profile, rng).colorName);
    }
  }, 120000);

  const creamShare = key => ((creamCounts.get(key) ?? 0) / creamRolls) * 100;
  const nameShare = list => (list.reduce((sum, key) => sum + (names.get(key) ?? 0), 0) / fullRolls) * 100;

  it('parses the Paso Fino seed and rolls only genotypes it lists', () => {
    expect(parsedName).toBe('Paso Fino');
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(offList).toBe(0);
  });

  it('stores the Cream weights exactly and leaves the other colors as they were', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.895, 'n/Cr': 0.1, 'Cr/Cr': 0.005 });
    expect(Object.values(profile.alleleWeights.Cr_Cream).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1042, 'nd1/nd2': 0.1563, 'nd2/nd2': 0.7395 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.87, 'G/g': 0.13 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.98, 'Rn/rn': 0.02 });
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
  });

  it('rolls the Cream genotypes at their weights, double Cream about 1 in 200', () => {
    expect(Math.abs(creamShare('n/n') - 89.5)).toBeLessThan(0.2);
    expect(Math.abs(creamShare('n/Cr') - 10)).toBeLessThan(0.2);
    expect(Math.abs(creamShare('Cr/Cr') - 0.5)).toBeLessThan(0.06);
    expect(creamShare('Cr/Cr')).toBeGreaterThan(0);
  });

  it('shows Cremello and Perlino as named coats, at no more than the 0.5 per cent of double Cream', () => {
    expect(names.get('Cremello') ?? 0).toBeGreaterThan(0);
    expect(names.get('Perlino') ?? 0).toBeGreaterThan(0);
    // Double Cream hidden under Grey is not named, so the named share sits below 0.5 per cent.
    expect(nameShare(doubleCreamNames)).toBeLessThan(0.5 + 0.12);
    expect(nameShare(doubleCreamNames)).toBeGreaterThan(0.25);
  });

  it('documented cost: single Cream stays 0.1 and no gene gains a frequency from color-permissive rules', () => {
    expect(profile.alleleWeights.Cr_Cream['n/Cr']).toBe(0.1);
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.96, 'O/n': 0.04 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
    expect(profile.markingBias.face).toEqual({ none: 0.22, star: 0.22, strip: 0.16, blaze: 0.22, snip: 0.18 });
  });
});
