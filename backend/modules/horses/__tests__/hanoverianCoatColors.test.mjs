/**
 * Hanoverian horse founder colors (Equoria-dlqfy, Q-DESK-681 A). Targets are game estimates, never shown to players.
 *
 * Old contract: W_DominantWhite was w/w only (weight 1.0), so W20 could never roll. Evidence: Avila et al. 2022, Table 2
 * found W20 in the Hanoverian sample. A sample cannot set a breed-wide rate, so W20/w is a very rare starter roll, about
 * 1 in 200 (0.005); w/w 0.995; never two copies. W20 only adds white to the horse's own coat, so no coat family, coat
 * name or shade share moves (checked below by a paired roll). Cream and pinto are not added (no named registered
 * purebred record cited; left for Dot's research). All expected values are hard-coded.
 *
 * Coverage table:
 *   check                         target   stream (rolls)          tolerance  sd multiple
 *   W20/w genotype                0.5%     whole breed (400,000)   0.06       5.4
 *   solid coat name with W20 vs w/w, non-Grey: identical, paired rolls with a fixed 0.5 draw (2,000), exact
 * (Grey is left out: a new horse rolls its Grey name (Equoria-j6cg4), so it is not a solid coat name to compare.)
 * The other loci, markings and shade tables are asserted as hard-coded constants (this bead changes none of them).
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * one copy only in a new horse. New contract: a fifth of the carriers have two copies; no more horses carry it, and no coat
 * share moves. This replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Hanoverian horse.txt');
const rolls = 400000;
const pairedRolls = 2000;

describe('Hanoverian horse one-copy W20 (Equoria-dlqfy)', () => {
  let profile;
  let parsedName;
  const counts = new Map();
  let offList = 0;
  let nameMismatch = 0;

  beforeAll(() => {
    ({ profile, name: parsedName } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Hanoverian horse.txt'));
    const rng = seededRng(20261221);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      counts.set(genotype.W_DominantWhite, (counts.get(genotype.W_DominantWhite) ?? 0) + 1);
    }
    const pairedRng = seededRng(7);
    for (let i = 0; i < pairedRolls; i++) {
      const base = { ...generateGenotype(profile, pairedRng), G_Gray: 'g/g' };
      const plain = calculateBreedPhenotype({ ...base, W_DominantWhite: 'w/w' }, profile, () => 0.5);
      const withW20 = calculateBreedPhenotype({ ...base, W_DominantWhite: 'W20/w' }, profile, () => 0.5);
      if (plain.colorName !== withW20.colorName) {
        nameMismatch++;
      }
    }
  }, 150000);

  it('is the Hanoverian horse seed', () => {
    expect(parsedName).toBe('Hanoverian horse');
  });

  it('stores the new list and weights exactly', () => {
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
  });

  it('rolls only listed genotypes, and two W20 copies on 1 in 1,000 horses', () => {
    expect(offList).toBe(0);
    // 4.2 sampling deviations of 0.1 percent in this stream.
    expect(Math.abs(((counts.get('W20/W20') ?? 0) / rolls) * 100 - 0.1)).toBeLessThan(0.021);
  });

  it('rolls one-copy W20 on 1 in 250 horses (was none)', () => {
    expect(Math.abs(((counts.get('W20/w') ?? 0) / rolls) * 100 - 0.4)).toBeLessThan(0.06);
  });

  it('keeps the coat name: W20 only adds white', () => {
    expect(nameMismatch).toBe(0);
  });

  it('leaves coat weights, other white genes, markings and the unlisted loci alone', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.28,
      'A/a': 0.3722,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.094,
      'A+/A': 0.0016,
      'A+/a': 0.0038,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.88, 'G/g': 0.12 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const locus of ['Cr_Cream', 'TO_Tobiano', 'O_FrameOvero', 'SB1_Sabino1', 'SW_SplashWhite', 'Ch_Champagne']) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
    expect(profile.markingBias.face.none).toBe(0.25);
  });
});
