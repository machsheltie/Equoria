/**
 * American Saddlebred W22 (Equoria-3kb0q), through the real generator, inheritance, namer and portrait table.
 *
 * Old contract: W22/w on 0.5% of new horses, a white coat. New contract: no new horse starts with W22, because no horse
 * of the breed is typed with it (Q-DESK-760, 681 A). W22/w stays allowed: a horse that already carries it still passes it
 * on, and its white foals keep their name and portrait. W20 stays at 1 in 100.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * W20 in one copy only, on 1 percent of new horses. New contract: 0.9 percent have one copy and 0.1 percent two; as many horses
 * as before carry it, and two copies make no white horse either.
 */
import { describe, it, expect } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalPairs, misses, readBreed } from './coatStreamSuite.mjs';

const breed = 'American Saddlebred';
const rolls = 200000;
const { profile } = readBreed(breed);

describe('American Saddlebred W22 (Equoria-3kb0q)', () => {
  it('starts no new horse with W22 or a white coat, and keeps W20 at 1 in 100', () => {
    const rng = seededRng(20263161);
    const pairs = new Map();
    let white = 0;
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      pairs.set(genotype.W_DominantWhite, (pairs.get(genotype.W_DominantWhite) ?? 0) + 1);
      if (calculateBreedPhenotype(genotype, profile, rng).isWhite) {
        white++;
      }
    }
    expect(white).toBe(0);
    expect([...pairs.keys()].sort()).toEqual(['W20/W20', 'W20/w', 'w/w']);
    const shares = [
      ['W20/w', 0.9],
      ['W20/W20', 0.1],
    ];
    expect(misses(pairs, shares, rolls, 0.15)).toEqual([]);
  });

  it('still lets a W22 parent have a W22 foal, and never a W22/W22 one', () => {
    expect(profile.allowedAlleles.W_DominantWhite).toContain('W22/w');
    expect(foalPairs(profile, 'W_DominantWhite', 'W22/w', 20263162)).toEqual(['W22/w', 'w/w']);
  });

  it('names a W22 foal Dominant White Sabino and gives it a portrait', () => {
    const rng = seededRng(20263163);
    const sire = { ...generateGenotype(profile, rng), W_DominantWhite: 'W22/w' };
    const dam = { ...generateGenotype(profile, rng), W_DominantWhite: 'w/w' };
    const foals = Array.from({ length: 100 }, () => inheritColorGenotype(sire, dam, profile, rng));
    const carriers = foals.filter(({ W_DominantWhite: pair }) => pair === 'W22/w');
    expect(carriers.length).toBeGreaterThan(0);
    expect(carriers.length).toBeLessThan(foals.length);
    for (const foal of carriers) {
      const phenotype = calculateBreedPhenotype(foal, profile, rng);
      expect(phenotype).toMatchObject({ colorName: 'Dominant White Sabino', isWhite: true });
      // Owner ruling 2026-12-23 (Equoria-6877c; authorises this change): one picture per color, so dominantwhite1 and 2 became dominantwhite.
      expect(coatImageUrl(breed, phenotype)).toMatch(/\/dominantwhite\.webp$/);
    }
  });
});
