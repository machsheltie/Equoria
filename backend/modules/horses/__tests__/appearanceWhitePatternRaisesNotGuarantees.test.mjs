/**
 * Equoria-0ie1j (owner Q-DESK-591 A, 2026-12-11): "it increases the chance of
 * white markings. it doesnt guarantee them."
 *
 * For every white-pattern gene the 8xxnf.13 ordinary-white model reads (W20 one
 * and two copies, tobiano, frame, splash, sabino 1, a dominant white allele) a
 * carrier can still come out with no face or leg white, and carriers show
 * more white on average than horses with none of these genes. The same holds
 * for the live W20 marking roll. Real code, seeded random sources, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { buildFoundationOrdinaryWhite } from '../services/appearanceMarkingRecord.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';

const draws = 2000;
// W20 on two copies plus another gene leaves a bare horse about 1 in 1000.
const liveDraws = 8000;
// The 1.5 GB resident-memory guard is the shared one (tests/config/memoryGuard.mjs, loaded by
// tests/setup.mjs); it skips on CI, where coverage-instrumented workers sit above 1.5 GB (Equoria-8eloy).

const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Regions with white (0..5) for horses built from the dark ordinary-white model. */
function darkWhiteCounts(colorGenotype, seed) {
  const rng = seededRng(seed);
  const counts = [];
  for (let i = 0; i < draws; i++) {
    const { development } = buildFoundationOrdinaryWhite({ colorGenotype, rng });
    const masks = development.ordinaryWhiteMasks;
    counts.push((masks.faceMarkingMask ? 1 : 0) + Object.values(masks.legMarkingMasks).filter(Boolean).length);
  }
  return counts;
}

/** Regions with white (0..5) for horses rolled by the live marking generator. */
function liveWhiteCounts(colorGenotype, seed) {
  const rng = seededRng(seed);
  const counts = [];
  for (let i = 0; i < liveDraws; i++) {
    const markings = generateMarkings(null, null, rng, colorGenotype);
    counts.push(
      (markings.faceMarking !== 'none' ? 1 : 0) +
        Object.values(markings.legMarkings).filter(word => word !== 'none').length,
    );
  }
  return counts;
}

const noneShare = counts => counts.filter(count => count === 0).length / counts.length;

const darkCarriers = {
  w20OneCopy: { W_DominantWhite: 'W20/w' },
  w20TwoCopies: { W_DominantWhite: 'W20/W20' },
  tobianoOneCopy: { TO_Tobiano: 'TO/to' },
  tobianoTwoCopies: { TO_Tobiano: 'TO/TO' },
  frameOvero: { O_FrameOvero: 'O/n' },
  splashOneCopy: { SW_SplashWhite: 'SW1/n' },
  splashTwoCopies: { SW_SplashWhite: 'SW1/SW1' },
  sabino1OneCopy: { SB1_Sabino1: 'SB1/n' },
  sabino1TwoCopies: { SB1_Sabino1: 'SB1/SB1' },
  dominantWhite: { W_DominantWhite: 'W1/w' },
  w20TwoCopiesWithTobiano: { W_DominantWhite: 'W20/W20', TO_Tobiano: 'TO/to' },
  frameWithSplash: { O_FrameOvero: 'O/n', SW_SplashWhite: 'SW1/n' },
};

describe('white-pattern genes raise the chance of face and leg white, never guarantee it', () => {
  const baseline = darkWhiteCounts({}, 20261211);

  it('a horse with none of the genes is the comparison', () => {
    expect(noneShare(baseline)).toBeGreaterThan(0);
    expect(noneShare(baseline)).toBeLessThan(1);
  });

  describe.each(Object.entries(darkCarriers))('ordinary white model: %s', (name, colorGenotype) => {
    it('some carriers get no added face or leg white, and carriers average more white', () => {
      const counts = darkWhiteCounts(colorGenotype, 20261211);
      expect(noneShare(counts)).toBeGreaterThan(0);
      expect(noneShare(counts)).toBeLessThan(noneShare(baseline));
      expect(mean(counts)).toBeGreaterThan(mean(baseline));
    });
  });

  describe('live W20 marking roll', () => {
    const liveBaseline = liveWhiteCounts({}, 20261211);
    const liveCarriers = {
      w20OneCopy: { W_DominantWhite: 'W20/w' },
      w20TwoCopies: { W_DominantWhite: 'W20/W20' },
      w20TwoCopiesWithTobiano: { W_DominantWhite: 'W20/W20', TO_Tobiano: 'TO/to' },
    };
    it.each(Object.entries(liveCarriers))(
      '%s: some carriers stay bare, and carriers average more white',
      (name, colorGenotype) => {
        const counts = liveWhiteCounts(colorGenotype, 20261211);
        expect(noneShare(counts)).toBeGreaterThan(0);
        expect(noneShare(counts)).toBeLessThan(noneShare(liveBaseline));
        expect(mean(counts)).toBeGreaterThan(mean(liveBaseline));
      },
    );
  });
});
