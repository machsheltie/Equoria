/**
 * Equoria-8xxnf.13 (master spec §§5.1, 6.1, 7.1-7.4): the dark ordinary-white
 * model and the permanent developmental geometry. Five correlated regional
 * liabilities with breed priors from the breed's own marking data, Mendelian
 * inheritance of breeding values only, white-pattern genes as phenotype
 * covariates, one seed that fixes every mask detail, and words read back
 * from saved geometry.
 *
 * Real code, seeded random sources, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { inverseStandardNormal } from '../services/appearanceTendencyModel.mjs';
import {
  classifyFaceMask,
  classifyLegMask,
  developOrdinaryWhiteMasks,
  faceGeometry,
  legGeometry,
  developmentNoise,
  legRegions,
  liabilityIntervalsForLiveWord,
  newDevelopmentSeed,
  ordinaryWhiteLabels,
  ordinaryWhiteRegions,
} from '../services/appearanceMarkingGeometry.mjs';
import {
  drawConditionedOrdinaryWhite,
  drawFoundationOrdinaryWhite,
  drawInheritedOrdinaryWhite,
  drawPatternEffects,
  ordinaryWhiteAdditiveCovariance,
  ordinaryWhitePatternCovariates,
  ordinaryWhitePatternFacts,
  ordinaryWhitePatternShifts,
  ordinaryWhitePriorMeans,
  ordinaryWhiteResidualCovariance,
  realizedOrdinaryWhiteLiabilities,
} from '../services/appearanceMarkingModel.mjs';

const noShift = Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 0]));
const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
const variance = values => {
  const m = mean(values);
  return values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1);
};
const correlation = (xs, ys) => {
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
  }
  return sxy / (xs.length - 1) / Math.sqrt(variance(xs) * variance(ys));
};

function liveWordsOf(masks) {
  const labels = ordinaryWhiteLabels(masks);
  return {
    face: labels.face.legacyTerm,
    ...Object.fromEntries(legRegions.map(leg => [leg, labels.legs[leg].legacyTerm])),
  };
}

describe('the regional covariance', () => {
  it('every region has founder variance 1 (breeding value plus residual)', () => {
    const additive = ordinaryWhiteAdditiveCovariance();
    const residual = ordinaryWhiteResidualCovariance();
    ordinaryWhiteRegions.forEach((_, i) => {
      expect(additive[i][i] + residual[i][i]).toBeCloseTo(1, 12);
    });
  });

  it('legs share part of their residual (whole-foal), the face does not', () => {
    const residual = ordinaryWhiteResidualCovariance();
    expect(residual[1][2]).toBeGreaterThan(0);
    expect(residual[1][2]).toBeLessThan(residual[1][1]);
    expect(residual[0][1]).toBe(0);
  });
});

describe('breed priors come from the breed’s own marking data', () => {
  it('the marked-face share and the per-leg chance set the founder means', () => {
    const { means, sources } = ordinaryWhitePriorMeans({
      markingBias: { face: { none: 0.6, star: 0.2, blaze: 0.2 }, legsGeneralProbability: 0.25 },
    });
    expect(means.face).toBeCloseTo(inverseStandardNormal(0.4), 10);
    for (const leg of legRegions) {
      expect(means[leg]).toBeCloseTo(inverseStandardNormal(0.25), 10);
      expect(sources[leg]).toBe('breedPrior');
    }
    expect(sources.face).toBe('breedPrior');
  });

  it('weights that do not sum to 1 are normalised like the live roll', () => {
    const { means } = ordinaryWhitePriorMeans({ markingBias: { face: { none: 0.3, star: 0.3 } } });
    expect(means.face).toBeCloseTo(0, 10);
  });

  it('a breed without marking data uses the live defaults; a never-marked breed stays finite', () => {
    const fallback = ordinaryWhitePriorMeans({ markingBias: null });
    expect(fallback.sources.face).toBe('populationDefault');
    expect(fallback.means.face).toBeCloseTo(inverseStandardNormal(0.4), 10);
    expect(fallback.means.frontLeft).toBeCloseTo(inverseStandardNormal(0.25), 10);
    const never = ordinaryWhitePriorMeans({ markingBias: { face: { none: 1 }, legsGeneralProbability: 0 } });
    expect(Number.isFinite(never.means.face)).toBe(true);
    expect(never.means.hindLeft).toBeLessThan(-3);
  });

  it('founders show white about as often as the breed data says', () => {
    const { means } = ordinaryWhitePriorMeans({
      markingBias: { face: { none: 0.35, star: 0.65 }, legsGeneralProbability: 0.45 },
    });
    const rng = seededRng(0x13a);
    let face = 0;
    let legs = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const drawn = drawFoundationOrdinaryWhite(means, rng);
      const liabilities = realizedOrdinaryWhiteLiabilities({ ...drawn, patternShifts: noShift });
      face += liabilities.face > 0 ? 1 : 0;
      legs += liabilities.hindRight > 0 ? 1 : 0;
    }
    expect(face / n).toBeCloseTo(0.65, 1);
    expect(legs / n).toBeCloseTo(0.45, 1);
  });
});

describe('inheritance transmits breeding values only', () => {
  const sire = { face: 1.2, frontLeft: 0.8, frontRight: 0.6, hindLeft: 0.9, hindRight: 1.1 };
  const dam = { face: -0.4, frontLeft: -1, frontRight: -0.8, hindLeft: -0.2, hindRight: 0 };

  it('foals centre on the parents’ average with ½h² Mendelian spread', () => {
    const rng = seededRng(0x5ee);
    const faces = [];
    for (let i = 0; i < 20000; i++) {
      faces.push(drawInheritedOrdinaryWhite(sire, dam, rng).breedingValues.face);
    }
    expect(mean(faces)).toBeCloseTo(0.4, 1);
    expect(variance(faces)).toBeCloseTo(0.5 * ordinaryWhiteAdditiveCovariance()[0][0], 1);
  });

  it('inbred parents narrow the Mendelian spread', () => {
    const rng = seededRng(0x1b);
    const outbred = [];
    const inbred = [];
    for (let i = 0; i < 10000; i++) {
      outbred.push(drawInheritedOrdinaryWhite(sire, dam, rng).breedingValues.frontLeft);
      inbred.push(
        drawInheritedOrdinaryWhite(sire, dam, rng, { sireInbreeding: 0.5, damInbreeding: 0.5 }).breedingValues
          .frontLeft,
      );
    }
    expect(variance(inbred)).toBeLessThan(variance(outbred) * 0.8);
  });

  it('white families have whiter foals, yet full siblings never clone one another', () => {
    const rng = seededRng(0xfa);
    const white = { face: 1.5, frontLeft: 1.2, frontRight: 1.2, hindLeft: 1.4, hindRight: 1.4 };
    const plain = { face: -1.5, frontLeft: -1.6, frontRight: -1.6, hindLeft: -1.4, hindRight: -1.4 };
    const markedShare = parents => {
      let marked = 0;
      const maskIds = new Set();
      const faces = new Set();
      for (let i = 0; i < 400; i++) {
        const drawn = drawInheritedOrdinaryWhite(parents, parents, rng);
        const seed = newDevelopmentSeed(rng);
        const masks = developOrdinaryWhiteMasks({
          seed,
          liabilities: realizedOrdinaryWhiteLiabilities({ ...drawn, patternShifts: noShift }),
        });
        marked += masks.faceMarkingMask ? 1 : 0;
        if (masks.faceMarkingMask) {
          maskIds.add(masks.faceMarkingMask.maskId);
          faces.add(classifyFaceMask(masks.faceMarkingMask).term);
        }
      }
      return { share: marked / 400, maskIds: maskIds.size, marked, faces: faces.size };
    };
    const whiteFamily = markedShare(white);
    const plainFamily = markedShare(plain);
    expect(whiteFamily.share).toBeGreaterThan(0.75);
    expect(plainFamily.share).toBeLessThan(0.25);
    // Every marked sibling has its own mask; their face words vary too.
    expect(whiteFamily.maskIds).toBe(whiteFamily.marked);
    expect(whiteFamily.faces).toBeGreaterThan(3);
  });

  it('a horse’s legs vary independently around a shared whole-foal tendency', () => {
    const rng = seededRng(0x1e6);
    const { means } = ordinaryWhitePriorMeans({});
    const left = [];
    const right = [];
    let asymmetric = 0;
    for (let i = 0; i < 5000; i++) {
      const drawn = drawFoundationOrdinaryWhite(means, rng);
      const liabilities = realizedOrdinaryWhiteLiabilities({ ...drawn, patternShifts: noShift });
      left.push(liabilities.frontLeft);
      right.push(liabilities.frontRight);
      asymmetric += liabilities.frontLeft > 0 !== liabilities.frontRight > 0 ? 1 : 0;
    }
    const r = correlation(left, right);
    expect(r).toBeGreaterThan(0.5);
    expect(r).toBeLessThan(0.95);
    expect(asymmetric).toBeGreaterThan(250);
  });
});

describe('white-pattern genes shift the carrier’s liabilities (phenotype only)', () => {
  it('reads the pattern facts from a colour genotype', () => {
    expect(
      ordinaryWhitePatternFacts({
        W_DominantWhite: 'W20/W5',
        TO_Tobiano: 'TO/to',
        O_FrameOvero: 'n/n',
        SB1_Sabino1: 'SB1/n',
        SW_SplashWhite: 'SW1/n',
      }),
    ).toEqual({
      w20Copies: 1,
      mildWhiteCopies: 0, // Equoria-lvdh1 (Q-DESK-1231 A): the two mild genes are counted apart
      dominantWhite: true,
      tobiano: true,
      frameOvero: false,
      sabino1: true,
      splash: true,
    });
    expect(ordinaryWhitePatternFacts(null)).toEqual({
      w20Copies: 0,
      mildWhiteCopies: 0,
      dominantWhite: false,
      tobiano: false,
      frameOvero: false,
      sabino1: false,
      splash: false,
    });
  });

  it('no white gene, no shift; tobiano favours legs, frame favours the face; same seed, same effect', () => {
    const rng = seededRng(0x70b);
    const none = ordinaryWhitePatternFacts({});
    let tobianoLegs = 0;
    let tobianoFace = 0;
    let frameFace = 0;
    let frameLegs = 0;
    for (let i = 0; i < 2000; i++) {
      const seed = newDevelopmentSeed(rng);
      expect(ordinaryWhitePatternShifts({ seed, facts: none })).toEqual(noShift);
      const tobiano = ordinaryWhitePatternShifts({ seed, facts: { ...none, tobiano: true } });
      const frame = ordinaryWhitePatternShifts({ seed, facts: { ...none, frameOvero: true } });
      tobianoLegs += tobiano.hindLeft;
      tobianoFace += tobiano.face;
      frameFace += frame.face;
      frameLegs += frame.hindLeft;
      expect(ordinaryWhitePatternShifts({ seed, facts: { ...none, tobiano: true } })).toEqual(tobiano);
    }
    expect(tobianoLegs).toBeGreaterThan(tobianoFace * 2);
    expect(frameFace).toBeGreaterThan(frameLegs * 2);
  });

  it('two W20 copies shift twice as far as one, from the same seed', () => {
    const seed = newDevelopmentSeed(seededRng(0x20));
    const none = ordinaryWhitePatternFacts({});
    const one = ordinaryWhitePatternShifts({ seed, facts: { ...none, w20Copies: 1 } });
    const two = ordinaryWhitePatternShifts({ seed, facts: { ...none, w20Copies: 2 } });
    for (const region of ordinaryWhiteRegions) {
      expect(two[region]).toBeCloseTo(2 * one[region], 3);
    }
  });
});

// Equoria-lvdh1: a random number the mild gene used up would move every effect drawn after it, so the
// mild gene is put first here. Then a horse without it has the effects of a list without the gene.
describe('the mild white genes use no random number of a horse without them', () => {
  const [mild] = ordinaryWhitePatternCovariates.filter(({ id }) => id === 'mildWhite');
  const others = ordinaryWhitePatternCovariates.filter(({ id }) => id !== 'mildWhite');
  const allOtherGenes = {
    W_DominantWhite: 'W20/W5',
    TO_Tobiano: 'TO/to',
    O_FrameOvero: 'O/n',
    SB1_Sabino1: 'SB1/n',
    SW_SplashWhite: 'SW1/n',
  };
  const effectsOf = (seed, colorGenotype, covariates) =>
    drawPatternEffects({ seed, facts: ordinaryWhitePatternFacts(colorGenotype), covariates });

  it('and use them for a horse with one', () => {
    const rng = seededRng(0x34);
    for (let i = 0; i < 200; i++) {
      const seed = newDevelopmentSeed(rng);
      const without = effectsOf(seed, allOtherGenes, others);
      expect(without).toHaveLength(6);
      expect(effectsOf(seed, allOtherGenes, [mild, ...others])).toEqual(without);
      expect(effectsOf(seed, allOtherGenes, undefined)).toEqual(without);
      const carrier = effectsOf(seed, { ...allOtherGenes, W_DominantWhite: 'W5/W35' }, [mild, ...others]);
      expect(carrier.map(({ id }) => id)).toContain('mildWhite');
      expect(carrier.at(-1)).not.toEqual(without.at(-1));
    }
  });
});

describe('one permanent developmental identity', () => {
  const liabilities = { face: 1.3, frontLeft: 0.9, frontRight: -0.2, hindLeft: 1.6, hindRight: 0.3 };

  it('the same seed and liabilities always give the same masks', () => {
    const seed = newDevelopmentSeed(seededRng(0xd1));
    const first = developOrdinaryWhiteMasks({ seed, liabilities });
    const again = developOrdinaryWhiteMasks({ seed, liabilities: { ...liabilities } });
    expect(again).toEqual(first);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    expect(first.legMarkingMasks.frontRight).toBeNull();
  });

  it('another seed gives other masks and ids for the same liabilities', () => {
    const rng = seededRng(0xd2);
    const a = developOrdinaryWhiteMasks({ seed: newDevelopmentSeed(rng), liabilities });
    const b = developOrdinaryWhiteMasks({ seed: newDevelopmentSeed(rng), liabilities });
    expect(a.faceMarkingMask.maskId).not.toBe(b.faceMarkingMask.maskId);
    expect(a.legMarkingMasks.hindLeft.maskId).not.toBe(b.legMarkingMasks.hindLeft.maskId);
  });

  it('a liability at or below the threshold is no white', () => {
    const noise = developmentNoise(newDevelopmentSeed(seededRng(3)));
    expect(faceGeometry(0, noise.face)).toBeNull();
    expect(legGeometry(-0.5, noise.legs.frontLeft)).toBeNull();
    expect(classifyFaceMask(null)).toEqual({ term: 'none', legacyTerm: 'none', details: {} });
  });

  it('rejects a seed that is not 32 hex digits', () => {
    expect(() => developmentNoise('abc')).toThrow('developmentSeedInvalid');
  });
});

describe('words are derived from the saved geometry (spec §7.3)', () => {
  const base = {
    maskId: 'x',
    forehead: 0,
    nasalBridge: 0,
    muzzle: 0,
    bridgeWidth: 0,
    connectedForeheadBridge: false,
    connectedBridgeMuzzle: false,
    sideBias: 0,
    edgeIrregularity: 0,
  };

  it.each([
    [{ forehead: 100 }, 'faintStar', 'star'],
    [{ forehead: 400 }, 'star', 'star'],
    [{ muzzle: 300 }, 'snip', 'snip'],
    [{ nasalBridge: 300 }, 'stripe', 'strip'],
    [{ forehead: 400, nasalBridge: 300 }, 'interruptedStripe', 'strip'],
    [{ forehead: 400, nasalBridge: 700, connectedForeheadBridge: true }, 'connectedStarStripe', 'strip'],
    [
      { forehead: 400, nasalBridge: 700, muzzle: 300, connectedForeheadBridge: true, connectedBridgeMuzzle: true },
      'connectedStarStripeSnip',
      'strip',
    ],
    [{ forehead: 600, nasalBridge: 800, connectedForeheadBridge: true, bridgeWidth: 400 }, 'blaze', 'blaze'],
    [{ forehead: 600, nasalBridge: 800, connectedForeheadBridge: true, bridgeWidth: 700 }, 'wideBlaze', 'blaze'],
    [{ forehead: 600, nasalBridge: 900, connectedForeheadBridge: true, bridgeWidth: 900 }, 'baldFace', 'blaze'],
  ])('face %o reads as %s (live %s)', (geometry, term, legacyTerm) => {
    const words = classifyFaceMask({ ...base, ...geometry });
    expect(words.term).toBe(term);
    expect(words.legacyTerm).toBe(legacyTerm);
  });

  it('a star with a separate snip keeps the snip as a detail', () => {
    expect(classifyFaceMask({ ...base, forehead: 400, muzzle: 200 }).details).toEqual({ separateSnip: true });
  });

  it.each([
    [30, 'heel', 'coronet'],
    [100, 'coronet', 'coronet'],
    [200, 'halfPastern', 'pastern'],
    [300, 'pastern', 'pastern'],
    [400, 'fetlock', 'sock'],
    [550, 'sock', 'sock'],
    [700, 'stocking', 'stocking'],
    [950, 'highStocking', 'stocking'],
  ])('a leg boundary at %d reads as %s (live %s)', (height, term, legacyTerm) => {
    expect(
      classifyLegMask({ maskId: 'x', height, medialLateralSkew: 0, boundaryIrregularity: 0, ermineSpots: 0 }),
    ).toEqual({
      term,
      legacyTerm,
    });
  });

  it('founders with the live default odds look like the live rolls (about 4:3:2:1 faces and legs)', () => {
    const rng = seededRng(0xca1);
    const { means } = ordinaryWhitePriorMeans({});
    const counts = { face: {}, leg: {} };
    for (let i = 0; i < 20000; i++) {
      const drawn = drawFoundationOrdinaryWhite(means, rng);
      const words = liveWordsOf(
        developOrdinaryWhiteMasks({
          seed: newDevelopmentSeed(rng),
          liabilities: realizedOrdinaryWhiteLiabilities({ ...drawn, patternShifts: noShift }),
        }),
      );
      counts.face[words.face] = (counts.face[words.face] ?? 0) + 1;
      counts.leg[words.frontLeft] = (counts.leg[words.frontLeft] ?? 0) + 1;
    }
    const share = (map, word) => map[word] / (20000 - map.none);
    expect(share(counts.face, 'star')).toBeCloseTo(0.4, 1);
    expect(share(counts.face, 'strip')).toBeCloseTo(0.3, 1);
    expect(share(counts.face, 'blaze')).toBeCloseTo(0.2, 1);
    expect(share(counts.face, 'snip')).toBeCloseTo(0.1, 1);
    expect(share(counts.leg, 'coronet')).toBeCloseTo(0.4, 1);
    expect(share(counts.leg, 'pastern')).toBeCloseTo(0.3, 1);
    expect(share(counts.leg, 'sock')).toBeCloseTo(0.2, 1);
    expect(share(counts.leg, 'stocking')).toBeCloseTo(0.1, 1);
  });
});

describe('liabilities that show a live word', () => {
  it('every point of every interval reads as the word, for every live word and region', () => {
    const rng = seededRng(0x1a7);
    const words = { face: ['star', 'strip', 'blaze', 'snip'], leg: ['coronet', 'pastern', 'sock', 'stocking'] };
    for (let i = 0; i < 12; i++) {
      const seed = newDevelopmentSeed(rng);
      const noise = developmentNoise(seed);
      for (const region of ordinaryWhiteRegions) {
        for (const word of region === 'face' ? words.face : words.leg) {
          for (const [low, high] of liabilityIntervalsForLiveWord({ seed, region, liveWord: word })) {
            const top = Number.isFinite(high) ? high : low + 3;
            for (const t of [low, (low + top) / 2, top]) {
              const read =
                region === 'face'
                  ? classifyFaceMask(faceGeometry(t, noise.face)).legacyTerm
                  : classifyLegMask(legGeometry(t, noise.legs[region])).legacyTerm;
              expect(read).toBe(word);
            }
          }
        }
      }
    }
  });

  it('none is everything at or below the threshold; leg words are reachable for every seed', () => {
    const seed = newDevelopmentSeed(seededRng(9));
    expect(liabilityIntervalsForLiveWord({ seed, region: 'face', liveWord: 'none' })).toEqual([[-Infinity, 0]]);
    for (const word of ['coronet', 'pastern', 'sock']) {
      expect(liabilityIntervalsForLiveWord({ seed, region: 'hindLeft', liveWord: word })).toHaveLength(1);
    }
    expect(liabilityIntervalsForLiveWord({ seed, region: 'hindLeft', liveWord: 'stocking' })[0][1]).toBe(Infinity);
  });

  it('a conditioned draw lands every region in its intervals and keeps the prior’s correlations', () => {
    const rng = seededRng(0xc0d);
    const { means } = ordinaryWhitePriorMeans({});
    const whiteLegs = {
      face: [[-Infinity, 0]],
      frontLeft: [[1.3, Infinity]],
      frontRight: [[0.2, 0.5]],
      hindLeft: [[1, Infinity]],
      hindRight: [[0.05, 0.3]],
    };
    const bareLegs = {
      ...whiteLegs,
      frontLeft: [[-Infinity, 0]],
      frontRight: [[-Infinity, 0]],
      hindLeft: [[-Infinity, 0]],
      hindRight: [[-Infinity, 0]],
    };
    const faceBreedingValue = intervals => {
      const values = [];
      for (let i = 0; i < 300; i++) {
        const drawn = drawConditionedOrdinaryWhite({ centre: means, intervals, rng });
        const sums = realizedOrdinaryWhiteLiabilities({ ...drawn, patternShifts: noShift });
        for (const region of ordinaryWhiteRegions) {
          const [[low, high]] = intervals[region];
          expect(sums[region]).toBeGreaterThanOrEqual(low - 2e-4);
          expect(sums[region]).toBeLessThanOrEqual(high + 2e-4);
        }
        values.push(drawn.breedingValues.face);
      }
      return mean(values);
    };
    // Same unmarked face either way: white legs still raise the face's
    // breeding value through the face-leg genetic correlation.
    expect(faceBreedingValue(whiteLegs)).toBeGreaterThan(faceBreedingValue(bareLegs) + 0.2);
  });
});
