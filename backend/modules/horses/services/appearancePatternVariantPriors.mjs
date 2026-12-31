/**
 * appearancePatternVariantPriors.mjs
 *
 * Genetics Equoria-8xxnf.14 (master spec §§8.1, 8.3, §19): the
 * variant-specific white-pattern priors. Dark until the cutover (q404, q440);
 * appearance only (q410).
 *
 * Every carried variant selects a prior: a mean shift and a spread on its
 * family's axes. W variants without a published regional distribution use
 * the documented family prior named by their registry phenotype range;
 * SW1-SW10, EDXW1-3, SB1 and W20 each have their own; known cis haplotypes
 * have a joint prior. Every value is a gameplay approximation.
 *
 * Pure data; no database access.
 */

import { deepFreeze } from './appearancePatternExpressionPriors.mjs';

/**
 * Documented KIT-white family priors, named by the registry phenotype range
 * of the variants that use them. nearWhiteLiability above 0 realizes as a
 * near-white horse with retained pigment islands.
 */
export const kitWhiteProfiles = deepFreeze({
  allOrNearWhite: {
    facialWhite: 2.5,
    legWhite: 2.5,
    bellySpotting: 2.5,
    bodyPatchExtent: 2.5,
    nearWhiteLiability: 2.5,
  },
  extensiveToAllWhite: {
    facialWhite: 2.2,
    legWhite: 2.2,
    bellySpotting: 2.2,
    bodyPatchExtent: 2,
    nearWhiteLiability: 0.8,
  },
  sabinoToAllWhite: {
    facialWhite: 2,
    legWhite: 2,
    bellySpotting: 1.8,
    bodyPatchExtent: 1.5,
    roaningTicking: 0.4,
    boundaryIrregularity: 0.8,
    nearWhiteLiability: 0,
  },
  sabinoToExtensive: {
    facialWhite: 1.8,
    legWhite: 1.8,
    bellySpotting: 1.6,
    bodyPatchExtent: 1.2,
    roaningTicking: 0.5,
    boundaryIrregularity: 0.8,
    nearWhiteLiability: -1,
  },
  sabinoLike: {
    facialWhite: 1.4,
    legWhite: 1.4,
    bellySpotting: 1,
    bodyPatchExtent: 0.4,
    roaningTicking: 0.6,
    boundaryIrregularity: 0.9,
    nearWhiteLiability: -2,
  },
  subtleVariable: {
    facialWhite: 0.5,
    legWhite: 0.5,
    bellySpotting: 0.2,
    bodyPatchExtent: -1,
    roaningTicking: -1,
    nearWhiteLiability: -3,
  },
  increasedMeanWhite: {
    facialWhite: 0.8,
    legWhite: 0.8,
    bellySpotting: 0.4,
    bodyPatchExtent: 0.2,
    nearWhiteLiability: -2.5,
  },
  compoundDependent: {
    facialWhite: 1.4,
    legWhite: 1.4,
    bellySpotting: 1,
    bodyPatchExtent: 0.6,
    nearWhiteLiability: -1.5,
  },
  roanSabino: {
    facialWhite: 1,
    legWhite: 1,
    bellySpotting: 0.6,
    roaningTicking: 1.8,
    nearWhiteLiability: -2,
  },
});

const kitWhiteProfileMembers = {
  allOrNearWhite: [
    'KIT_W1',
    'KIT_W2',
    'KIT_W3',
    'KIT_W4',
    'KIT_W7',
    'KIT_W9',
    'KIT_W11',
    'KIT_W14',
    'KIT_W16',
    'KIT_W17_E667D',
    'KIT_W17_L674P',
    'KIT_W23',
    'KIT_W24',
    'KIT_W25',
    'KIT_W27',
  ],
  extensiveToAllWhite: ['KIT_W13', 'KIT_W30', 'KIT_W38'],
  sabinoToAllWhite: ['KIT_W6'],
  sabinoToExtensive: ['KIT_W5', 'KIT_W10'],
  sabinoLike: [
    'KIT_W8',
    'KIT_W12',
    'KIT_W18',
    'KIT_W21',
    'KIT_W26',
    'KIT_W28',
    'KIT_W31',
    'KIT_W33',
  ],
  subtleVariable: ['KIT_W32', 'KIT_W34'],
  increasedMeanWhite: ['KIT_W35'],
  compoundDependent: ['KIT_W37'],
  roanSabino: ['KIT_W39'],
};

