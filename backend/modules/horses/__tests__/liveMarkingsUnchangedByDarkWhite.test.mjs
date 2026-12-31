/**
 * Equoria-8xxnf.13: the dark ordinary-white model (quantitative regional
 * liabilities, permanent developmental masks) must not change a single live
 * marking before the cutover (Q-GEN-CUTOVER). This is the before/after
 * proof for the live marking engine: thousands of seeded founder rolls and
 * foal inheritances (W20, appaloosa, a one-leg breed cap, missing parents)
 * are fingerprinted, and the fingerprint was recorded on the base commit
 * 545486a50, before any of the dark model existed. Any change to a live roll,
 * its order or its result changes the fingerprint.
 *
 * The foaling path that writes these markings next to the dark blocks is
 * proved draw-for-draw in appearanceMarkingShadow.integration.test.mjs.
 *
 * Real code, seeded random source, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { createHash } from 'node:crypto';
import { generateMarkings, inheritMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const profiles = [
  null,
  {
    markingBias: {
      face: { none: 0.4, star: 0.22, strip: 0.16, blaze: 0.08, snip: 0.14 },
      legsGeneralProbability: 0.35,
      legSpecificProbabilities: { coronet: 0.35, pastern: 0.32, sock: 0.2, stocking: 0.13 },
      maxLegsMarked: 4,
    },
    advancedMarkingsBias: { bloodyShoulderProbabilityMultiplier: 2 },
    booleanModifiersPrevalence: { sooty: 0.3, flaxen: 0.1, pangare: 0.18, rabicano: 0.06 },
  },
  {
    markingBias: {
      face: { none: 0.8, star: 0.2 },
      legsGeneralProbability: 0.1,
      legSpecificProbabilities: { coronet: 0.6, pastern: 0.4 },
      maxLegsMarked: 1,
    },
  },
];

const genotypes = [
  null,
  { E_Extension: 'E/e', A_Agouti: 'A/a' },
  { E_Extension: 'e/e', A_Agouti: 'a/a', W_DominantWhite: 'W20/w' },
  { E_Extension: 'E/E', A_Agouti: 'A/A', W_DominantWhite: 'W20/W20', TO_Tobiano: 'TO/to' },
  { E_Extension: 'E/e', A_Agouti: 'A/a', LP_LeopardComplex: 'LP/lp' },
];

const colorNames = ['Bay', 'Chestnut', 'Black', 'Palomino'];

function fingerprint(values) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

function liveRolls() {
  const rng = seededRng(0x8c13);
  const founders = [];
  for (let i = 0; i < 1500; i++) {
    founders.push(
      generateMarkings(
        profiles[i % profiles.length],
        colorNames[i % colorNames.length],
        rng,
        genotypes[i % genotypes.length],
      ),
    );
  }
  const foals = [];
  for (let i = 0; i < 1500; i++) {
    const sire = i % 7 === 0 ? null : founders[(i * 3) % founders.length];
    const dam = i % 11 === 0 ? null : founders[(i * 5 + 1) % founders.length];
    foals.push(
      inheritMarkings(
        sire,
        dam,
        profiles[i % profiles.length],
        colorNames[(i + 1) % colorNames.length],
        rng,
        genotypes[(i + 2) % genotypes.length],
        { sire: genotypes[i % genotypes.length], dam: genotypes[(i + 3) % genotypes.length] },
      ),
    );
  }
  return { founders, foals };
}

describe('Equoria-8xxnf.13: live markings are identical before and after the dark white model', () => {
  it('founder rolls match the fingerprint recorded on the base commit', () => {
    expect(fingerprint(liveRolls().founders)).toBe('9045987a3d694cb8a19cd671392f6f0ae5f223cb69c6d6f2c40e2b3722d6db60');
  });

  it('foal inheritances match the fingerprint recorded on the base commit', () => {
    expect(fingerprint(liveRolls().foals)).toBe('751857abcd3c13117e6be2b0c3a9a1ad145138f5acd714136d4892c55df9de60');
  });
});
// throwaway: run by name for Equoria-lvdh1
