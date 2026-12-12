/**
 * Mallorquín horse coat colors (Equoria-ztm0n). The bead's targets, as shares of the whole
 * generated breed:
 *   Black 100%  Nonfading 77, Fading 23
 * Old contract (before this bead): bay, seal brown, chestnut and nd1 dun carriers rolled. New contract: black only.
 * Wild Bay has no shade (no low black-point evidence) and never rolls. The odds are the bead's
 * game estimates, never shown to players.
 * Representation: E_Extension allows only E/E and A_Agouti only a/a, so every starting horse is
 * black. A bred foal inherits only alleles of its parents, and neither an e nor an A allele is in
 * the breed's allowed list, so foals stay black as well. No chestnut, bay, cream, dun, gray, roan
 * or pinto allele is allowed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mallorquín horse.txt');
const rolls = 400000;

const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Mallorquín horse coat colors (Equoria-ztm0n)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mallorquín horse.txt'));
    const rng = seededRng(20261215);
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
  }, 30000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only black coats, and no pattern or overlay flags', () => {
    expect([...counts.keys()].filter(name => !blackNames.includes(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls black for every horse, split nonfading 77 / fading 23', () => {
    near(blackNames, 100, 0.001);
    near(['Nonfading Black'], 77, 0.15);
    near(['Fading Black'], 23, 0.15);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay).toBeUndefined();
  });

  it('keeps the seed file to black: every locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      expect([locus, pairs.length]).toEqual([locus, 1]);
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a']);
    expect(Object.keys(profile.shadeBias)).toEqual(['Black']);
  });
});
