/**
 * Equoria-2m897: the finished coat (birthAppearance.mjs) hands every input on, and a
 * founder without a usable pigment block is never counted as new. Dropping any one of the
 * six inputs below left every other test green. The breed files are changed to made-up
 * values, so that one or a few newborns show the fault.
 *
 * Real code, seeded random sources, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { foundBirthAppearance } from '../services/birthAppearance.mjs';
import { readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { isBaseChestnut } from '../services/markingGenerationService.mjs';
import { greyColorNames } from '../services/phenotypeCalculationService.mjs';
import {
  breakingRng,
  countedRng,
  foalsOf,
  founderInput,
  founderPair,
  olderHorse,
  profiles,
  rowOf,
} from './birthAppearanceTestUtils.mjs';

const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];
const seeds = count => Array.from({ length: count }, (_, i) => i + 1);
const expectNew = birth => expect(birth).toMatchObject({ source: 'new', fallbackReason: null });

/** A breed's file with some parts replaced by made-up ones, so that every roll has one known answer. */
const changedProfile = (breedName, part, changes) => {
  const profile = profiles.get(breedName);
  return { ...profile, [part]: { ...profile[part], ...changes } };
};
const markedLegs = ({ phenotype }) => Object.values(phenotype.legMarkings).filter(word => word !== 'none').length;

