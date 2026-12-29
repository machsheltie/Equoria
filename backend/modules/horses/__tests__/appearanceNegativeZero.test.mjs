/**
 * Equoria-afek8: a tiny negative value rounds to -0 in JavaScript, and the
 * database stores it as 0, so a record in memory did not equal the stored one.
 * Every appearance rounding that feeds a stored record gives 0 instead. Each
 * input below is a real draw, from a random source that lands just under zero.
 */

import { describe, it, expect } from '@jest/globals';
import { drawFoundationPigment, drawInheritedPigment, pigmentTraits } from '../services/appearancePigmentModel.mjs';
import { drawBoundedFoundationPigment } from '../services/appearancePigmentConditionedDraw.mjs';
import { drawFoundationOrdinaryWhite, drawInheritedOrdinaryWhite } from '../services/appearanceMarkingModel.mjs';
import {
  developmentNoise,
  developOrdinaryWhiteMasks,
  legRegions,
  maskIdFor,
  ordinaryWhiteRegions,
} from '../services/appearanceMarkingGeometry.mjs';
import {
  foundationPatternExpressionGenome,
  inheritedPatternExpressionGenome,
} from '../services/appearancePatternExpressionModel.mjs';
import { drawTendencyAround } from '../services/appearanceTendencyModel.mjs';

/** A uniform draw just under one half: a normal deviate just under zero. */
const justUnderHalf = () => 0.499999;
/** Box-Muller's cosine lands just under zero for this uniform value. */
const justPastQuarter = () => 0.2500001;
/** A developmental seed whose face side bias is a tiny negative. */
const faceSeed = '000000000000000000000000000004dd';

const zeros = keys => Object.fromEntries(keys.map(key => [key, 0]));
const negativeZeros = value => {
  if (Object.is(value, -0)) {
    return 1;
  }
  return value && typeof value === 'object'
    ? Object.values(value).reduce((sum, inner) => sum + negativeZeros(inner), 0)
    : 0;
};

describe('appearance records never hold -0', () => {
  it.each([
    ['a founder’s pigment', () => drawFoundationPigment(zeros(pigmentTraits), justUnderHalf)],
    ['a foal’s pigment', () => drawInheritedPigment(zeros(pigmentTraits), zeros(pigmentTraits), justUnderHalf)],
    [
      'pigment drawn inside a band',
      () => drawBoundedFoundationPigment(zeros(pigmentTraits), { eumelaninDepth: [0, 1000] }, justUnderHalf),
    ],
    ['a founder’s ordinary white', () => drawFoundationOrdinaryWhite(zeros(ordinaryWhiteRegions), justUnderHalf)],
    [
      'a foal’s ordinary white',
      () => drawInheritedOrdinaryWhite(zeros(ordinaryWhiteRegions), zeros(ordinaryWhiteRegions), justUnderHalf),
    ],
    ['a founder’s pattern expression', () => foundationPatternExpressionGenome(justPastQuarter)],
    [
      'a foal’s pattern expression',
      () => inheritedPatternExpressionGenome({ byFamily: {} }, { byFamily: {} }, justPastQuarter),
    ],
  ])('%s', (_label, draw) => {
    expect(negativeZeros(draw())).toBe(0);
  });

  it('a tendency drawn around zero', () => {
    expect(drawTendencyAround(0, justUnderHalf)).toBe(0);
  });

  it('the developmental noise of a marking', () => {
    expect(developmentNoise(faceSeed).face.sideBias).toBe(0);
  });

  // The id was recorded from the code before the fix, when sideBias was -0.
  it('a saved mask keeps the id it had while its side bias was -0', () => {
    const liabilities = { face: 1, ...zeros(legRegions) };
    const mask = developOrdinaryWhiteMasks({ seed: faceSeed, liabilities }).faceMarkingMask;
    expect(mask.maskId).toBe('faceMask8aa60365a393838e88e2');
    expect(maskIdFor(faceSeed, 'face', { ...mask, sideBias: -0 })).toBe(mask.maskId);
    expect(negativeZeros(mask)).toBe(0);
  });
});
