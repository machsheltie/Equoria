/**
 * appearanceTendencyRecord.mjs
 *
 * The stored appearance-tendency record (genetics slice 4; owner rulings q417,
 * q418, q419, q438, q439, q440): `Horse.appearanceTendencies` holds the horse's
 * four hidden inherited tendencies. It is separate from `appearanceGenome`
 * (which is rebuilt whenever the genotype changes): tendencies are fixed for
 * life. Nothing in the game reads the record yet, and no response ever carries
 * it, admins included (publicGenotypeView.mjs drops it).
 *
 *   {
 *     recordVersion: 1,
 *     modelVersion: 1,
 *     status: 'current' | 'quarantined',
 *     values: { bayBlackDistribution, sooty, pangare, flaxen } | null,
 *     provenance: { kind: 'legacySeed' | 'breedSeed' | 'inherited' },
 *     problems: [ { code, ... } ],
 *     pigment?: { ... }   // Equoria-8xxnf.9, current records only
 *     ordinaryWhite?: { ... }, development?: { ... }   // Equoria-8xxnf.13, current records only
 *     hair?: { ... }   // Equoria-8xxnf.16, current records only
 *   }
 *
 * Versioned storage (Equoria-8xxnf.9): the optional `pigment` block carries
 * its own `pigmentModelVersion` and holds the quantitative pigment axes
 * (appearancePigmentRecord.mjs owns its shape). A record without it (every
 * record written before that slice) stays readable with its four values
 * exactly as they were; the pigment backfill adds the block.
 *
 * Equoria-8xxnf.13 adds, the same way, the optional `ordinaryWhite` block (five
 * regional face and leg white breeding values) and the horse's permanent
 * `development` block (its developmental seed and saved face and leg masks);
 * appearanceMarkingRecord.mjs owns both shapes. Before the cutover they are
 * conditioned on the marking words the horse already shows (`phenotype`), so
 * the cutover changes no visible marking. The markings backfill adds them to
 * older records.
 *
 * This file is the one owner of that JSON value. Every builder here never
 * throws: a failure becomes a `quarantined` record with no values and the
 * reasons in `problems`, so a horse is always created. A foal whose parent has
 * no current record is quarantined too; it never falls back to a breed mean.
 *
 * Equoria-8xxnf.16 adds the optional `hair` block (appearanceHairModel.mjs
 * owns its shape): the hidden hair breeding values, residuals and permanent
 * whorl layout, drawn at birth (founder: breed `hairPriorScores`; foal: the
 * parents' hair breeding values) and never changed afterwards (Q-DESK-643 A).
 * A record without it stays readable; a hair block that fails validation is
 * treated as absent (`ignoredHair`). The late (backfill) build adds none.
 *
 * Pure: no database access.
 */

import {
  appearanceTendencyModelVersion,
  appearanceTendencyTraits,
  breedTendencyMeanStatuses,
  drawTendencyAround,
  legacyAgoutiAnchorAllele,
  legacyAgoutiAnchors,
  legacyAgoutiBands,
  parentAverage,
  seededTendencyRandom,
  tendencyMax,
  tendencyMin,
  cryptoRandom,
} from './appearanceTendencyModel.mjs';
import { isBaseChestnut } from './markingGenerationService.mjs';
import logger from '../../../utils/logger.mjs';
import {
  buildFoundationPigmentBlock,
  buildInheritedPigmentBlock,
  buildLateInheritedPigmentBlock,
  readPigmentBlock,
} from './appearancePigmentRecord.mjs';
import {
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
  ordinaryWhitePairProblems,
} from './appearanceMarkingRecord.mjs';
import {
  buildFoundationHairBlock,
  buildInheritedHairBlock,
  readHairBlock,
} from './appearanceHairModel.mjs';

export const appearanceTendencyRecordVersion = 1;

const statuses = new Set(['current', 'quarantined']);
const provenanceKinds = new Set(['legacySeed', 'breedSeed', 'inherited']);
const recordKeys = [
  'recordVersion',
  'modelVersion',
  'status',
  'values',
  'provenance',
  'problems',
  'pigment',
  'ordinaryWhite',
  'development',
  'hair',
];

