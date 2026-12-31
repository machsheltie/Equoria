/**
 * Camarillo White Horse: white founders, latent coat, Mendelian breeding (Equoria-chrj3).
 *
 * Owner ruling Q-DESK-751 (Stacey, 2026-12-14): the founders stay 100 percent W4/w dominant white. The
 * breed's hidden base coat (including seal brown, Q-DESK-672) is carried under the white and shows in a
 * non-white (w/w) descendant. W4/W4 is never born: the existing pre-creation re-roll (the breed's
 * disallowedCombinations, applied by inheritLocus) removes it, so W4/w x W4/w gives 2 W4/w to 1 w/w.
 *
 * Everything runs through the real code the game uses to found and foal a horse:
 *   generateGenotype (founders), inheritColorGenotype (the call foalingService and createHorseService
 *   make), calculateBreedPhenotype (the namer). Nothing is mocked. Each statistical check has its own
 *   seeded stream; the expected shares are hard-coded Mendelian constants (never read from the seed under
 *   test) and each tolerance is about 4 standard deviations of the roll count, so it cannot hide a real
 *   change of the Mendelian ratio.
 *
 * Design gap, not tested here because no rule exists: the game gives a foal its dam's breed
 * (foalingService, Equoria-5nwwf: no grade horses, no crossbreeds), so a non-white Camarillo foal is still
 * recorded as a Camarillo White Horse. Recorded in a bead (see the chrj3 report), not invented here.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1310 C; Equoria-dklvd.3; they authorize changing this test).
 * Old contract (Q-DESK-751): every founder is W4/w. New contract: a founder is W4/w, or rarely w/w and then shows its color; never
 * W4/W4. The breeding tests give the parents the white genes they name, so they test the same crosses as before.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype, isLethalCombination } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { noteWrongPlainName } from './plainCoatNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Camarillo White Horse.txt');

const founderRolls = 100000;
// Mendelian shares, hard-coded. W4/w x w/w: half the foals W4/w. W4/w x W4/w: the W4/W4 quarter is
// re-rolled, so W4/w is 2/3 and w/w is 1/3.
const halfShare = 0.5;
const twoThirds = 2 / 3;
const oneThird = 1 / 3;
// A founder rolls a seal brown capable genotype when At/At or At/a (0.0154 + 0.0769 of founders, Q-DESK-672
// split of the Q-DESK-660 default A base) and E is present (1 - 0.2778 chestnut): 0.0923 x 0.7222.
const sealCapableShare = 0.0666;

const sealGenotypes = ['At/At', 'At/a'];
const hiddenBase = genotype =>
  genotype.E_Extension === 'e/e'
    ? 'Chestnut'
    : genotype.A_Agouti === 'a/a'
      ? 'Black'
      : sealGenotypes.includes(genotype.A_Agouti)
        ? 'Seal Brown'
        : 'Bay';
// The namer's own names for each hidden base (every shade of each family).
// Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise this change).
// Old contract: Sealskin counted as a seal brown. New contract: the name is gone.
const baseNamePattern = {
  Chestnut: /Chestnut$/,
  Black: /^(Nonfading|Fading) Black$/,
  'Seal Brown': /Seal Brown$/,
  Bay: /Bay$/,
};

describe('Camarillo White Horse breeding (Equoria-chrj3, Q-DESK-751)', () => {
  let profile;
  const founders = [];
  const sealCapableFounders = [];
  let sealCapableCount = 0;

  const foalsOf = (sireGenotype, damGenotype, count, rng) =>
    Array.from({ length: count }, () => inheritColorGenotype(sireGenotype, damGenotype, profile, rng));
  const carrierWhite = genotype => ({ ...genotype, W_DominantWhite: 'W4/w' });
  const nonWhite = genotype => ({ ...genotype, W_DominantWhite: 'w/w' });
  const share = (genotypes, wanted) =>
    genotypes.filter(genotype => genotype.W_DominantWhite === wanted).length / genotypes.length;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Camarillo White Horse.txt'));
    const rng = seededRng(20261216210);
    for (let i = 0; i < founderRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      if (founders.length < 3000) {
        founders.push(genotype);
      }
      if (sealGenotypes.includes(genotype.A_Agouti) && genotype.E_Extension !== 'e/e') {
        sealCapableCount++;
        if (sealCapableFounders.length < 500) {
          sealCapableFounders.push(genotype);
        }
      }
    }
  }, 60000);

  describe('founders (a): every founder is viable, W4/w or rarely w/w, and its name fits its genes', () => {
    it('rolls both pairs, never a lethal or disallowed one, and names each founder by its own genes', () => {
      const phenotypeRng = seededRng(20261216211);
      const wrongNames = new Set();
      expect(founders).toHaveLength(3000);
      expect([...new Set(founders.map(genotype => genotype.W_DominantWhite))].sort()).toEqual(['W4/w', 'w/w']);
      for (const genotype of founders) {
        expect(isLethalCombination('W_DominantWhite', genotype.W_DominantWhite)).toBe(false);
        for (const [locus, pair] of Object.entries(genotype)) {
          expect([locus, profile.disallowedCombinations?.[locus]?.includes(pair) ?? false]).toEqual([locus, false]);
        }
        const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
        noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
        expect(phenotype.isWhite).toBe(genotype.W_DominantWhite === 'W4/w');
      }
      expect([...wrongNames]).toEqual([]);
    });
  });

  describe('latent coat (b): founders carry seal brown genotypes and the white masks them', () => {
    it('rolls seal brown capable genotypes (At with E) in 6.66 percent of founders', () => {
      expect(Math.abs(sealCapableCount / founderRolls - sealCapableShare)).toBeLessThan(0.003);
    });

    it('names a seal capable founder with the white Dominant White without changing its genotype', () => {
      const phenotypeRng = seededRng(20261216212);
      expect(sealCapableFounders).toHaveLength(500);
      const wrongNames = new Set();
      for (const founder of sealCapableFounders) {
        noteWrongPlainName(wrongNames, founder, calculateBreedPhenotype(founder, profile, phenotypeRng).colorName);
        const genotype = carrierWhite(founder);
        const before = JSON.stringify(genotype);
        expect(sealGenotypes).toContain(genotype.A_Agouti);
        expect(calculateBreedPhenotype(genotype, profile, phenotypeRng).colorName).toBe('Dominant White');
        // The white hides the At; it does not rewrite the genotype (and so passes the At on).
        expect(JSON.stringify(genotype)).toBe(before);
        // The same genes without the white are a seal brown horse: the white is the only mask.
        expect(calculateBreedPhenotype(nonWhite(genotype), profile, phenotypeRng).colorName).toMatch(
          baseNamePattern['Seal Brown'],
        );
      }
      expect([...wrongNames]).toEqual([]);
    });
  });

  describe('Mendelian inheritance (c): the real breeding code', () => {
    it('W4/w x w/w gives about half W4/w foals and never W4/W4', () => {
      const rng = seededRng(20261216220);
      const trials = 20000;
      const foals = [];
      for (let i = 0; i < trials; i++) {
        const [sire, dam] = [founders[i % 3000], founders[(i * 7 + 1) % 3000]];
        // Alternate which parent is the white one: the share must not depend on the sex.
        const pair = i % 2 === 0 ? [carrierWhite(sire), nonWhite(dam)] : [nonWhite(sire), carrierWhite(dam)];
        foals.push(inheritColorGenotype(pair[0], pair[1], profile, rng));
      }
      // 20000 foals at p = 0.5: one standard deviation is 0.0035; 0.015 is about 4.2.
      expect(Math.abs(share(foals, 'W4/w') - halfShare)).toBeLessThan(0.015);
      expect(Math.abs(share(foals, 'w/w') - halfShare)).toBeLessThan(0.015);
      expect(share(foals, 'W4/W4')).toBe(0);
    });

    it('W4/w x W4/w gives W4/w to w/w in 2 to 1 after the W4/W4 re-roll, and never W4/W4', () => {
      const rng = seededRng(20261216221);
      const trials = 30000;
      const foals = [];
      for (let i = 0; i < trials; i++) {
        foals.push(...foalsOf(carrierWhite(founders[i % 3000]), carrierWhite(founders[(i * 11 + 5) % 3000]), 1, rng));
      }
      // 30000 foals at p = 2/3: one standard deviation is 0.0027; 0.012 is about 4.4.
      expect(Math.abs(share(foals, 'W4/w') - twoThirds)).toBeLessThan(0.012);
      expect(Math.abs(share(foals, 'w/w') - oneThird)).toBeLessThan(0.012);
      expect(share(foals, 'W4/W4')).toBe(0);
    });

    it('w/w x w/w gives only w/w: the founders do not force W4 onto offspring', () => {
      const rng = seededRng(20261216222);
      for (let i = 0; i < 2000; i++) {
        const foal = inheritColorGenotype(nonWhite(founders[i]), nonWhite(founders[(i * 13 + 3) % 3000]), profile, rng);
        expect(foal.W_DominantWhite).toBe('w/w');
      }
    });

    it('keeps every other fixed locus of the breed through breeding', () => {
      const rng = seededRng(20261216223);
      const open = ['E_Extension', 'A_Agouti', 'W_DominantWhite'];
      for (let i = 0; i < 1000; i++) {
        const foal = inheritColorGenotype(
          carrierWhite(founders[i]),
          carrierWhite(founders[(i * 5 + 2) % 3000]),
          profile,
          rng,
        );
        for (const [locus, allowed] of Object.entries(profile.allowedAlleles)) {
          if (!open.includes(locus)) {
            expect([locus, foal[locus]]).toEqual([locus, allowed[0]]);
          }
        }
      }
    });
  });

  describe('non-white offspring (d): the inherited base coat shows, seal brown included', () => {
    it('names each w/w foal by its inherited hidden base, and each W4/w foal Dominant White', () => {
      const rng = seededRng(20261216230);
      const phenotypeRng = seededRng(20261216231);
      const seen = { Chestnut: 0, Black: 0, 'Seal Brown': 0, Bay: 0 };
      let whiteFoalsCarryingSeal = 0;
      const wrongNames = new Set();
      for (let i = 0; i < 15000; i++) {
        const sire = carrierWhite(i % 2 === 0 ? sealCapableFounders[i % 500] : founders[i % 3000]);
        const dam = carrierWhite(founders[(i * 17 + 4) % 3000]);
        const foal = inheritColorGenotype(sire, dam, profile, rng);
        const phenotype = calculateBreedPhenotype(foal, profile, phenotypeRng);
        noteWrongPlainName(wrongNames, foal, phenotype.colorName);
        if (foal.W_DominantWhite === 'w/w') {
          const base = hiddenBase(foal);
          seen[base]++;
          expect([base, phenotype.isWhite, phenotype.colorName]).toEqual([
            base,
            false,
            expect.stringMatching(baseNamePattern[base]),
          ]);
        } else {
          expect(foal.W_DominantWhite).toBe('W4/w');
          expect(phenotype.colorName).toBe('Dominant White');
          if (hiddenBase(foal) === 'Seal Brown') {
            whiteFoalsCarryingSeal++;
          }
        }
      }
      expect([...wrongNames]).toEqual([]);
      // Every hidden base shows in w/w foals; seal brown is among them.
      for (const count of Object.values(seen)) {
        expect(count).toBeGreaterThan(100);
      }
      // The white foals keep the At in their genotype, so they can pass seal brown on.
      expect(whiteFoalsCarryingSeal).toBeGreaterThan(100);
    });

    it('a w/w foal of two seal capable parents can be seal brown, and is named so', () => {
      const rng = seededRng(20261216232);
      const phenotypeRng = seededRng(20261216233);
      const names = new Set();
      for (let i = 0; i < 4000; i++) {
        const sire = carrierWhite(sealCapableFounders[i % 500]);
        const dam = carrierWhite(sealCapableFounders[(i * 3 + 1) % 500]);
        const foal = inheritColorGenotype(sire, dam, profile, rng);
        if (foal.W_DominantWhite === 'w/w' && hiddenBase(foal) === 'Seal Brown') {
          names.add(calculateBreedPhenotype(foal, profile, phenotypeRng).colorName);
        }
      }
      expect(names.size).toBeGreaterThan(0);
      for (const name of names) {
        expect(name).toMatch(baseNamePattern['Seal Brown']);
      }
    });
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
