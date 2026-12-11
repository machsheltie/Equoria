/**
 * Ardennais (French Trait Ardennais) coat colors after Dot's color audit (Equoria-xcqmw).
 *
 * Old contract: a routine single-cream draw of 3% (n/Cr 0.03), which gave Palomino, Buckskin and Smoky
 * Black coats to about one horse in thirty-five. New contract: cream is a rare documented exception only
 * (n/Cr 0.002; the historical extract lists about 0.14% Isabelle, Palomino or Creme, and Dot gave no exact
 * rate, so 0.2% is a game default). Everything else is unchanged and pinned here at the shares the seed
 * file produced on the seeded run, so a single weight moved by 0.05 fails:
 *   Bay 47.85 (Standard 16.97, Mahogany 12.74, Golden 12.75, Seal Brown shades 5.38 together)   Chestnut 22.12   Black 4.30
 *   Grey 6.94 (progressive grey, kept apart from Blue Roan)    Roan: Bay 11.92 (Seal Brown Roan 1.35 of it), Red 5.65, Blue 1.04
 *   Cream coats 0.18 (Palomino, Buckskin, Smoky Black, and cream roans)
 * The Grey and Roan weights are held for an owner ruling (Q-DESK-682) and are not changed here. A small
 * solid Black share stays. No dun, pinto, leopard or other overlay among starting horses. Breeding keeps
 * any non-lethal genotype whose alleles belong to the breed; this test covers starting horses only.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a seeded RNG.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Ardennais.txt');
const rolls = 100000;

const sealNames = [
  'Black Seal Brown',
  'Light Seal Brown',
  'Mahogany Seal Brown',
  'Dark Seal Brown',
  'Sealskin',
  'Standard Seal Brown',
  'Chocolate Seal Brown',
];
// Seal Brown (the At allele, Q-DESK-672) counts inside the bay family, as in the other breeds' tests.
const bayNames = ['Standard Bay', 'Mahogany Bay', 'Golden Bay', ...sealNames];
const chestnutNames = ['Red Chestnut', 'Dark Chestnut', 'Light Chestnut', 'Liver Chestnut'];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Ardennais coat colors (Equoria-xcqmw)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Ardennais.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const creamNames = () => [...counts.keys()].filter(name => /Buckskin|Palomino|Smoky/.test(name));
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls cream only as a rare exception: all cream coats together stay near 0.18 percent, not 3', () => {
    near(creamNames(), 0.18, 0.1);
    expect(share(creamNames())).toBeLessThan(0.005);
    expect(profile.alleleWeights.Cr_Cream['n/Cr']).toBeLessThanOrEqual(0.005);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
  });

  it('rolls the families at their shares: bay 47.85, chestnut 22.12, black 4.30, grey 6.94', () => {
    near(bayNames, 47.85, 0.3);
    near(chestnutNames, 22.12, 0.3);
    near(blackNames, 4.3, 0.2);
    near(grayNames(), 6.94, 0.25);
  });

  it('keeps a small solid Black allowance, and keeps Blue Roan apart from progressive Grey', () => {
    expect(share(blackNames)).toBeGreaterThan(0.03);
    expect(share(['Blue Roan'])).toBeGreaterThan(0.005);
    near(['Blue Roan'], 1.04, 0.12);
    expect(grayNames().some(name => name.includes('Roan'))).toBe(false);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
  });

  it('rolls the roans at their shares: Bay Roan 11.92 (with Seal Brown Roan), Red Roan 5.65', () => {
    near(['Bay Roan', 'Seal Brown Roan'], 11.92, 0.3);
    near(['Bay Roan'], 10.57, 0.3);
    near(['Red Roan'], 5.65, 0.2);
  });

  it('rolls each bay shade near its share of the whole breed', () => {
    near(['Standard Bay'], 16.97, 0.3);
    near(['Mahogany Bay'], 12.74, 0.3);
    near(['Golden Bay'], 12.75, 0.3);
    near(sealNames, 5.38, 0.25);
  });

  it('rolls the chestnut and black shades near their shares', () => {
    near(['Red Chestnut'], 7.85, 0.3);
    near(['Dark Chestnut', 'Liver Chestnut'], 8.17, 0.3);
    near(['Light Chestnut'], 6.11, 0.3);
    near(['Nonfading Black'], 2.16, 0.12);
    near(['Fading Black'], 2.14, 0.12);
  });

  it('rolls no pattern or overlay flags (no dun, pinto, leopard or white)', () => {
    expect([...flags]).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).not.toContain('D/D');
    expect(profile.allowedAlleles.D_Dun).not.toContain('D/nd1');
    expect(profile.allowedAlleles.D_Dun).not.toContain('D/nd2');
  });
});
