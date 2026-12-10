/**
 * Abaga coat colors (owner ruling 2026-12-10, in chat, Equoria-5okvg).
 *
 * "Abaga horses come only in the colors the real breed has." A new Abaga is:
 *   - Nonfading Black   95.3%  (the breed's signature jet black)
 *   - Fading Black       2.1%  (rusty black with reddish-brown tips)
 *   - Seal Brown         2.6%  (near-black, lighter muzzle; any of the seven
 *                               Seal Brown shades, each equally likely)
 * and nothing else: no chestnut, bay, dilution, dun, grey, roan, white or pinto.
 *
 * Old contract: the breed rolled the full range (chestnut, bay, black, creams,
 * duns, grey, roan, tobiano, sabino) from broad allele weights.
 *
 * Drives the real generator and color engine with the breed's real seed file
 * profile and a seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Abaga.txt');
const rolls = 100000;

const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];

describe('Abaga coat colors (Equoria-5okvg)', () => {
  let profile;
  const counts = new Map();
  const shades = new Set();
  const phenotypeFlags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Abaga.txt'));
    const rng = seededRng(20261210);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      shades.add(phenotype.shade);
      for (const flag of [
        'isGrey',
        'isRoan',
        'isAppaloosa',
        'isWhite',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          phenotypeFlags.add(flag);
        }
      }
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;

  it('rolls only Nonfading Black, Fading Black and the seven Seal Brown shades', () => {
    expect([...counts.keys()].sort()).toEqual(['Fading Black', 'Nonfading Black', ...sealBrownNames].sort());
  });

  it('never rolls a pattern, grey, roan or white, and every shade is folded into the name', () => {
    expect([...phenotypeFlags]).toEqual([]);
    expect([...shades]).toEqual(['standard']);
  });

  // 100,000 seeded rolls: one standard deviation is about 0.0005 (Nonfading) to
  // 0.0005 (Seal Brown), so 0.003 is several deviations of room, and the sample
  // is fixed by the seed anyway.
  it('rolls Nonfading Black about 95.3% of the time', () => {
    expect(Math.abs(share(['Nonfading Black']) - 0.953)).toBeLessThan(0.003);
  });

  it('rolls Fading Black about 2.1% of the time', () => {
    expect(Math.abs(share(['Fading Black']) - 0.021)).toBeLessThan(0.003);
  });

  it('rolls Seal Brown about 2.6% of the time, in all seven shades about equally', () => {
    expect(Math.abs(share(sealBrownNames) - 0.026)).toBeLessThan(0.003);
    const sealTotal = sealBrownNames.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0);
    const fair = sealTotal / sealBrownNames.length;
    for (const name of sealBrownNames) {
      expect([name, counts.get(name) > fair * 0.6 && counts.get(name) < fair * 1.4]).toEqual([name, true]);
    }
  });

  it('keeps the seed file to the real breed: extension, agouti and every locus fixed to what the colors need', () => {
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['At/At', 'At/a', 'a/a']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'A_Agouti') {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Black', 'Seal Brown']);
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['black', 'chocolate', 'dark', 'light', 'mahogany', 'sealskin', 'standard'].sort(),
    );
    expect(new Set(Object.values(profile.shadeBias['Seal Brown'])).size).toBe(1);
  });
});