/** The legacy phenotype flag that is evidence for each boolean-modifier tendency. */
const legacyFlags = { sooty: 'isSooty', pangare: 'hasPangare', flaxen: 'isFlaxen' };

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const isTendencyValue = value =>
  Number.isInteger(value) && value >= tendencyMin && value <= tendencyMax;

function currentRecord(kind, values, pigment, white, hair) {
  return {
    recordVersion: appearanceTendencyRecordVersion,
    modelVersion: appearanceTendencyModelVersion,
    status: 'current',
    values,
    provenance: { kind },
    problems: [],
    ...(pigment && { pigment }),
    ...(white && { ordinaryWhite: white.ordinaryWhite }),
    ...(white?.development && { development: white.development }),
    ...(hair && { hair }),
  };
}

/**
 * A record with no usable values.
 *
 * @param {'legacySeed'|'breedSeed'|'inherited'} kind
 * @param {object[]} problems
 */
export function quarantinedTendencyRecord(kind, problems) {
  return {
    recordVersion: appearanceTendencyRecordVersion,
    modelVersion: appearanceTendencyModelVersion,
    status: 'quarantined',
    values: null,
    provenance: { kind },
    problems,
  };
}

function problemFrom(error) {
  return { code: 'buildFailed', message: String(error?.message ?? error) };
}

/**
 * A breed's `appearanceTendencyMeans` (breedGeneticProfile), checked. Every
 * trait needs a finite value 0-1000 and a known status; an `unknown` mean is
 * still a usable value (the neutral cross-breed prior, owner q438).
 *
 * @param {unknown} means
 * @returns {{ values: object|null, problems: object[] }}
 */
export function readBreedTendencyMeans(means) {
  if (!isPlainObject(means)) {
    return { values: null, problems: [{ code: 'noBreedMeans' }] };
  }
  const problems = [];
  if (means.modelVersion !== appearanceTendencyModelVersion) {
    problems.push({ code: 'breedMeansWrongModelVersion' });
  }
  const values = {};
  for (const trait of appearanceTendencyTraits) {
    const entry = means[trait];
    if (
      !isPlainObject(entry) ||
      !Number.isFinite(entry.value) ||
      entry.value < tendencyMin ||
      entry.value > tendencyMax ||
      !breedTendencyMeanStatuses.includes(entry.status)
    ) {
      problems.push({ code: 'invalidBreedMean', trait });
      continue;
    }
    values[trait] = entry.value;
  }
  return problems.length > 0 ? { values: null, problems } : { values, problems };
}

// Q-DESK-624 specifies "rarely". Estimate 1% of bay founders, below the
// rare-shade cutoff in coatShade.mjs. This is not a breed prevalence.
const wildBayFounderChance = 0.01;

// The founder draw and its naming audit require explicit Extension, even
// when the live name would default to E/e.
export function canDrawWildBay(colorGenotype, band = legacyAgoutiAnchorAllele(colorGenotype)) {
  return band === 'A' && ['E/E', 'E/e', 'e/E'].includes(colorGenotype.E_Extension);
}

function drawFounderBlackDistribution(breedMean, colorGenotype, rng) {
  let band = legacyAgoutiAnchorAllele(colorGenotype);
  if (!band) {
    return drawTendencyAround(breedMean, rng);
  }
  // Only ordinary bay bases get the extra roll. At stays seal brown, and
  // chestnut founders keep their hidden distribution. A+ here labels the
  // existing 0–349 score band only. No allele is added to either genotype.
  if (canDrawWildBay(colorGenotype, band)) {
    const roll = rng();
    if (roll > 0 && roll < wildBayFounderChance) {
      band = 'A+';
    }
  }
  const [low, high] = legacyAgoutiBands[band];
  return drawTendencyAround(legacyAgoutiAnchors[band], rng, { low, high });
}

/**
 * A foundation horse (no parents): each tendency is its breed mean plus the
 * birth variation, except for black distribution on an anchored coat (including
 * the rare restricted-point draw). The pigment block follows the four tendencies
 * from the same source (Equoria-8xxnf.9), then the ordinary-white and development
 * blocks (Equoria-8xxnf.13): breed priors from `markingBias`, conditioned on
 * the live words of `phenotype` when it is given (a free draw when it is not).
 *
 * @param {{ breedMeans: unknown, colorGenotype: unknown, rabicanoPrevalence?: unknown,
 *   pigmentPriorScores?: unknown,
 *   markingBias?: unknown, phenotype?: unknown, hairPriorScores?: unknown, rng?: () => number }} input
 * @returns {object} the record; never throws
 */
