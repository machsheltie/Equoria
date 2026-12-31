/**
 * Equoria-8xxnf.38: the leg limit of inheritMarkings moved into its own function
 * for the hidden birth markings. The live game must not notice: the same words
 * from the same random draws, in the same order. The values below were recorded
 * on the base commit bca815ae4, before anything moved.
 *
 * liveMarkingsUnchangedByDarkWhite.test.mjs covers ordinary profiles; this file
 * adds the limits (legs, legs by sex, face by sex, sparse mane and tail) and
 * counts every draw. The profiles are written out here, in the shape of real
 * breeds, so a later change of a breed's own numbers cannot disturb the proof.
 *
 * Real code, seeded random source, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { createHash } from 'node:crypto';
import { generateMarkings, inheritMarkings, limitFaceToSex } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const legSpecificProbabilities = { coronet: 0.4, pastern: 0.3, sock: 0.2, stocking: 0.1 };
const maresOnlyFace = {
  face: { none: 0.6, star: 0.3, strip: 0, blaze: 0, snip: 0.1 },
  faceBySex: { male: { none: 1, star: 0, strip: 0, blaze: 0, snip: 0 } },
};
const breeds = {
  legsBySex: {
    markingBias: {
      face: { none: 0.6, star: 0.27, strip: 0.13 },
      legsGeneralProbability: 0.5,
      legSpecificProbabilities,
      maxLegsMarked: 1,
      maxLegsMarkedBySex: { male: 1, female: 2 },
    },
  },
  faceBySexTwoLegs: {
    markingBias: {
      ...maresOnlyFace,
      legsGeneralProbability: 0.4,
      legSpecificProbabilities,
      maxLegsMarked: 2,
    },
  },
  faceBySexNoLegs: {
    markingBias: {
      ...maresOnlyFace,
      legsGeneralProbability: 0,
      legSpecificProbabilities,
      maxLegsMarked: 0,
    },
  },
  Appaloosa: {
    markingBias: {
      face: { none: 0.4, star: 0.22, strip: 0.16, blaze: 0.08, snip: 0.14 },
      legsGeneralProbability: 0.45,
      legSpecificProbabilities,
      maxLegsMarked: 3,
    },
    advancedMarkingsBias: { snowflakeProbabilityMultiplier: 8, frostProbabilityMultiplier: 8 },
    booleanModifiersPrevalence: { sooty: 0.3, flaxen: 0.4, pangare: 0.18, rabicano: 0.06 },
  },
};
const breedNames = Object.keys(breeds);
const genotypes = [
  { E_Extension: 'E/e', A_Agouti: 'A/a' },
  { E_Extension: 'e/e', A_Agouti: 'a/a', W_DominantWhite: 'W20/w' },
  { E_Extension: 'E/e', A_Agouti: 'A/a', LP_LeopardComplex: 'LP/lp' },
];
const colorNames = ['Bay', 'Chestnut', 'Bay'];

/** 2,400 founders over every breed and both sexes, then 2,400 foals of theirs, and the draws used. */
function liveRolls() {
  const source = seededRng(0x8c38);
  let draws = 0;
  const rng = () => {
    draws += 1;
    return source();
  };
  const founders = [];
  for (let i = 0; i < 2400; i++) {
    const breedName = breedNames[i % breedNames.length];
    const sex = i % 8 < 4 ? 'Stallion' : 'Mare';
    const genes = genotypes[i % genotypes.length];
    const rolled = generateMarkings(breeds[breedName], colorNames[i % 3], rng, genes, sex, breedName);
    founders.push({ genes, markings: limitFaceToSex(rolled, breeds[breedName], sex) });
  }
  const founderDraws = draws;
  const foals = [];
  for (let i = 0; i < 2400; i++) {
    const breedName = breedNames[i % breedNames.length];
    // The same breed as the foal: every fourth founder, a stallion and a mare.
    const sire = founders[(i * 8 + (i % 4)) % founders.length];
    const dam = founders[(i * 8 + 4 + (i % 4)) % founders.length];
    const rolled = inheritMarkings(
      i % 13 === 0 ? null : sire.markings,
      i % 17 === 0 ? null : dam.markings,
      breeds[breedName],
      colorNames[(i + 1) % 3],
      rng,
      genotypes[(i + 1) % 3],
      { sire: sire.genes, dam: dam.genes },
      breedName,
    );
    foals.push(limitFaceToSex(rolled, breeds[breedName], i % 8 < 4 ? 'Colt' : 'Filly'));
  }
  return { founders: founders.map(f => f.markings), foals, founderDraws, foalDraws: draws - founderDraws };
}

const fingerprint = values => createHash('sha256').update(JSON.stringify(values)).digest('hex');

/** The markings without the sparse mane and tail. */
function withoutSparseManeTail(markings) {
  const { sparseManeTailPresent: _look, ...advancedMarkings } = markings.advancedMarkings;
  return { ...markings, advancedMarkings };
}

/** How many horses of a breed have 0, 1, 2, 3 or 4 white legs. */
function legCounts(horses, breedName) {
  const counts = [0, 0, 0, 0, 0];
  horses
    .filter((_, i) => breedNames[i % breedNames.length] === breedName)
    .forEach(horse => {
      counts[Object.values(horse.legMarkings).filter(word => word !== 'none').length] += 1;
    });
  return counts;
}

const rolls = liveRolls();

describe('Equoria-8xxnf.38: live markings and their random draws are the same as before', () => {
  it('founders: the same words from the same number of draws', () => {
    expect(rolls.founderDraws).toBe(26849);
    expect(fingerprint(rolls.founders)).toBe('b73014e103a1d8863315662906743e1df69c0e353be94923097c7baf9dddf0f6');
  });

  // Old contract: every foal word the same, the sparse mane and tail included. New ruling
  // (Q-DESK-1315 A, Equoria-enm04): foals inherit that one look, so it is left out here and
  // nothing else may move. This value was recorded on 37452aba2, before the rule changed.
  it('foals: the same words but for the sparse mane and tail, from the same number of draws', () => {
    expect(rolls.foalDraws).toBe(33942);
    expect(fingerprint(rolls.foals.map(withoutSparseManeTail))).toBe(
      '05c7755282581e4468757be8c910a4d85554115f9c03bd8f30f7c5fc8e26891d',
    );
  });

  it('the recorded foals really reach the leg limits', () => {
    expect(Object.fromEntries(breedNames.map(name => [name, legCounts(rolls.foals, name)]))).toEqual({
      legsBySex: [48, 552, 0, 0, 0],
      faceBySexTwoLegs: [55, 199, 346, 0, 0],
      faceBySexNoLegs: [600, 0, 0, 0, 0],
      Appaloosa: [32, 130, 259, 179, 0],
    });
  });
});
// throwaway: run by name for Equoria-lvdh1
