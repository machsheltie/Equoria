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
  drawInheritedBlackDistribution,
  drawTendencyAround,
  legacyAgoutiAnchorAllele,
  legacyAgoutiAnchors,
  legacyAgoutiBands,
  parentAverage,
  seededTendencyRandom,
  tendencyExpressionScore,
  tendencyMax,
  tendencyMin,
  cryptoRandom,
} from './appearanceTendencyModel.mjs';
import { isBaseChestnut } from './markingGenerationService.mjs';
import {
  appearanceTendencyRecordVersion,
  readAppearanceTendencyRecord,
} from './appearanceTendencyRecordReader.mjs';
import {
  buildFoundationPigmentBlock,
  buildInheritedPigmentBlock,
  buildLateInheritedPigmentBlock,
  buildNamedPigmentBlock,
} from './appearancePigmentRecord.mjs';
import {
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
} from './appearanceMarkingRecord.mjs';
import {
  buildFoundationHairBlock,
  buildInheritedHairBlock,
  seededHairRandom,
} from './appearanceHairModel.mjs';

/**
 * An existing horse's block (a backfill): a starting horse for the hair model
 * (no replay of past generations), drawn as a founder around its breed's
 * sourced priors on a stream seeded by `horseId`, the text the caller passes (the
 * scripts make it from their seed and the horse's number): a rebuild gives the same.
 */
export function buildLegacySeedHairBlock({ horseId, hairPriorScores }) {
  return buildFoundationHairBlock({
    hairPriorScores,
    rng: seededHairRandom(horseId, 'legacySeed'),
  });
}

/** The problems-list code that tells a record its hair block is stored quarantined. */
export const hairQuarantineProblemCode = 'hairBlockQuarantined';

/**
 * The record-level problems entry for a quarantined hair block (the block keeps
 * its own reasons; the record's list is told too, so a read of the record
 * alone shows it). Null for a current block. Codes only, never a value.
 */
export function hairQuarantineProblem(hair) {
  if (hair?.status !== 'quarantined') {
    return null;
  }
  const reasons = [...new Set((hair.problems ?? []).map(problem => problem?.code).filter(Boolean))];
  return { code: hairQuarantineProblemCode, reasons };
}

/**
 * A stored record with its hair block replaced and its problems list matching
 * the block: any old hair entry is dropped and a quarantined block adds its
 * own. Everything else in the record is kept exactly.
 */
export function withHairBlock(record, hair) {
  const entry = hairQuarantineProblem(hair);
  const kept = (record.problems ?? []).filter(
    problem => problem?.code !== hairQuarantineProblemCode,
  );
  return { ...record, hair, problems: entry ? [...kept, entry] : kept };
}

// The reading half lives in appearanceTendencyRecordReader.mjs (Equoria-8xxnf.16
// split); it is re-exported here so callers keep one import.
export {
  appearanceTendencyRecordProblems,
  appearanceTendencyRecordVersion,
  readAppearanceTendencyRecord,
} from './appearanceTendencyRecordReader.mjs';
import { buildFailedProblem, lateBuild, onlyWaits } from './appearanceLateBuild.mjs';