export function buildBreedSeedTendencyRecord({
  breedMeans,
  colorGenotype,
  rabicanoPrevalence,
  pigmentPriorScores,
  markingBias,
  phenotype,
  hairPriorScores,
  rng = cryptoRandom,
}) {
  try {
    const means = readBreedTendencyMeans(breedMeans);
    if (means.values === null) {
      return quarantinedTendencyRecord('breedSeed', means.problems);
    }
    const values = {};
    for (const trait of appearanceTendencyTraits) {
      values[trait] =
        trait === 'bayBlackDistribution'
          ? drawFounderBlackDistribution(means.values[trait], colorGenotype, rng)
          : drawTendencyAround(means.values[trait], rng);
    }
    const pigment = buildFoundationPigmentBlock({ rabicanoPrevalence, pigmentPriorScores, rng });
    const white = buildFoundationOrdinaryWhite({
      markingBias,
      colorGenotype,
      liveMarkings: phenotype,
      rng,
    });
    // Equoria-8xxnf.16: the hair block is drawn last, so no earlier draw moves.
    const hair = buildFoundationHairBlock({ hairPriorScores, rng });
    return currentRecord('breedSeed', values, pigment, white, hair);
  } catch (error) {
    return quarantinedTendencyRecord('breedSeed', [problemFrom(error)]);
  }
}

/**
 * A foal: for each tendency independently, the average of its parents' values
 * plus the birth variation. A parent without a current record quarantines the
 * foal's record (never a guess, never the breed mean). The pigment block
 * follows from the parents' pigment blocks (Equoria-8xxnf.9); `relatedness`
 * carries the parents' inbreeding coefficients for Mendelian sampling. The
 * ordinary-white and development blocks follow from the parents' ordinary-
 * white breeding values only (Equoria-8xxnf.13), with the foal's own
 * white-pattern genes (`colorGenotype`) and, when given, its own live words
 * (`phenotype`).
 *
 * @param {{ sireTendencies: unknown, damTendencies: unknown, rng?: () => number,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number },
 *   colorGenotype?: unknown, phenotype?: unknown }} input
 * @returns {object} the record; never throws
 */
export function buildInheritedTendencyRecord({
  sireTendencies,
  damTendencies,
  rng = cryptoRandom,
  relatedness = {},
  colorGenotype,
  phenotype,
}) {
  return inheritedRecord(
    sireTendencies,
    damTendencies,
    () => rng,
    (sirePigment, damPigment) =>
      buildInheritedPigmentBlock({ sirePigment, damPigment, rng, relatedness }),
    (sireWhite, damWhite) =>
      buildInheritedOrdinaryWhite({
        sireBlock: sireWhite,
        damBlock: damWhite,
        colorGenotype,
        liveMarkings: phenotype,
        rng,
        relatedness,
      }),
    (sireHair, damHair) => buildInheritedHairBlock({ sireHair, damHair, rng, relatedness }),
  );
}

/**
 * The inheritance rule; `rngFor(trait)` gives the variation source of each
 * tendency, `pigmentFor(sirePigment, damPigment)` builds the pigment block and
 * `whiteFor(sireWhite, damWhite)`, when given, the ordinary-white blocks.
 */
function inheritedRecord(sireTendencies, damTendencies, rngFor, pigmentFor, whiteFor, hairFor) {
  try {
    const sire = readAppearanceTendencyRecord(sireTendencies);
    const dam = readAppearanceTendencyRecord(damTendencies);
    const parentProblems = [
      ['sire', sire],
      ['dam', dam],
    ]
      .filter(([, read]) => read.state !== 'current')
      .map(([parent, read]) => ({ code: 'parentNotCurrent', parent, state: read.state }));
    if (parentProblems.length > 0) {
      return quarantinedTendencyRecord('inherited', parentProblems);
    }
    const values = {};
    for (const trait of appearanceTendencyTraits) {
      const center = parentAverage(sire.record.values[trait], dam.record.values[trait]);
      values[trait] = drawTendencyAround(center, rngFor(trait));
    }
    const pigment = pigmentFor(sire.record.pigment, dam.record.pigment);
    const white = whiteFor?.(sire.record.ordinaryWhite, dam.record.ordinaryWhite);
    const hair = hairFor?.(sire.record.hair, dam.record.hair);
    return currentRecord('inherited', values, pigment, white, hair);
  } catch (error) {
    return quarantinedTendencyRecord('inherited', [problemFrom(error)]);
  }
}

