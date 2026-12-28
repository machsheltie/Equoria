/**
 * appearanceHairPhenotype.mjs
 *
 * Genetics Equoria-8xxnf.16 (master spec §§4.7, 7.4, 10.2, 16): what a horse's
 * hair looks like, and what a player may be told about it. No route, controller
 * or live colour file calls it. Its callers are horseHairLines.mjs (the mane, tail
 * and feathering words, which may be shown before the cutover, Q-DESK-1012 A),
 * vetAppearanceView.mjs and appearanceFamilyPreview.mjs (both dark until the
 * cutover: q404, q440, Q-GEN-CUTOVER).
 *
 * The look is fixed at birth (owner ruling Q-DESK-643 A): it reads only the
 * horse's hidden hair block (appearanceHairModel.mjs) and its molecular
 * interpretation (the slice 3 molecular resolver's output). There is no season,
 * age, grooming, breakage, rubbing or clipping input.
 *
 * Molecular overrides, from the evidence in
 * Equoria-Vault/06_Handoffs/Dot_Tasks/KIT_Phase_and_Hair_Texture_Evidence.md:
 *   - KRT25 p.R89H (autosomal): one copy makes a curly coat with thinner hair;
 *     two copies thin the mane, tail and forelock further ("more reduction",
 *     not tighter curls). KRT25 decides the curl quality when SP6 is also
 *     present (double heterozygotes looked KRT25-like).
 *   - SP6 p.G364S (autosomal): one or two copies make a curly coat without the
 *     KRT25 thinning.
 *   - Without either, the inherited wave tendency gives a straight or wavy
 *     coat, never a curly one: there is no generic curly allele, and unexplained
 *     curly lineages stay on the research watch.
 *   - BR1 (MBTPS2, X-linked): a mare with one copy shows the striped hair
 *     texture; a male with the variant, or a mare with two copies, has a sparse
 *     mane and tail without stripes. The exact stripe field comes from the
 *     horse's permanent developmental seed, so it never changes and is never
 *     inherited (§7.4).
 *   - No Naked Foal or other health outcome (q410).
 *
 * Disclosure (q274, q419, Q-GEN-VET-DISPLAY): the look (observation) is always
 * visible, in authored words. Breeding estimates are Low / Average / High with
 * a confidence word, and only after the horse's paid Genetic Testing. A DNA
 * result is shown only after that test, for a gene whose own evidence is
 * established (isEstablishedVariant). Whether a real laboratory sells the test
 * does not matter: the game's vet is the only reveal (q274). Never a number, a
 * genotype, a breed odd or a code name.
 */

import {
  hairTraitDefinitions,
  readHairBlock,
  realizedHairScores,
  seededHairRandom,
  hairScore,
} from './appearanceHairModel.mjs';
import { getVariant } from './appearanceVariantRegistry.mjs';
import { readFacialFurnishingsBlock, readLongHairDetailBlock } from './appearanceDetailReaders.mjs';

const lengthSteps = ['short', 'medium', 'long', 'veryLong'];
const densitySteps = ['sparse', 'thin', 'full', 'heavy'];

const stepFor = (score, cuts, steps) => steps[cuts.filter(cut => score >= cut).length];
const lengthOf = score => stepFor(score, [350, 600, 800], lengthSteps);
const densityOf = score => stepFor(score, [300, 430, 700], densitySteps);
const featheringOf = score =>
  stepFor(score, [550, 700, 850], ['none', 'light', 'moderate', 'heavy']);
const sheenOf = score => stepFor(score, [650, 850], ['ordinary', 'glossy', 'metallic']);
const fullnessOf = value =>
  stepFor(value, [-1.5, -0.5, 0.5, 1.5], ['absent', 'light', 'moderate', 'full', 'pronounced']);