/**
 * prior(family, meanShift, options): one variant-specific prior.
 *   sdScale    multiplies the family residual spread for carriers.
 *   secondCopy what a second copy of the same unit does: 'added' (its own
 *              shift), or 'unknown' (half the first copy's shift, spec §19
 *              evidence rule).
 */
const prior = (
  family,
  meanShift,
  { basis, profileId = null, sdScale = 1, secondCopy = null, role = 'pattern' },
) => ({
  family,
  profileId,
  role,
  meanShift,
  sdScale,
  secondCopy: secondCopy ?? { kind: 'unknown' },
  basis,
  calibrationStatus: 'gameplayApproximation',
});

/**
 * W32, W34 and W35 (Equoria-vt530): horses with two copies are colored, with as much white as
 * with one or a little more. The second copy adds half of the white the first one adds, and
 * takes none away where the first one's value is below zero.
 */
const mildSecondCopies = Object.fromEntries(
  ['subtleVariable', 'increasedMeanWhite'].flatMap(profileId => {
    const added = Object.entries(kitWhiteProfiles[profileId]).filter(([, shift]) => shift > 0);
    const meanShift = Object.fromEntries(added.map(([axisId, shift]) => [axisId, shift / 2]));
    return kitWhiteProfileMembers[profileId].map(id => [id, { kind: 'added', meanShift }]);
  }),
);

const kitWhitePriors = Object.fromEntries(
  Object.entries(kitWhiteProfileMembers).flatMap(([profileId, ids]) =>
    ids.map(id => [
      id,
      prior('kitWhite', kitWhiteProfiles[profileId], {
        profileId,
        basis: `registry phenotype range (${profileId}); documented family prior`,
        secondCopy: mildSecondCopies[id],
      }),
    ]),
  ),
);

/**
 * The look of a W22 chromosome (Equoria-vt530). W22 has only been found with W20 on the same
 * chromosome, so what was measured is the two together: 15 to 100 percent white. W22 without
 * W20 has never been seen and takes the same values.
 */
const w22ChromosomeShift = {
  facialWhite: 2.2,
  legWhite: 2.2,
  bellySpotting: 2,
  bodyPatchExtent: 1.5,
  roaningTicking: 0.5,
  boundaryIrregularity: 0.8,
  nearWhiteLiability: -0.3,
};

const sw = (reach, face, legs, belly, crisp, eye, ear, extra = {}) => ({
  ventralDorsalReach: reach,
  facialExtent: face,
  distalLegExtent: legs,
  bellySpread: belly,
  boundaryCrispness: crisp,
  eyeIntersectionLiability: eye,
  earDepigmentationLiability: ear,
  ...extra,
});

const swPrior = (meanShift, basis, options = {}) =>
  prior('splash', meanShift, { basis, ...options });

const edxw = (face, legs, belly, eye) => ({
  facialWhite: face,
  legWhite: legs,
  bellyBodySpotting: belly,
  eyeIntersectionLiability: eye,
});

const roan = (density, head, legs, maneTail) => ({
  interspersedWhiteDensity: density,
  headPigmentRetention: head,
  lowerLegPigmentRetention: legs,
  maneTailPigmentRetention: maneTail,
});