/**
 * Whether a stored record is a foal's inherited record quarantined only because
 * a parent had no current record when the foal was born (for example a foal
 * born after slice 4 deployed but before its parents were backfilled).
 *
 * @param {unknown} stored
 * @returns {boolean}
 */
export function awaitsParentTendencies(stored) {
  const read = readAppearanceTendencyRecord(stored);
  return (
    read.state === 'quarantined' &&
    read.record.provenance.kind === 'inherited' &&
    read.record.problems.length > 0 &&
    read.record.problems.every(problem => problem?.code === 'parentNotCurrent')
  );
}

/**
 * Such a foal's record once both parents have current records (the backfill):
 * the same inheritance rule as at birth (parents' average plus the birth
 * variation per tendency). Parents' tendencies are fixed for life, so the
 * centre is the one the foal would have had at birth. Deterministic: each
 * draw comes from a hash of the foal's id, the trait and the model version, so
 * the dry run and the apply agree. A parent still without a current record
 * leaves the foal quarantined. The pigment block is the pigment backfill's
 * (buildLateInheritedPigmentBlock: its seeded stream, and `relatedness`, the
 * parents' inbreeding coefficients, for the Mendelian sampling). It carries
 * no ordinary-white block: the markings backfill adds that block from the
 * horse's own words (Equoria-8xxnf.13).
 *
 * @param {{ horseId: number, sireTendencies: unknown, damTendencies: unknown,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number } }} input
 * @returns {object} the record; never throws
 */
export function buildLateInheritedTendencyRecord({
  horseId,
  sireTendencies,
  damTendencies,
  relatedness = {},
}) {
  return inheritedRecord(
    sireTendencies,
    damTendencies,
    trait => seededTendencyRandom(horseId, trait),
    // The same rule, seeded stream and relatedness as the pigment backfill
    // (buildLateInheritedPigmentBlock), so whichever backfill finishes the
    // foal, it gets the same pigment block.
    (sirePigment, damPigment) =>
      buildLateInheritedPigmentBlock({ horseId, sirePigment, damPigment, relatedness }),
  );
}

/**
 * What an existing horse's legacy data says about each tendency:
 *   - bayBlackDistribution: its dominant legacy A+/A/At allele, or 'none'
 *     (a/a or unreadable);
 *   - sooty, pangare, flaxen: 'upper' for a true flag, 'lower' for a false
 *     flag on a coat that could have shown it, otherwise 'none'. The legacy
 *     engine rolls sooty and pangare on every coat, so their false is evidence
 *     on every coat; it rolls flaxen only for a base chestnut, so flaxen false
 *     on any other coat says nothing about the hidden tendency.
 *
 * @param {{ colorGenotype: unknown, phenotype: unknown }} horse
 * @returns {{ bayBlackDistribution: string, sooty: string, pangare: string, flaxen: string }}
 */
export function legacySeedEvidence({ colorGenotype, phenotype }) {
  const modifiers = isPlainObject(phenotype) ? phenotype.modifiers : null;
  const evidence = { bayBlackDistribution: legacyAgoutiAnchorAllele(colorGenotype) ?? 'none' };
  for (const trait of Object.keys(legacyFlags)) {
    const flag = isPlainObject(modifiers) ? modifiers[legacyFlags[trait]] : undefined;
    const couldShow =
      trait !== 'flaxen' || (isPlainObject(phenotype) && isBaseChestnut(phenotype.colorName));
    evidence[trait] = flag === true ? 'upper' : flag === false && couldShow ? 'lower' : 'none';
  }
  return evidence;
}

/** The part of the breed distribution a piece of evidence points to. */
function evidenceBounds(evidence, mean) {
  if (evidence === 'upper') {
    return { low: Math.ceil(mean), high: tendencyMax };
  }
  if (evidence === 'lower') {
    return { low: tendencyMin, high: Math.floor(mean) };
  }
  return { low: tendencyMin, high: tendencyMax };
}