const whiskerLengthOf = value => stepFor(value, [-0.75, 0.75], ['short', 'medium', 'long']);
const whiskerThicknessOf = value => stepFor(value, [-0.75, 0.75], ['fine', 'medium', 'thick']);
const whiskerDensityOf = value => stepFor(value, [-0.75, 0.75], ['sparse', 'ordinary', 'dense']);
const detailLengthOf = value => stepFor(value, [-1, 0.5, 1.5], lengthSteps);
const finenessOf = value =>
  stepFor(value, [-1.5, -0.5, 0.5, 1.5], ['silky', 'fine', 'medium', 'coarse', 'wiry']);

/** Realized wave score at and above which a coat with no curly gene is wavy. */
export const wavyCoatScore = 650;
/** Realized upright-mane score at and above which the mane stands up. */
export const uprightManeScore = 750;

const stripeRegions = [
  'neck',
  'shoulder',
  'barrel',
  'hindquarters',
  'upperForeleg',
  'upperHindleg',
];

/**
 * The exact BR1 stripe field of a developmental seed: 8-14 irregular vertical
 * bands, each with its body region, place (0-100) and width. The same seed
 * always gives the same field.
 *
 * @param {string} seed
 * @returns {{ region: string, position: number, width: number }[]}
 */
export function brindleStripeField(seed) {
  const rng = seededHairRandom(seed, 'brindleStripes');
  const count = 8 + Math.floor(rng() * 7);
  return Array.from({ length: count }, () => ({
    region: stripeRegions[Math.floor(rng() * stripeRegions.length)],
    position: Math.round(rng() * 100),
    width: 2 + Math.floor(rng() * 5),
  }));
}

/** Whether a value is a number of copies the resolver can give: whole, from least to most. */
const isCopyCount = (value, most, least = 0) =>
  Number.isInteger(value) && value >= least && value <= most;

/**
 * BR1 copies, or null when they cannot be read. The resolver lists BR1 once with
 * its copies, or nothing at all; it is the only brindle variant. An entry that is
 * anything else is damage, never "no brindle". BR1 sits on the X, so a male has at
 * most one copy.
 */
function copiesOfBr1(brindle, sex) {
  const { present, variants } = brindle ?? {};
  if (!Array.isArray(variants) || variants.length > 1) {
    return null;
  }
  const isListed = variants.length === 1;
  if (present !== undefined && present !== isListed) {
    return null;
  }
  if (!isListed) {
    return 0;
  }
  const [entry] = variants;
  const isReadable =
    entry?.variantId === 'MBTPS2_BR1' && isCopyCount(entry.copies, sex === 'XY' ? 1 : 2, 1);
  return isReadable ? entry.copies : null;
}

/** Every channel an unreadable old color pair can leave open in the resolver's output. */
const openableChannels = new Set([
  'extension',
  'agouti',
  'cream',
  'pearl',
  'snowdrop',
  'sunshine',
  'trueDun',
  'nonDunPrimitive',
  'silver',
  'champagne',
  'gray',
  'classicRoan',
  'dominantWhite',
  'tobiano',
  'frameOvero',
  'sabino1',
  'splash',
  'leopardComplex',
  'patternOne',
  'edenWhite',
  'mushroom',
  'brindle',
]);

/** Whether a list of open channels is one the resolver can give: known names, each once. */
const isChannelList = value =>
  Array.isArray(value) &&
  new Set(value).size === value.length &&
  [...value].every(channel => openableChannels.has(channel));

/**
 * The hair genes of an interpretation, or null when any of them cannot be read.
 * The dark family preview leaves out `patterns.brindle.present` and
 * `unresolvedChannels`; when given, they must be sound.
 */
function molecularFacts(interpretation) {
  const krt25 = interpretation?.hairStructure?.curlyKrt25?.copies;
  const sp6 = interpretation?.hairStructure?.curlySp6?.copies;
  const sex = interpretation?.sexChromosomes;
  if (!['XX', 'XY', 'UNKNOWN'].includes(sex) || !isCopyCount(krt25, 2) || !isCopyCount(sp6, 2)) {
    return null;
  }
  const { unresolvedChannels } = interpretation;
  if (unresolvedChannels !== undefined && !isChannelList(unresolvedChannels)) {
    return null;
  }
  const br1 = copiesOfBr1(interpretation.patterns?.brindle, sex);
  return br1 === null ? null : { krt25, sp6, br1, sex };
}