/** The legacy phenotype flag that is evidence for each boolean-modifier tendency. */
const legacyFlags = { sooty: 'isSooty', pangare: 'hasPangare', flaxen: 'isFlaxen' };

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function currentRecord(kind, values, pigment, white, hair) {
  return {
    recordVersion: appearanceTendencyRecordVersion,
    modelVersion: appearanceTendencyModelVersion,
    status: 'current',
    values,
    provenance: { kind },
    // A quarantined hair block is recorded here too (Equoria-8xxnf.33).
    problems: [hairQuarantineProblem(hair)].filter(Boolean),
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

// Founders born between Q-DESK-624 (2026-12-11) and Equoria-8xxnf.36 could draw a
// hidden Wild Bay by chance on these genes; the naming audit still explains them.
// It requires explicit Extension, even when the live name would default to E/e.
export function canDrawWildBay(colorGenotype, band = legacyAgoutiAnchorAllele(colorGenotype)) {
  return band === 'A' && ['E/E', 'E/e', 'e/E'].includes(colorGenotype.E_Extension);
}

/**
 * A horse shown as Wild Bay, by gene or by its breed's shade roll (owner
 * 2026-12-22), sits in the 0-349 band; any other horse in the band of its own
 * Agouti pair. A+ here only labels that band: no allele is added to a genotype.
 */
function drawFounderBlackDistribution(breedMean, colorGenotype, phenotype, rng) {
  const band = phenotype?.colorName === 'Wild Bay' ? 'A+' : legacyAgoutiAnchorAllele(colorGenotype);
  if (!band) {
    return drawTendencyAround(breedMean, rng);
  }
  const [low, high] = legacyAgoutiBands[band];
  return drawTendencyAround(legacyAgoutiAnchors[band], rng, { low, high });
}

/** Where a shown and a not-shown trait lie on the 0-1000 scale. */
const shownFlagBounds = Object.freeze({
  upper: Object.freeze({ low: tendencyExpressionScore, high: tendencyMax }),
  lower: Object.freeze({ low: tendencyMin, high: tendencyExpressionScore - 1 }),
});

/**
 * A sooty, pangare or flaxen value on the side of the expression score the coat
 * shows, around a founder's breed mean or a foal's parents' average. Only a
 * `derived` mean stands for the share of horses that show the trait, so only
 * there does the split leave the average in place; any other mean, no evidence,
 * or a side the mean cannot reach takes the free draw.
 */
export function drawShownModifier({ value, status }, evidence, rng) {
  const bounds = status === 'derived' ? shownFlagBounds[evidence] : undefined;
  if (bounds) {
    try {
      return drawTendencyAround(value, rng, bounds);
    } catch (error) {
      if (error?.message !== 'tendencyDrawExhausted') {
        throw error;
      }
    }
  }
  return drawTendencyAround(value, rng);
}

/**
 * A foundation horse (no parents): each tendency is its breed mean plus the
 * birth variation, fitted to the coat the horse is given (Equoria-8xxnf.36):
 * black distribution to its Agouti pair or its Wild Bay name, the other three to
 * what `phenotype` shows. The pigment block follows the four tendencies
 * from the same source (Equoria-8xxnf.9), fitted to the color name when there is
 * one, then the ordinary-white and development
 * blocks (Equoria-8xxnf.13): breed priors from `markingBias`, conditioned on
 * the live words of `phenotype` when it is given (a free draw when it is not).
 * A `white` that is ready is stored as it is and none is drawn (null: none yet).
 *
 * @param {{ breedMeans: unknown, colorGenotype: unknown, rabicanoPrevalence?: unknown,
 *   pigmentPriorScores?: unknown,
 *   markingBias?: unknown, phenotype?: unknown, hairPriorScores?: unknown, white?: object|null,
 *   rng?: () => number }} input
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
  white: readyWhite,
  rng = cryptoRandom,
}) {
  try {
    const means = readBreedTendencyMeans(breedMeans);
    if (means.values === null) {
      return quarantinedTendencyRecord('breedSeed', means.problems);
    }
    const evidence = legacySeedEvidence({ colorGenotype, phenotype });
    const values = {};
    for (const trait of appearanceTendencyTraits) {
      values[trait] =
        trait === 'bayBlackDistribution'
          ? drawFounderBlackDistribution(means.values[trait], colorGenotype, phenotype, rng)
          : drawShownModifier(breedMeans[trait], evidence[trait], rng);
    }
    const priors = { rabicanoPrevalence, pigmentPriorScores, rng };
    const pigment =
      typeof phenotype?.colorName === 'string'
        ? buildNamedPigmentBlock({ phenotype, ...priors })
        : buildFoundationPigmentBlock(priors);
    const white =
      readyWhite === undefined
        ? buildFoundationOrdinaryWhite({ markingBias, colorGenotype, liveMarkings: phenotype, rng })
        : readyWhite;
    // Equoria-8xxnf.16: the hair block is drawn last, so no earlier draw moves.
    const hair = buildFoundationHairBlock({ hairPriorScores, rng });
    return currentRecord('breedSeed', values, pigment, white, hair);
  } catch (error) {
    return quarantinedTendencyRecord('breedSeed', [buildFailedProblem(error)]);
  }
}

/**
 * A foal: for each tendency independently, the average of its parents' values
 * plus the birth variation. Black distribution also stays in the bands of
 * `allowedAgoutiPairs` (the foal breed's allowedAlleles.A_Agouti), when given. A
 * parent without a current record quarantines the foal's record (never a guess,
 * never the breed mean). The pigment block follows from the parents' pigment
 * blocks (Equoria-8xxnf.9); `relatedness` carries the parents' inbreeding
 * coefficients for Mendelian sampling. The
 * ordinary-white and development blocks follow from the parents' ordinary-
 * white breeding values only (Equoria-8xxnf.13), with the foal's own
 * white-pattern genes (`colorGenotype`) and, when given, its own live words
 * (`phenotype`).
 *
 * @param {{ sireTendencies: unknown, damTendencies: unknown, rng?: () => number,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number },
 *   allowedAgoutiPairs?: string[], colorGenotype?: unknown, phenotype?: unknown,
 *   white?: object|null }} input - a ready `white` as for a foundation horse
 * @returns {object} the record; never throws
 */
export function buildInheritedTendencyRecord({
  sireTendencies,
  damTendencies,
  rng = cryptoRandom,
  relatedness = {},
  allowedAgoutiPairs,
  colorGenotype,
  phenotype,
  white: readyWhite,
}) {
  return inheritedRecord(
    { sireTendencies, damTendencies, allowedAgoutiPairs },
    () => rng,
    (sirePigment, damPigment) =>
      buildInheritedPigmentBlock({ sirePigment, damPigment, rng, relatedness }),
    (sireWhite, damWhite) =>
      readyWhite === undefined
        ? buildInheritedOrdinaryWhite({
            sireBlock: sireWhite,
            damBlock: damWhite,
            colorGenotype,
            liveMarkings: phenotype,
            rng,
            relatedness,
          })
        : readyWhite,
    (sireHair, damHair) => buildInheritedHairBlock({ sireHair, damHair, rng, relatedness }),
  );
}

/**
 * The inheritance rule; `rngFor(trait)` gives the variation source of each
 * tendency, `pigmentFor(sirePigment, damPigment)` builds the pigment block and
 * `whiteFor(sireWhite, damWhite)`, when given, the ordinary-white blocks.
 */
function inheritedRecord(
  { sireTendencies, damTendencies, allowedAgoutiPairs },
  rngFor,
  pigmentFor,
  whiteFor,
  hairFor,
) {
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
      const [sireValue, damValue] = [sire.record.values[trait], dam.record.values[trait]];
      const traitRng = rngFor(trait);
      values[trait] =
        trait === 'bayBlackDistribution'
          ? drawInheritedBlackDistribution({
              sireValue,
              damValue,
              allowedAgoutiPairs,
              rng: traitRng,
            })
          : drawTendencyAround(parentAverage(sireValue, damValue), traitRng);
    }
    const pigment = pigmentFor(sire.record.pigment, dam.record.pigment);
    const white = whiteFor?.(sire.record.ordinaryWhite, dam.record.ordinaryWhite);
    const hair = hairFor?.(sire.record.hair, dam.record.hair);
    return currentRecord('inherited', values, pigment, white, hair);
  } catch (error) {
    return quarantinedTendencyRecord('inherited', [buildFailedProblem(error)]);
  }
}