export const patternVariantPriors = deepFreeze({
  KIT_TO: prior(
    'tobiano',
    {
      totalWhiteLiability: 1,
      dorsalCrossingSpan: 1.2,
      headPigmentRetention: 1.5,
      distalLegWhite: 1.5,
      boundaryRegularity: 1,
      inkSpotLiability: -1.5,
    },
    {
      basis: 'TO: dorsal-crossing white, white legs, dark head; extent quantitative',
      secondCopy: { kind: 'added', meanShift: { totalWhiteLiability: 0.3, inkSpotLiability: 2 } },
    },
  ),
  EDNRB_O: prior(
    'frameOvero',
    {
      lateralBodyExtent: 1,
      dorsalAvoidanceStrength: 2,
      neckChestSpread: 0.6,
      facialExtent: 1.3,
      legPigmentRetention: 2,
      boundaryIrregularity: 1,
    },
    { basis: 'EDNRB O heterozygote: variable lateral frame; O/O re-rolls before birth (q394)' },
  ),
  KIT_SB1: prior(
    'kitWhite',
    {
      facialWhite: 1.3,
      legWhite: 1.5,
      bellySpotting: 0.8,
      bodyPatchExtent: -0.3,
      roaningTicking: 0.8,
      boundaryIrregularity: 1,
      nearWhiteLiability: -2.5,
    },
    {
      basis:
        'SB1: one copy variable, often modest: irregular face, leg and belly white with roaning; two copies white',
      secondCopy: {
        kind: 'added',
        meanShift: {
          facialWhite: 1,
          legWhite: 1,
          bellySpotting: 1.4,
          bodyPatchExtent: 0.7,
          roaningTicking: 0.4,
          nearWhiteLiability: 4,
        },
      },
    },
  ),
  ...kitWhitePriors,
  KIT_W15: prior(
    'kitWhite',
    { ...kitWhiteProfiles.sabinoToAllWhite, nearWhiteLiability: -0.7 },
    {
      basis:
        'W15: one copy sabino-like to all white, the first horse partly white; two copies white',
      secondCopy: {
        kind: 'added',
        meanShift: {
          facialWhite: 1,
          legWhite: 1,
          bellySpotting: 0.9,
          bodyPatchExtent: 0.75,
          roaningTicking: 0.2,
          boundaryIrregularity: 0.4,
          nearWhiteLiability: 2,
        },
      },
    },
  ),
  KIT_W19: prior(
    'kitWhite',
    {
      facialWhite: 2,
      legWhite: 1.8,
      bellySpotting: 1.5,
      bodyPatchExtent: 0.8,
      boundaryIrregularity: 0.6,
      nearWhiteLiability: -1,
    },
    {
      basis:
        'W19: bald face, extended leg white, irregular belly spots; two copies white (few horses)',
      secondCopy: {
        kind: 'added',
        meanShift: {
          facialWhite: 1,
          legWhite: 0.9,
          bellySpotting: 0.75,
          bodyPatchExtent: 0.4,
          boundaryIrregularity: 0.3,
          nearWhiteLiability: 1.6,
        },
      },
    },
  ),
  KIT_W22: prior('kitWhite', w22ChromosomeShift, {
    basis:
      'W22: only ever found with W20 on its chromosome; the values measured for the two together',
  }),
  KIT_W20: prior(
    'kitWhite',
    {
      facialWhite: 0.4,
      legWhite: 0.4,
      bellySpotting: 0.15,
      bodyPatchExtent: -1.5,
      roaningTicking: -1.5,
      nearWhiteLiability: -3.5,
    },
    {
      profileId: 'whiteEnhancer',
      role: 'enhancer',
      sdScale: 1.3,
      basis:
        'W20: none or minimal to sabino-like, broad subtle distribution; enhances other KIT and HPS5 white; never generic dominant white',
      secondCopy: { kind: 'added', meanShift: { facialWhite: 0.3, legWhite: 0.3 } },
    },
  ),
  kitWhiteUnknownLegacy: prior(
    'kitWhite',
    {
      facialWhite: 1.2,
      legWhite: 1.2,
      bellySpotting: 0.8,
      bodyPatchExtent: 0.5,
      nearWhiteLiability: -1,
    },
    { sdScale: 1.5, basis: 'unresolved legacy W call; wide family prior' },
  ),
  MITF_SW1: swPrior(
    sw(1.2, 1.8, 1.4, 1.2, 1.2, 1.6, 0.5),
    'SW1: classic splash, eye-intersecting white common',
    {
      secondCopy: { kind: 'added', meanShift: sw(0.8, 0.6, 0.6, 0.8, 0, 0.6, 0.4) },
    },
  ),
  PAX3_SW2: swPrior(
    sw(1.2, 1.8, 1.4, 1.2, 1, 1.8, 0.5),
    'SW2: like SW1 on the face and the whole coat; two copies reported all white',
    {
      secondCopy: { kind: 'added', meanShift: sw(1.8, 1.4, 1.4, 1.8, 0, 0.6, 0.6) },
    },
  ),
  MITF_SW3: swPrior(sw(1.9, 2.3, 1.9, 1.8, 1, 1.9, 1.1), 'SW3: extensive splash'),
  PAX3_SW4: swPrior(
    sw(1.2, 1.8, 1.4, 1.2, 0.8, 1.4, 0.5),
    'SW4: one family of five, four with a broad blaze and one nearly plain; no known rank',
    { sdScale: 1.3 },
  ),
  MITF_SW5: swPrior(sw(1, 1.5, 1.1, 0.9, 1.1, 1.7, 0.4), 'SW5: blue eyes reported'),
  MITF_SW6: swPrior(sw(1.1, 1.6, 1.2, 1, 1, 1.4, 0.5), 'SW6: splash; near-white with SW1'),
  MITF_SW7: swPrior(sw(1, 1.5, 1.2, 1, 1, 1.3, 0.5), 'SW7: splash; near-white with SW1'),
  MITF_SW8: swPrior(
    sw(1.4, 1.8, 1.4, 1.6, 0.9, 1.8, 0.6),
    'SW8: one stallion with belly patches and a W20; its nearly white foal had W20 and W22 too',
    { sdScale: 1.3 },
  ),
  MITF_SW9: swPrior(sw(1, 1.4, 1, 0.9, 1.1, 1.5, 0.4), 'SW9: blue eyes and splash'),
  PAX3_SW10: swPrior(sw(1.3, 1.7, 1.3, 1.1, 1, 1.6, 0.6), 'SW10: blue eyes and splash'),
  MITF_Mac: swPrior(
    sw(1.5, 1.5, 1.5, 1.5, 0.6, 1, 0.6),
    'Macchiato: single de novo case; white spotting only',
    { sdScale: 1.5 },
  ),
  splashUnknownLegacy: swPrior(sw(1.1, 1.6, 1.2, 1, 1, 1.4, 0.5), 'unresolved legacy splash call', {
    sdScale: 1.4,
  }),
  HPS5_EDXW1: prior('edenWhite', edxw(1, 0.9, 0.6, 0.3), {
    basis: 'EDXW1: variable regional white (McFadden 2024 cohort)',
    secondCopy: { kind: 'added', meanShift: edxw(0.6, 0.6, 0.6, 0.2) },
  }),
  HPS5_EDXW2: prior('edenWhite', edxw(1.3, 1.2, 1, 0.5), {
    basis: 'EDXW2: variable regional white; two copies re-roll before birth (q416)',
  }),
  HPS5_EDXW3: prior('edenWhite', edxw(0.8, 1.1, 0.5, 0.2), {
    basis: 'EDXW3: variable regional white, legs over face',
    secondCopy: { kind: 'added', meanShift: edxw(0.5, 0.6, 0.5, 0.2) },
  }),
  TRPM1_LP: prior(
    'leopardComplex',
    {
      whiteExtent: 0.5,
      blanketExtent: 1,
      spotDensity: 1,
      spotContrast: 1,
      mottledSkinExpression: 1.5,
      scleraExpression: 1.5,
      hoofStripingExpression: 1.2,
    },
    {
      basis: 'LP: incomplete dominant leopard-complex switch; LP/LP has few or no spots',
      secondCopy: {
        kind: 'added',
        meanShift: { spotDensity: -3, mottledSkinExpression: 0.5, scleraExpression: 0.5 },
      },
    },
  ),
  RFWD3_PATN1: prior(
    'leopardComplex',
    { whiteExtent: 1.8, blanketExtent: 1.5 },
    {
      role: 'modifier',
      basis: 'PATN1: raises leopard white extent only with LP',
      // Nothing measured says a second copy adds white (Equoria-yew2m). Empty on purpose: without
      // an entry the second copy would add half of the first one's shift.
      secondCopy: { kind: 'added', meanShift: {} },
    },
  ),
  KIT_RN1: prior('classicRoan', roan(1.5, 1.5, 1.5, 1.2), {
    basis: 'RN1 marker haplotype; multi-breed',
  }),
  KIT_RN2: prior('classicRoan', roan(1.4, 1.6, 1.4, 1.3), {
    basis: 'RN2 marker haplotype; North American stock',
  }),
  KIT_RN3: prior('classicRoan', roan(1.6, 1.4, 1.5, 1.1), {
    basis: 'RN3 marker haplotype; Quarter/Paint samples',
  }),
  roanUnknownKit: prior('classicRoan', roan(1.5, 1.5, 1.5, 1.2), {
    sdScale: 1.4,
    basis: 'unexplained classic roan; wide family prior',
  }),
});