/** Whether nothing this file reads is left out, as in every real resolver output. */
const hasEveryPart = interpretation =>
  interpretation?.unresolvedChannels !== undefined &&
  interpretation.patterns?.brindle?.present !== undefined;

const stepDown = step => densitySteps[Math.max(0, densitySteps.indexOf(step) - 1)];

function brindleEffect({ br1, sex }) {
  if (br1 === 0) {
    return 'none';
  }
  if (sex === 'XY' || (sex === 'XX' && br1 >= 2)) {
    return 'sparseManeTail';
  }
  return sex === 'XX' ? 'textureStripes' : 'unresolved';
}

function facialFurnishingsObservation(block) {
  const read = readFacialFurnishingsBlock(block);
  if (read.state !== 'current') {
    return null;
  }
  const { breedingValues, residuals } = read.block;
  return {
    upperLipFullness: fullnessOf(breedingValues.upperLipFullness + residuals.upperLipFullness),
    chinFullness: fullnessOf(breedingValues.chinFullness + residuals.chinFullness),
    whiskers: {
      kind: 'sensoryHair',
      length: whiskerLengthOf(residuals.whiskerLength),
      thickness: whiskerThicknessOf(residuals.whiskerThickness),
      visibleDensity: whiskerDensityOf(residuals.whiskerDensity),
    },
  };
}

function longHairDetailObservation(block) {
  const read = readLongHairDetailBlock(block);
  if (read.state !== 'current') {
    return null;
  }
  const { breedingValues, residuals } = read.block;
  const sharedFineness = breedingValues.longHairFineness;
  return {
    forelockLength: detailLengthOf(breedingValues.forelockLength + residuals.forelockLength),
    maneFineness: finenessOf(sharedFineness + residuals.maneFineness),
    tailFineness: finenessOf(sharedFineness + residuals.tailFineness),
    forelockFineness: finenessOf(sharedFineness + residuals.forelockFineness),
  };
}

/**
 * The visible hair of a horse (internal values, not player words). Null when
 * the hair block is not current. When the molecular interpretation is
 * missing, the gene-driven parts are null and `molecularStatus` says so.
 *
 * @param {{ hairBlock: unknown, facialFurnishingsBlock?: unknown,
 *   longHairDetailBlock?: unknown, interpretation?: object|null }} input
 * @returns {object|null}
 */
export function hairObservation({
  hairBlock,
  facialFurnishingsBlock,
  longHairDetailBlock,
  interpretation = null,
}) {
  const read = readHairBlock(hairBlock);
  if (read.state !== 'current') {
    return null;
  }
  const scores = realizedHairScores(read.block);
  const look = {
    molecularStatus: 'resolved',
    maneLength: lengthOf(scores.maneLength),
    tailLength: lengthOf(scores.tailLength),
    maneDensity: densityOf(scores.maneDensity),
    tailDensity: densityOf(scores.tailDensity),
    forelockDensity: densityOf(scores.forelockDensity),
    feathering: featheringOf(scores.feathering),
    sheen: sheenOf(scores.hairSheen),
    uprightMane: scores.uprightManeLiability >= uprightManeScore,
    coatTexture: null,
    curlType: null,
    brindleHair: null,
    brindleStripes: null,
    facialFurnishings: facialFurnishingsObservation(facialFurnishingsBlock),
    longHairDetail: longHairDetailObservation(longHairDetailBlock),
    whorls: read.block.development.whorls.map(whorl => ({ ...whorl })),
  };
  const facts = molecularFacts(interpretation);
  if (facts === null) {
    look.molecularStatus = 'unresolved';
    return look;
  }
  if (facts.krt25 > 0) {
    look.coatTexture = 'curly';
    look.curlType = 'krt25Like';
    for (const part of ['maneDensity', 'tailDensity', 'forelockDensity']) {
      look[part] = facts.krt25 >= 2 ? 'sparse' : stepDown(look[part]);
    }
  } else if (facts.sp6 > 0) {
    look.coatTexture = 'curly';
    look.curlType = 'sp6Like';
  } else {
    look.coatTexture = scores.hairWave >= wavyCoatScore ? 'wavy' : 'straight';
  }
  look.brindleHair = brindleEffect(facts);
  if (look.brindleHair === 'sparseManeTail') {
    look.maneDensity = 'sparse';
    look.tailDensity = 'sparse';
  } else if (look.brindleHair === 'textureStripes') {
    look.brindleStripes = brindleStripeField(read.block.development.seed);
  }
  return look;
}