/**
 * A horse that existed before slice 4 (the backfill). Deterministic: the draws
 * come from a hash of the horse id, the trait and the model version.
 *   - bayBlackDistribution: the legacy A+/A/At anchor inside its band; a/a or an
 *     unreadable genotype uses the breed mean.
 *   - sooty, pangare, flaxen: a true legacy flag draws from the upper part of
 *     the breed distribution, a false one from the lower part only when the
 *     coat could have shown it; otherwise the whole breed distribution.
 *
 * @param {{ horseId: number, breedMeans: unknown, colorGenotype: unknown, phenotype: unknown }} input
 * @returns {object} the record; never throws
 */
export function buildLegacySeedTendencyRecord({ horseId, breedMeans, colorGenotype, phenotype }) {
  try {
    const means = readBreedTendencyMeans(breedMeans);
    if (means.values === null) {
      return quarantinedTendencyRecord('legacySeed', means.problems);
    }
    const evidence = legacySeedEvidence({ colorGenotype, phenotype });
    const values = {};
    for (const trait of appearanceTendencyTraits) {
      const rng = seededTendencyRandom(horseId, trait);
      const mean = means.values[trait];
      if (trait !== 'bayBlackDistribution') {
        values[trait] = drawTendencyAround(mean, rng, evidenceBounds(evidence[trait], mean));
      } else if (evidence[trait] === 'none') {
        values[trait] = drawTendencyAround(mean, rng);
      } else {
        const [low, high] = legacyAgoutiBands[evidence[trait]];
        values[trait] = drawTendencyAround(legacyAgoutiAnchors[evidence[trait]], rng, {
          low,
          high,
        });
      }
    }
    return currentRecord('legacySeed', values);
  } catch (error) {
    return quarantinedTendencyRecord('legacySeed', [problemFrom(error)]);
  }
}

function valuesProblems(values) {
  if (!isPlainObject(values)) {
    return [{ code: 'valuesNotAnObject' }];
  }
  const problems = [];
  if (Object.keys(values).length !== appearanceTendencyTraits.length) {
    problems.push({ code: 'wrongTraitCount' });
  }
  for (const trait of appearanceTendencyTraits) {
    if (!isTendencyValue(values[trait])) {
      problems.push({ code: 'invalidValue', trait });
    }
  }
  return problems;
}

/**
 * Every problem with a stored record's shape; empty when it is well formed.
 *
 * @param {unknown} stored
 * @returns {object[]}
 */
export function appearanceTendencyRecordProblems(stored) {
  if (!isPlainObject(stored)) {
    return [{ code: 'notAnObject' }];
  }
  const problems = [];
  if (Object.keys(stored).some(key => !recordKeys.includes(key))) {
    problems.push({ code: 'unexpectedKey' });
  }
  if (stored.recordVersion !== appearanceTendencyRecordVersion) {
    problems.push({ code: 'wrongRecordVersion' });
  }
  // A record from another model version may use another scale or inheritance
  // rule, so only the current version is readable.
  if (stored.modelVersion !== appearanceTendencyModelVersion) {
    problems.push({ code: 'wrongModelVersion' });
  }
  if (!statuses.has(stored.status)) {
    problems.push({ code: 'unknownStatus' });
  }
  if (!isPlainObject(stored.provenance) || !provenanceKinds.has(stored.provenance.kind)) {
    problems.push({ code: 'invalidProvenance' });
  }
  if (!Array.isArray(stored.problems)) {
    problems.push({ code: 'notAList', field: 'problems' });
  }
  if (stored.status === 'quarantined' && stored.values !== null) {
    problems.push({ code: 'quarantinedWithValues' });
  }
  if (stored.status === 'current') {
    problems.push(...valuesProblems(stored.values));
  }
  // Only a current record carries a pigment block. Whether that block is
  // readable is judged on its own (pigmentBlockIgnoredProblems): it never
  // costs the record its four tendencies.
  if (Object.hasOwn(stored, 'pigment') && stored.status !== 'current') {
    problems.push({ code: 'pigmentOnQuarantinedRecord' });
  }
  // The same for the ordinary-white and development blocks (Equoria-8xxnf.13).
  if (
    (Object.hasOwn(stored, 'ordinaryWhite') || Object.hasOwn(stored, 'development')) &&
    stored.status !== 'current'
  ) {
    problems.push({ code: 'ordinaryWhiteOnQuarantinedRecord' });
  }
  // The same for the hair block (Equoria-8xxnf.16).
  if (Object.hasOwn(stored, 'hair') && stored.status !== 'current') {
    problems.push({ code: 'hairOnQuarantinedRecord' });
  }
  return problems;
}

