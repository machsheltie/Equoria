/**
 * Trait du Maine coat colors (Equoria-vv22i). The bead's targets (game estimates for a historical
 * reconstruction, never shown to players), as shares of the whole generated breed, in two exclusive
 * families that sum to 100:
 *   Black 70%   Nonfading 53.9, Fading 16.1
 *   Gray 30%    every horse that carries the gray allele G (gray hides the black base)
 * Loci are solved in order: gray G/g 0.29 + G/G 0.01 = 0.30, then the base is black for every horse
 * (E/E and a/a only), so the 70 non-gray horses are black. No bay is allowed, so the breed carries
 * no seal brown and has no modifier coat on a seal brown base. No chestnut, cream, dun, silver,
 * champagne, roan, pinto or white allele is allowed, so there is no unknown share and no leak coat.
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two grays can
 * foal a G/G gray; the starting list rolls one only at its 1 per cent weight. Wild Bay has no shade
 * and never rolls.
 *
 * The expected shares below are hard-coded from the bead's targets. Each family has its own seeded
 * stream, so a tolerance is a statement about the fit, not about luck.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Trait du Maine.txt');
const rolls = 100000;

const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Trait du Maine coat colors (Equoria-vv22i)', () => {
  let profile;
  const counts = new Map(); // non-gray coats by colour name
  const unexpected = new Set();
  let offList = 0;
  let grays = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Trait du Maine.txt'));
    const rng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (phenotype.isGrey) {
        grays++;
        continue;
      }
      if (
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.isRoan ||
        phenotype.isAppaloosa ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSabino ||
        phenotype.hasSplash
      ) {
        unexpected.add(phenotype.colorName);
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls the two coat families near the bead targets: black 70, gray 30', () => {
    expect(Math.abs((grays / rolls) * 100 - 30)).toBeLessThan(0.3);
    nearTarget(blackNames, 70, 0.3);
  });

  it('rolls the black shades: nonfading 53.9, fading 16.1', () => {
    nearTarget(['Nonfading Black'], 53.9, 0.15);
    nearTarget(['Fading Black'], 16.1, 0.15);
  });

  it('never rolls Wild Bay or any bay, and the breed carries no seal brown', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect([...counts.keys()].filter(name => /bay|brown|chestnut/i.test(name))).toEqual([]);
    expect(profile.shadeBias.Bay).toBeUndefined();
    expect(profile.shadeBias['Seal Brown']).toBeUndefined();
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a']);
  });

  it('rolls only black under the gray overlay, no other coat, flag or genotype outside the list', () => {
    expect([...counts.keys()].filter(name => !blackNames.includes(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
    expect(Object.keys(profile.shadeBias)).toEqual(['Black']);
  });

  it('measures each black shade weight so a 0.05 change would move its share by more than the tolerance', () => {
    // Tight-tolerance rule: a 0.05 shift of a shade's own weight moves its family share by
    // family% x 0.05 / total weight, which must exceed the 0.15 tolerance used above.
    const { standard, faded } = profile.shadeBias.Black;
    const total = standard + faded;
    expect(70 * (0.05 / total)).toBeGreaterThan(0.15);
    expect(standard / total).toBeCloseTo(53.9 / 70, 6);
    expect(faded / total).toBeCloseTo(16.1 / 70, 6);
  });
});