// --- player disclosure -------------------------------------------------------

const lengthWords = {
  short: 'Short',
  medium: 'Medium length',
  long: 'Long',
  veryLong: 'Very long',
};
const densityWords = { sparse: 'sparse', thin: 'thin', full: 'full', heavy: 'thick' };
const capital = word => word.charAt(0).toUpperCase() + word.slice(1);
const featheringWords = { none: 'None', light: 'Light', moderate: 'Moderate', heavy: 'Heavy' };
const textureWords = { straight: 'Straight', wavy: 'Wavy', curly: 'Curly' };
const sheenWords = { ordinary: 'Ordinary', glossy: 'Glossy', metallic: 'Metallic' };
const whorlWords = ['One whorl', 'Two whorls', 'Three whorls'];

/** Authored names of the traits a breeding estimate may be shown for. */
const estimateLabels = Object.freeze({
  maneLength: 'Mane length',
  tailLength: 'Tail length',
  maneDensity: 'Mane thickness',
  tailDensity: 'Tail thickness',
  forelockDensity: 'Forelock thickness',
  feathering: 'Feathering',
  hairWave: 'Coat wave',
  uprightManeLiability: 'Upright mane',
  whorlPosition: 'Whorl height',
  whorlCount: 'Number of whorls',
});

const confidenceForStrength = {
  high: 'High',
  medium: 'Moderate',
  mediumLow: 'Moderate',
  lowMedium: 'Moderate',
  low: 'Low',
};

/** The authored name of the brindle DNA row. */
const brindleDnaLabel = 'Brindle';

/**
 * The genes that bear on hair, by registry variant id, with the authored name a
 * player reads on the DNA row (Q-DESK-826): players never see code names.
 */
const hairDnaTargets = Object.freeze([
  ['CURLY_KRT25', 'Curly Coat, fine-haired type'],
  ['CURLY_SP6', 'Curly Coat, full-haired type'],
  ['MBTPS2_BR1', brindleDnaLabel],
]);
const copyWords = ['Not found', 'One copy', 'Two copies'];
/** The breed name whose curly DNA rows are always shown to a tested horse. */
export const curlyBreedName = 'American Bashkir Curly';

/** The registry's tiers A and B; a mixed A/B label is stored as B. */
const establishedTiers = new Set(['aValidatedCausal', 'bStrongAssociation']);
const hiddenGenerations = new Set(['researchOnly', 'disabled']);

/**
 * Whether a registry entry's evidence is firm enough for the vet to name it:
 * tier A or B, and neither research-only nor switched off.
 *
 * @param {object|null|undefined} entry - a variant registry entry
 * @returns {boolean}
 */
export function isEstablishedVariant(entry) {
  return (
    establishedTiers.has(entry?.evidence?.tier) &&
    !hiddenGenerations.has(entry.foundationGeneration)
  );
}