/** Cis haplotypes with their own joint prior (spec §8.3 step 3). */
export const patternHaplotypePriors = deepFreeze({
  KIT_W17: prior('kitWhite', kitWhiteProfiles.allOrNearWhite, {
    profileId: 'allOrNearWhite',
    basis: 'W17 is one two-missense haplotype: all or near-white',
  }),
  KIT_W20_W22: prior('kitWhite', w22ChromosomeShift, {
    basis: 'W22 documented with W20 in cis: W22 extent, W20 enhancing on the same chromosome',
  }),
  KIT_W32_W35: prior(
    'kitWhite',
    {
      facialWhite: 1,
      legWhite: 1,
      bellySpotting: 0.6,
      bodyPatchExtent: 0.3,
      nearWhiteLiability: -2,
    },
    { basis: 'W35 may be cis with W32: increased mean white' },
  ),
  KIT_W35_W37: prior(
    'kitWhite',
    {
      facialWhite: 2,
      legWhite: 2,
      bellySpotting: 1.8,
      bodyPatchExtent: 1.4,
      nearWhiteLiability: 0.5,
    },
    { basis: 'W35+W37 founder chromosome: W37 near or all white in this compound background' },
  ),
});

/** Interaction rules between units (spec §8.3 step 3). Factors scale means. */
export const patternInteractionRules = deepFreeze({
  w20Enhancer: {
    family: 'kitWhite',
    meanFactor: 1.2,
    // Added to nearWhiteLiability after the factor (Equoria-vt530); of several partners the
    // largest, once. SB1: however the two are arranged. The W partners: only with W20 on the
    // chromosome across from them, because nothing is reported for the other arrangement.
    // KIT_W22 stands for the chromosome with W20 and W22 too. Beside that chromosome SB1 gets its
    // amount even without another W20, and no factor: it is already in the joined value.
    nearWhiteShift: {
      anyArrangement: { KIT_SB1: 1.6 },
      oppositeChromosome: { KIT_W5: 2.3, KIT_W10: 2, KIT_W22: 1.7 },
    },
    calibrationStatus: 'gameplayApproximation',
    basis:
      'W20 with SB1 or another W variant (either phase) scales the partner white up; its own subtle shift is not added',
  },
  w20EdenEnhancer: {
    family: 'edenWhite',
    meanFactor: 1.25,
    calibrationStatus: 'gameplayApproximation',
    basis: 'W20 with an HPS5 Eden White variant raises regional white',
  },
  splashSw1Compound: {
    family: 'splash',
    partners: ['MITF_SW3', 'MITF_SW5', 'MITF_SW6', 'MITF_SW7'],
    meanShift: sw(1.5, 1, 1, 1.5, 0, 0.5, 0.5),
    calibrationStatus: 'gameplayApproximation',
    basis: 'SW1 with SW3, SW5, SW6 or SW7: nearly or all-white horses documented',
  },
  secondUnitShare: {
    share: 0.25,
    calibrationStatus: 'gameplayApproximation',
    basis:
      'several units in one family: the strongest shift per axis plus a quarter of the next; never a plain sum',
  },
});