/**
 * Why a current record's pigment block cannot be used (malformed, or written
 * by another pigment model version); empty when it is usable or absent.
 *
 * @param {object} stored - a record with no problems of its own
 * @returns {object[]}
 */
function pigmentBlockIgnoredProblems(stored) {
  if (stored.status !== 'current' || !Object.hasOwn(stored, 'pigment')) {
    return [];
  }
  const read = readPigmentBlock(stored.pigment);
  if (read.state === 'current' || read.state === 'quarantined') {
    return [];
  }
  return read.problems.length > 0 ? read.problems : [{ code: 'notAnObject' }];
}

/**
 * Why a current record's hair block cannot be used (malformed, or written by
 * another hair model version); empty when it is usable or absent.
 *
 * @param {object} stored - a record with no problems of its own
 * @returns {object[]}
 */
function hairBlockIgnoredProblems(stored) {
  if (stored.status !== 'current' || !Object.hasOwn(stored, 'hair')) {
    return [];
  }
  const read = readHairBlock(stored.hair);
  if (read.state === 'current' || read.state === 'quarantined') {
    return [];
  }
  return read.problems.length > 0 ? read.problems : [{ code: 'notAnObject' }];
}

/**
 * Check a stored record before anyone uses it. Never throws.
 *
 * The four tendencies and the pigment block are read independently
 * (Equoria-8xxnf.9 review): a pigment block that fails validation, including
 * one from an unknown pigment model version, is treated as absent. The
 * record stays readable without it, `ignoredPigment` lists why, and a
 * warning is logged (problem codes only, never a value). A caller that
 * writes the record back must keep the stored block (the pigment backfill
 * reports such horses and leaves them alone).
 *
 * The ordinary-white and development blocks (Equoria-8xxnf.13) are read the
 * same way, as a pair: when either fails validation, or they do not belong
 * together, both are treated as absent and `ignoredOrdinaryWhite` lists why.
 *
 * @param {unknown} stored - Horse.appearanceTendencies
 * @returns {{ state: 'missing'|'unreadable'|'quarantined'|'current', record: object|null,
 *   problems: object[], ignoredPigment?: object[], ignoredOrdinaryWhite?: object[],
 *   ignoredHair?: object[] }}
 */
export function readAppearanceTendencyRecord(stored) {
  if (stored === null || stored === undefined) {
    return { state: 'missing', record: null, problems: [] };
  }
  const problems = appearanceTendencyRecordProblems(stored);
  if (problems.length > 0) {
    return { state: 'unreadable', record: null, problems };
  }
  const ignoredPigment = pigmentBlockIgnoredProblems(stored);
  const ignoredOrdinaryWhite = stored.status === 'current' ? ordinaryWhitePairProblems(stored) : [];
  const ignoredHair = hairBlockIgnoredProblems(stored);
  if (
    ignoredPigment.length === 0 &&
    ignoredOrdinaryWhite.length === 0 &&
    ignoredHair.length === 0
  ) {
    return { state: stored.status, record: stored, problems: [] };
  }
  const record = { ...stored };
  const read = { state: stored.status, record, problems: [] };
  for (const [label, ignored, keys, field] of [
    ['pigment block', ignoredPigment, ['pigment'], 'ignoredPigment'],
    [
      'ordinary-white blocks',
      ignoredOrdinaryWhite,
      ['ordinaryWhite', 'development'],
      'ignoredOrdinaryWhite',
    ],
    ['hair block', ignoredHair, ['hair'], 'ignoredHair'],
  ]) {
    if (ignored.length === 0) {
      continue;
    }
    logger.warn(
      `[appearanceTendencyRecord] ${label} ignored as absent: ${[
        ...new Set(ignored.map(problem => problem.code)),
      ].join(', ')}`,
    );
    for (const key of keys) {
      delete record[key];
    }
    read[field] = ignored;
  }
  return read;
}
