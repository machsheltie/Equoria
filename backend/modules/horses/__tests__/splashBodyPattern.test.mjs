/**
 * Equoria-nh9na: the hidden body pattern of a splashed white horse, after the approved note.
 * SW2 looks like SW1 on the face and the whole coat and is all white with two copies; the
 * records behind SW4 and SW8 do not support the extent they had; every pair of SW1 with
 * another variant of its gene that is born has been reported all white. No test ranks SW4 or
 * SW8. Every size is a game choice. Pure; no database. Appearance only (q410).
 */

import { describe, it, expect } from '@jest/globals';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { patternVariantPriors } from '../services/appearancePatternVariantPriors.mjs';
import { patternMolecularInput, patternVariantMeans } from '../services/appearancePatternExpressionModel.mjs';

const axes = [
  'ventralDorsalReach',
  'facialExtent',
  'distalLegExtent',
  'bellySpread',
  'boundaryCrispness',
  'eyeIntersectionLiability',
  'earDepigmentationLiability',
];
const onAxes = values => Object.fromEntries(axes.map((axis, i) => [axis, values[i]]));
/** A horse's pattern also has an axis that no variant moves. */
const onHorse = values => ({ ...onAxes(values), asymmetry: 0 });
const added = values => ({ kind: 'added', meanShift: onAxes(values) });

/** The splash pattern of a horse with these variants, one copy each unless repeated. */
function splashOf(...variantIds) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
  for (const variantId of new Set(variantIds)) {
    const { chromosome } = variantRegistry[variantId];
    genome.chromosomes[chromosome] ??= {
      copies: ['A', 'B'].map(copyId => ({ copyId, phasedVariants: [] })),
      unphasedCalls: [],
      phaseResolution: 'UNRESOLVED',
    };
    genome.chromosomes[chromosome].unphasedCalls.push({
      variantId,
      dosage: variantIds.filter(id => id === variantId).length,
      ...registryCallRepresentation(variantId),
    });
  }
  return patternVariantMeans(patternMolecularInput(genome)).byFamily.splash;
}

/** Order: body reach, face, legs, belly, edge, eye, ear. */
describe('the corrected variants', () => {
  it.each([
    ['PAX3_SW2', [1.2, 1.8, 1.4, 1.2, 1, 1.8, 0.5], 1, added([1.8, 1.4, 1.4, 1.8, 0, 0.6, 0.6])],
    ['PAX3_SW4', [1.2, 1.8, 1.4, 1.2, 0.8, 1.4, 0.5], 1.3, { kind: 'unknown' }],
    ['MITF_SW8', [1.4, 1.8, 1.4, 1.6, 0.9, 1.8, 0.6], 1.3, { kind: 'unknown' }],
  ])('%s', (variantId, values, sdScale, secondCopy) => {
    const variant = patternVariantPriors[variantId];
    expect(variant.meanShift).toEqual(onAxes(values));
    expect(variant.sdScale).toBe(sdScale);
    expect(variant.secondCopy).toEqual(secondCopy);
  });

  it('two copies of SW2 give the sum written out, more than one copy everywhere but the edge', () => {
    const one = splashOf('PAX3_SW2').meanShift;
    const two = splashOf('PAX3_SW2', 'PAX3_SW2').meanShift;
    expect(one).toEqual(onHorse([1.2, 1.8, 1.4, 1.2, 1, 1.8, 0.5]));
    expect(two).toEqual(onHorse([3, 3.2, 2.8, 3, 1, 2.4, 1.1]));
  });

  it.each(['MITF_SW3', 'MITF_SW5', 'MITF_SW6', 'MITF_SW7'])('SW1 with %s gets the extra white', partner => {
    const both = splashOf('MITF_SW1', partner);
    expect(both.interactions).toEqual([{ ruleId: 'splashSw1Compound', partner }]);
    const stronger = axis =>
      Math.max(patternVariantPriors.MITF_SW1.meanShift[axis], patternVariantPriors[partner].meanShift[axis]);
    const extra = onAxes([1.5, 1, 1, 1.5, 0, 0.5, 0.5]);
    for (const axis of axes) {
      expect(both.meanShift[axis]).toBeGreaterThan(stronger(axis) + extra[axis]);
    }
  });
});

describe('what stays as it was', () => {
  it.each([
    [['MITF_SW1'], [1.2, 1.8, 1.4, 1.2, 1.2, 1.6, 0.5], 1],
    [['MITF_SW1', 'MITF_SW1'], [2, 2.4, 2, 2, 1.2, 2.2, 0.9], 1],
    [['MITF_SW3'], [1.9, 2.3, 1.9, 1.8, 1, 1.9, 1.1], 1],
  ])('%j', (variantIds, values, sdScale) => {
    const splash = splashOf(...variantIds);
    expect(splash.meanShift).toEqual(onHorse(values));
    expect(splash.sdScale).toBe(sdScale);
  });

  it('a splash of unknown type', () => {
    const { meanShift, sdScale, secondCopy } = patternVariantPriors.splashUnknownLegacy;
    expect(meanShift).toEqual(onAxes([1.1, 1.6, 1.2, 1, 1, 1.4, 0.5]));
    expect(sdScale).toBe(1.4);
    expect(secondCopy).toEqual({ kind: 'unknown' });
  });

  it('SW1 with a variant of the other gene gets no extra', () => {
    for (const partner of ['PAX3_SW2', 'PAX3_SW4', 'PAX3_SW10']) {
      expect(splashOf('MITF_SW1', partner).interactions).toEqual([]);
    }
  });
});