/**
 * Whether a stored record is a foal's inherited record that only waits to be
 * finished: a parent had no current record when the foal was born (for example
 * a foal born after slice 4 deployed but before its parents were backfilled),
 * or a late build was not given the horse's number.
 *
 * @param {unknown} stored
 * @returns {boolean}
 */
export function awaitsParentTendencies(stored) {
  const read = readAppearanceTendencyRecord(stored);
  return (
    read.state === 'quarantined' &&
    read.record.provenance.kind === 'inherited' &&
    onlyWaits(read.record.problems, 'parentNotCurrent')
  );
}

/**
 * Such a foal's record once both parents have current records (the backfill):
 * the same inheritance rule as at birth (parents' average plus the birth
 * variation per tendency). Parents' tendencies are fixed for life, so the
 * centre is the one the foal would have had at birth. Deterministic: each
 * draw comes from a hash of `horseId` (the text the caller passes, made from the
 * script's seed and the foal's number), the trait and the model version. A parent
 * still without a current record leaves the foal quarantined. The pigment block is
 * the pigment backfill's (buildLateInheritedPigmentBlock: its seeded stream, and
 * `relatedness`, the parents' inbreeding coefficients, for the Mendelian sampling).
 * It carries no ordinary-white block: the markings backfill adds that block from
 * the horse's own words (Equoria-8xxnf.13).
 *
 * @param {{ horseId: number, sireTendencies: unknown, damTendencies: unknown,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number },
 *   allowedAgoutiPairs?: string[] }} input
 * @returns {object} the record; never throws
 */