function looksOf(look) {
  const looks = [
    { label: 'Mane', value: `${lengthWords[look.maneLength]}, ${densityWords[look.maneDensity]}` },
    { label: 'Tail', value: `${lengthWords[look.tailLength]}, ${densityWords[look.tailDensity]}` },
    { label: 'Forelock', value: capital(densityWords[look.forelockDensity]) },
    { label: 'Feathering', value: featheringWords[look.feathering] },
  ];
  if (look.coatTexture !== null) {
    looks.push({ label: 'Coat texture', value: textureWords[look.coatTexture] });
  }
  looks.push(
    { label: 'Shine', value: sheenWords[look.sheen] },
    { label: 'Mane carriage', value: look.uprightMane ? 'Stands upright' : 'Lies over' },
    { label: 'Hair whorls', value: whorlWords[look.whorls.length - 1] },
  );
  if (look.brindleHair === 'textureStripes') {
    looks.push({ label: 'Hair stripes', value: 'Striped coat texture' });
  }
  return looks;
}

/** A 0-1000 score as the word a player reads. */
export function estimateWordOf(score) {
  if (score < 400) {
    return 'Low';
  }
  return score > 600 ? 'High' : 'Average';
}

function estimatesOf(block) {
  return hairTraitDefinitions
    .filter(entry => entry.playerVisibility !== 'observationOnly')
    .map(entry => {
      const value = estimateWordOf(hairScore(block.breedingValues[entry.trait], entry.trait));
      const confidence =
        entry.playerVisibility === 'observationAndCoarseEstimate'
          ? 'Low'
          : confidenceForStrength[entry.strength];
      return { label: estimateLabels[entry.trait], value, confidence };
    });
}

/**
 * Whether the brindle call is complete. An old pair that could only be read in
 * part may hide a copy, except in a male whose one X already shows it.
 */
const brindleIsRead = ({ br1, sex }, interpretation) =>
  !interpretation.unresolvedChannels.includes('brindle') || (sex === 'XY' && br1 === 1);

function dnaOf(interpretation, breedName) {
  const facts = molecularFacts(interpretation);
  if (facts === null) {
    return [];
  }
  const canBeCurly = breedName === curlyBreedName || facts.krt25 > 0 || facts.sp6 > 0;
  const copies = {
    CURLY_KRT25: canBeCurly ? facts.krt25 : null,
    CURLY_SP6: canBeCurly ? facts.sp6 : null,
    MBTPS2_BR1: brindleIsRead(facts, interpretation) ? facts.br1 : null,
  };
  return hairDnaTargets
    .filter(([id]) => copies[id] !== null && isEstablishedVariant(getVariant(id)))
    .map(([id, label]) => ({ label, value: copyWords[copies[id]] }));
}

/**
 * What a player may be told about a horse's hair. `looks` need no test;
 * `estimates` and `dna` only when `colorGeneticsTested` is true. `looks` and
 * `estimates` come from the hair block and are empty when it cannot be read;
 * `dna` needs the genes alone (Equoria-8xxnf.49). The two curly rows appear only
 * for the curly breed or a horse with a copy. Genes that are damaged or lack a
 * part count as not given (Equoria-aferp).
 *
 * @param {{ hairBlock: unknown, interpretation?: object|null, colorGeneticsTested?: boolean,
 *   breedName?: string|null }} input
 * @returns {{ looks: {label: string, value: string}[], estimates: {label: string, value: string,
 *   confidence: string}[], dna: {label: string, value: string}[] }}
 */
export function playerHairDisclosure({
  hairBlock,
  interpretation = null,
  colorGeneticsTested = false,
  breedName = null,
}) {
  const genes = hasEveryPart(interpretation) ? interpretation : null;
  const look = hairObservation({ hairBlock, interpretation: genes });
  const tested = colorGeneticsTested === true;
  return {
    looks: look === null ? [] : looksOf(look),
    estimates: tested && look !== null ? estimatesOf(hairBlock) : [],
    dna: tested ? dnaOf(genes, breedName) : [],
  };
}