describe('every input reaches the markings and the color', () => {
  it('a founder has the face and the number of white legs its sex may have (Q-DESK-964 A, Q-DESK-701 B)', () => {
    const breedGeneticProfile = changedProfile('Morgan', 'markingBias', {
      // A blaze is the largest, so W20 white cannot change it.
      face: { star: 1 },
      faceBySex: { male: { none: 1 }, female: { blaze: 1 } },
      legsGeneralProbability: 1,
      maxLegsMarked: 4,
      maxLegsMarkedBySex: { male: 1, female: 2 },
    });
    for (const [sex, face, legs] of [
      ['Stallion', 'none', 1],
      ['Mare', 'blaze', 2],
    ]) {
      for (const seed of seeds(5)) {
        const birth = foundBirthAppearance(founderInput('Morgan', sex, seed, { breedGeneticProfile }));
        expectNew(birth);
        expect([birth.phenotype.faceMarking, markedLegs(birth)]).toEqual([face, legs]);
      }
    }
  });

  it('a foal has no face mark its sex may not have (Q-DESK-964 A)', () => {
    const face = { star: 1, strip: 1, blaze: 1 };
    const marked = changedProfile('Morgan', 'markingBias', { face });
    const [sire, dam] = ['Stallion', 'Mare'].map((sex, i) =>
      rowOf(foundBirthAppearance(founderInput('Morgan', sex, 0x272 + i, { breedGeneticProfile: marked })), {
        id: 0x272 + i,
        sex,
        breedName: 'Morgan',
      }),
    );
    const breedGeneticProfile = changedProfile('Morgan', 'markingBias', {
      face,
      faceBySex: { male: { none: 1 }, female: face },
    });
    const facesOf = sex => {
      const foals = foalsOf('Morgan', { sire, dam }, 15, 0x274, { sex, breedGeneticProfile });
      foals.forEach(expectNew);
      return foals.map(({ phenotype }) => phenotype.faceMarking);
    };
    expect(new Set(facesOf('Colt'))).toEqual(new Set(['none']));
    // The same parents do pass their face white on.
    expect(facesOf('Filly').some(word => word !== 'none')).toBe(true);
  });

  it('a founder’s flaxen roll goes by its color name', () => {
    const breedGeneticProfile = changedProfile('Morgan', 'booleanModifiersPrevalence', { flaxen: 1 });
    const flags = seeds(20).map(seed => {
      const birth = foundBirthAppearance(founderInput('Morgan', 'Mare', seed, { breedGeneticProfile }));
      expectNew(birth);
      expect(birth.phenotype.modifiers.isFlaxen).toBe(isBaseChestnut(birth.phenotype.colorName));
      return birth.phenotype.modifiers.isFlaxen;
    });
    expect(new Set(flags).size).toBe(2);
  });

  describe('W20 white', () => {
    const breedName = 'American Quarter Horse';
    const { sire, dam } = founderPair(breedName, 0x276);
    // One face mark and one leg mark, the smallest: anything larger is W20 white.
    const breedGeneticProfile = changedProfile(breedName, 'markingBias', {
      face: { snip: 1 },
      legsGeneralProbability: 1,
      legSpecificProbabilities: { coronet: 1 },
      maxLegsMarked: 4,
    });
    const pairWith = (W_DominantWhite, change = row => row) => {
      const [first, second] = [sire, dam].map(row =>
        change(olderHorse(row, { W_DominantWhite, SW_SplashWhite: 'n/n' })),
      );
      return { sire: first, dam: second };
    };
    const foalsWith = pair => {
      const foals = foalsOf(breedName, pair, 10, 0x278, { breedGeneticProfile });
      foals.forEach(expectNew);
      return foals;
    };

    it('a foal shows the white of its own genes', () => {
      const [withWhite, plain] = ['W20/W20', 'w/w'].map(genes => foalsWith(pairWith(genes)));
      expect(withWhite.map(({ phenotype }) => phenotype.advancedMarkings.bodyWhitePresent)).toEqual(
        withWhite.map(() => true),
      );
      expect(plain.map(({ phenotype }) => phenotype.advancedMarkings.bodyWhitePresent)).toEqual(plain.map(() => false));
    });

    it('a parent’s own W20 white is not added a second time', () => {
      // Without a mask the foal shows today's inherited words, which count each parent's W20 white.
      const legMarkings = Object.fromEntries(legNames.map(leg => [leg, 'sock']));
      const pair = pairWith('W20/W20', row => {
        const { development: _development, ...appearanceTendencies } = row.appearanceTendencies;
        return { ...row, appearanceTendencies, phenotype: { ...row.phenotype, faceMarking: 'strip', legMarkings } };
      });
      for (const birth of foalsWith(pair)) {
        expect(birth.phenotype).toMatchObject({ faceMarking: 'strip', legMarkings });
      }
    });
  });

  it('foals with the same genes get every grey (Q-DESK-1052 A)', () => {
    const genes = { E_Extension: 'E/E', A_Agouti: 'a/a', G_Gray: 'G/G' };
    const { sire, dam } = founderPair('Kladruber', 0x27a);
    const pair = { sire: olderHorse(sire, genes), dam: olderHorse(dam, genes) };
    const foals = foalsOf('Kladruber', pair, 40, 0x27c);
    foals.forEach(expectNew);
    expect(new Set(foals.map(({ colorGenotype }) => JSON.stringify(colorGenotype))).size).toBe(1);
    expect(new Set(foals.map(({ phenotype }) => phenotype.colorName))).toEqual(new Set(greyColorNames));
  });
});

describe('a founder without a usable pigment block', () => {
  it('is never new, wherever the hidden source fails', () => {
    const seed = 0x328;
    const whole = countedRng(seed);
    expectNew(foundBirthAppearance(founderInput('Morgan', 'Mare', seed, { hiddenRng: whole })));
    const seen = new Set();
    for (let place = 1; place <= whole.draws; place++) {
      const hiddenRng = breakingRng(seed, draw => draw === place);
      const birth = foundBirthAppearance(founderInput('Morgan', 'Mare', seed, { hiddenRng }));
      if (birth.source === 'new') {
        expect(readAppearanceTendencyRecord(birth.appearanceTendencies).record.pigment.status).toBe('current');
      }
      seen.add(birth.fallbackReason);
    }
    expect(seen).toEqual(new Set([null, 'tendencyRecordUnusable', 'pigmentUnknown']));
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
