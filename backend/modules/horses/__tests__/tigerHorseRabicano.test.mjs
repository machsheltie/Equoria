/**
 * Tiger Horse boolean coat modifiers (Equoria-256aj). Q-DESK-760 (pure-breed evidence only) with the precedent of
 * Q-DESK-650 (Abyssinian): the Tiger Horse registry pages (tigrehorse.org registration, royalty type, horse profile, coat
 * pattern, heavenly type): none names white ticking as a Tiger Horse trait, so Rabicano has no pure-breed evidence and
 * is removed. Ordinary shading stays: Q-DESK-650 retains it and silence is not a
 * Q-DESK-682 B direction.
 *
 * Old contract (seed before this bead): rabicano 0.05, sooty 0.15, flaxen 0.10, pangare 0.06.
 * New contract: rabicano 0, the other three unchanged. The derived appearanceTendencyMeans are not touched (rabicano has
 * none; the seed check below keeps them equal to the rule-computed values).
 *
 * Drives the real genotype generator, colour engine and marking generator with the real seed profile and fixed seeds.
 *
 * Coverage table (family = modifier, every number measured on the seeds below; sd of a share at n rolls):
 *   modifier  seed share  stream                                   rolls   tolerance  sd multiple
 *   rabicano  0           whole breed (genotype + markings)         40000   exactly 0  old 0.05 gives about 2000
 *   sooty     15          generateBooleanModifiers, any colour    1000000   0.15 pts   about 4.2
 *   pangare   6           generateBooleanModifiers, any colour    1000000   0.15 pts   about 6.3
 *   flaxen    10          generateBooleanModifiers, chestnut only 1000000   0.15 pts   about 5.0
 * Worst deviation over 7 seeds (the committed one and 6 others, scratch run): sooty 0.046, pangare 0.071, flaxen 0.061 points.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { generateBooleanModifiers } from '../services/markingBooleanModifiers.mjs';
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Tiger Horse.txt');
const breedRolls = 40000;
const modifierRolls = 1000000;

describe('Tiger Horse boolean coat modifiers (Equoria-256aj)', () => {
  let breedName;
  let profile;
  let rabicanoHorses = 0;
  let horsesWithRabicanoFlag = 0;
  const modifierCounts = { sooty: 0, pangare: 0, flaxen: 0 };

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Tiger Horse.txt'));
    const rng = seededRng(20261222);
    for (let i = 0; i < breedRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      const markings = generateMarkings(
        profile,
        phenotype.colorName,
        rng,
        genotype,
        i % 2 ? 'mare' : 'stallion',
        'Tiger Horse',
      );
      if (typeof markings.modifiers.isRabicano === 'boolean') {
        horsesWithRabicanoFlag++;
      }
      if (markings.modifiers.isRabicano) {
        rabicanoHorses++;
      }
    }
    const modifierRng = seededRng(20261223);
    for (let i = 0; i < modifierRolls; i++) {
      const plain = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Bay', modifierRng);
      const chestnut = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Chestnut', modifierRng);
      modifierCounts.sooty += plain.isSooty ? 1 : 0;
      modifierCounts.pangare += plain.hasPangare ? 1 : 0;
      modifierCounts.flaxen += chestnut.isFlaxen ? 1 : 0;
    }
  }, 150000);

  const points = count => (count / modifierRolls) * 100;

  it('parses the Tiger Horse seed and stores rabicano 0 beside the unchanged shading rates', () => {
    expect(breedName).toBe('Tiger Horse');
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.1, pangare: 0.06, rabicano: 0 });
  });

  it('rolls no Rabicano horse in the whole breed (the old 0.05 rolled about 2000 of 40000)', () => {
    expect(horsesWithRabicanoFlag).toBe(breedRolls);
    expect(rabicanoHorses).toBe(0);
  });

  it('keeps sooty at 15 per cent within 0.15 points', () => {
    expect(Math.abs(points(modifierCounts.sooty) - 15)).toBeLessThanOrEqual(0.15);
  });

  it('keeps pangare at 6 per cent within 0.15 points', () => {
    expect(Math.abs(points(modifierCounts.pangare) - 6)).toBeLessThanOrEqual(0.15);
  });

  it('keeps flaxen at 10 per cent of chestnuts within 0.15 points', () => {
    expect(Math.abs(points(modifierCounts.flaxen) - 10)).toBeLessThanOrEqual(0.15);
  });

  it('leaves the derived appearance tendency means as the rule computes them (none depends on rabicano)', () => {
    const means = profile.appearanceTendencyMeans;
    const computed = ruleComputedMeans(profile);
    expect({
      bayBlackDistribution: means.bayBlackDistribution.value,
      sooty: means.sooty.value,
      pangare: means.pangare.value,
      flaxen: means.flaxen.value,
    }).toEqual({ bayBlackDistribution: 543, sooty: 396, pangare: 345, flaxen: 372 });
    // 545 before wild bay came out of plain bay (Equoria-j6cg4, owner ruling 2026-12-22; authorises this change to an existing test).
    expect(computed).toEqual({ bayBlackDistribution: 543, sooty: 396, pangare: 345, flaxen: 372 });
  });
});
// throwaway: run by name for Equoria-lvdh1