export function buildLateInheritedTendencyRecord({
  horseId,
  sireTendencies,
  damTendencies,
  relatedness = {},
  allowedAgoutiPairs,
}) {
  return lateBuild(horseId, {
    draws: () => trait => seededTendencyRandom(horseId, trait),
    build: rngFor =>
      inheritedRecord(
        { sireTendencies, damTendencies, allowedAgoutiPairs },
        rngFor,
        // The same rule, seeded stream and relatedness as the pigment backfill
        // (buildLateInheritedPigmentBlock), so whichever backfill finishes the
        // foal, it gets the same pigment block.
        (sirePigment, damPigment) =>
          buildLateInheritedPigmentBlock({ horseId, sirePigment, damPigment, relatedness }),
      ),
    waits: awaitsParentTendencies,
    quarantine: quarantinedTendencyRecord,
  });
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

/**
 * A foal's record with its sooty, pangare and flaxen values on the side of the
 * expression score its coat shows (Equoria-8xxnf.37), drawn around its parents'
 * average like the values it replaces; nothing else in the record changes. Run it
 * once the foal's markings are known: flaxen counts only on a chestnut. A value
 * already on its side, a trait with no evidence and one whose breed mean is not
 * `derived` (`breedMeans`, the foal breed's appearanceTendencyMeans) are kept.
 * So is the whole record when it or a parent's is not current, or a draw fails.
 *
 * @param {unknown} record - the foal's record; never changed
 * @param {{ sireTendencies: unknown, damTendencies: unknown, phenotype: unknown,
 *   breedMeans?: unknown, rng?: () => number }} input
 * @returns {unknown} the record; never throws
 */
export function withFlaggedTendencies(
  record,
  { sireTendencies, damTendencies, phenotype, breedMeans, rng = cryptoRandom },
) {
  const [foal, sire, dam] = [record, sireTendencies, damTendencies].map(
    readAppearanceTendencyRecord,
  );
  if ([foal, sire, dam].some(read => read.state !== 'current')) {
    return record;
  }
  const evidence = legacySeedEvidence({ colorGenotype: null, phenotype });
  const values = { ...record.values };
  try {
    for (const trait of Object.keys(legacyFlags)) {
      const side = shownFlagBounds[evidence[trait]];
      const status = breedMeans?.[trait]?.status ?? 'derived';
      const fits = side && values[trait] >= side.low && values[trait] <= side.high;
      if (side && !fits && status === 'derived') {
        const value = parentAverage(sire.record.values[trait], dam.record.values[trait]);
        const drawn = drawShownModifier({ value, status }, evidence[trait], rng);
        // Parents too far away to reach the side: its nearest edge, so the coat still agrees.
        values[trait] = Math.min(side.high, Math.max(side.low, drawn));
      }
    }
  } catch {
    return record;
  }
  return { ...record, values };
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
 * come from a hash of `horseId` (see above), the trait and the model version.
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
    return quarantinedTendencyRecord('legacySeed', [buildFailedProblem(error)]);
  }
}
