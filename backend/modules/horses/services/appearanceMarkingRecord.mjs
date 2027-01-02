/**
 * appearanceMarkingRecord.mjs
 *
 * Genetics Equoria-8xxnf.13: the stored ordinary-white block and the
 * horse's permanent developmental identity, kept in the hidden tendency
 * record next to the four slice 4 tendencies and the pigment block (which
 * they never change). Dark until the cutover (q404, q440, Q-GEN-CUTOVER) and
 * private for good (q274, Q-GEN-VET-DISPLAY).
 *
 *   ordinaryWhite: {
 *     ordinaryWhiteModelVersion: 1,
 *     status: 'current' | 'quarantined',
 *     breedingValues: { face, frontLeft, frontRight, hindLeft, hindRight } | null,  // transmitted
 *     residuals: { ...five regions } | null,       // developmental, never transmitted
 *     patternShifts: { ...five regions } | null,   // white-pattern genes, never transmitted
 *     provenance: {
 *       kind: 'breedSeed' | 'inherited' | 'legacySeed',
 *       regions: { <region>: 'populationDefault' | 'breedPrior' | 'inherited' | 'legacyInferred' },
 *       conditionedOn: 'liveMarkings' | 'nothing'
 *     },
 *     problems: [ { code, ... } ]
 *   }
 *   development: {                  // only beside a current ordinaryWhite block
 *     developmentModelVersion: 1,
 *     seed: '<32 hex>',             // made once; every mask detail comes from it
 *     ordinaryWhiteMasks: { faceMarkingMask, legMarkingMasks: { <leg>: mask | null } }
 *   }
 *
 * Before the cutover a horse already shows live marking words, so its block
 * is drawn conditioned on them (conditionedOn 'liveMarkings'): the saved
 * masks read back as exactly the words it shows, and the cutover changes
 * nothing anyone can see. A legacy horse's regions are then
 * 'legacyInferred'. A foal's breeding values still come only from its
 * parents' breeding values; its own words condition its own draw, never a
 * parent's. With no words given (after the cutover) the draw is free.
 *
 * Words are rolled without the horse's white-pattern genes (tobiano, frame,
 * splash, sabino, strong white), so those are left out of the fit and their
 * white comes off the horse's own part: it passes on what a twin without them
 * passes on (Equoria-nh9na, Equoria-iz9sf). For a new horse without parents
 * they show on top of the fit instead (`showLeftOutWhite`).
 *
 * The masks are generated once and never redrawn: nothing here rewrites a
 * stored development block, and words are always read from it.
 *
 * Every builder never throws: a failure becomes a quarantined block with no
 * development block. A foal whose parent has no block yet, or one still
 * waiting for its own parents, waits (quarantined) and is finished by the
 * markings backfill. A parent whose block is quarantined for good (no
 * readable words, a failed build) is stood in for by a draw from the
 * population prior, as for an unknown parent, and the foal's block lists it
 * ('parentOrdinaryWhiteStoodIn'), so no line waits forever.
 *
 * With words, a seed whose intervals hold no probability (a word reached at a
 * single scan point) or whose fit cannot be saved is a failed attempt; up to
 * 64 seeds are tried before 'liveMarkingsUnreachable'.
 *
 * Pure: no database access.
 */

import {
  developOrdinaryWhiteMasks,
  developmentModelVersion,
  legRegions,
  liabilityIntervalsForLiveWord,
  liveFaceWords,
  liveLegWords,
  newDevelopmentSeed,
  ordinaryWhiteLabels,
  ordinaryWhiteRegions,
  seededDevelopmentRandom,
} from './appearanceMarkingGeometry.mjs';
import {
  drawConditionedOrdinaryWhite,
  drawFoundationOrdinaryWhite,
  drawInheritedOrdinaryWhite,
  drawPatternEffects,
  isLatentOrdinaryWhiteValue,
  ordinaryWhiteModelVersion,
  ordinaryWhitePatternFacts,
  ordinaryWhitePriorMeans,
  parentAverageOrdinaryWhite,
  realizedOrdinaryWhiteLiabilities,
  saveWhiteLeftOutOfFit,
  sumPatternEffects,
} from './appearanceMarkingModel.mjs';
import {
  awaitsParentOrdinaryWhite,
  isPlainObject,
  quarantinedOrdinaryWhiteBlock,
  readOrdinaryWhiteBlock,
} from './appearanceMarkingRecordReader.mjs';
import { mendelianSamplingScale } from './appearancePigmentModel.mjs';
import { splashMarkingStrength } from './splashMarkingStrength.mjs';

// The stored development block's shape is the geometry's (kept here for its importers).
export { developmentBlockProblems } from './appearanceMarkingGeometry.mjs';
// The reading half of the block, split out of this file (Equoria-iz9sf).
export {
  awaitsParentOrdinaryWhite,
  ordinaryWhiteBlockProblems,
  ordinaryWhiteLabelsOf,
  ordinaryWhitePairProblems,
  quarantinedOrdinaryWhiteBlock,
  readOrdinaryWhiteBlock,
} from './appearanceMarkingRecordReader.mjs';
import { buildFailedProblem, lateBuild } from './appearanceLateBuild.mjs';

const maxSeedAttempts = 64;
const maxConditionedAttempts = 8;
/** White genes (covariate ids) marks are rolled without. Never W20, W34 or W35, which every roll counts. */
const genesMarksWereRolledWithout = Object.freeze([
  'tobiano',
  'frameOvero',
  'splashWhite',
  'sabino1',
  'dominantWhite',
]);

const quarantined = (kind, problems) => ({
  ordinaryWhite: quarantinedOrdinaryWhiteBlock(kind, problems),
  development: null,
});

/**
 * The live marking words of a phenotype, checked against the live
 * vocabulary.
 *
 * @param {unknown} liveMarkings - a phenotype (faceMarking, legMarkings)
 * @returns {{ words: Object<string, string>|null, problems: object[] }}
 */
export function liveMarkingWords(liveMarkings) {
  if (!isPlainObject(liveMarkings) || !isPlainObject(liveMarkings.legMarkings)) {
    return { words: null, problems: [{ code: 'liveMarkingsMissing' }] };
  }
  const words = { face: liveMarkings.faceMarking };
  for (const leg of legRegions) {
    words[leg] = liveMarkings.legMarkings[leg];
  }
  const problems = ordinaryWhiteRegions
    .filter(region => !(region === 'face' ? liveFaceWords : liveLegWords).includes(words[region]))
    .map(region => ({ code: 'liveMarkingUnknown', region }));
  return problems.length > 0 ? { words: null, problems } : { words, problems };
}

function readsAs(masks, words) {
  const labels = ordinaryWhiteLabels(masks);
  return (
    labels.face.legacyTerm === words.face &&
    legRegions.every(leg => labels.legs[leg].legacyTerm === words[leg])
  );
}

/**
 * The one draw failure that means "these intervals cannot be drawn on", not a
 * bug. 'ordinaryWhiteDrawExhausted' is not one: it means the random source
 * never gave a usable draw (a broken source), so it throws and the build
 * fails (Equoria-8cj34).
 */
const unreachableDrawError = 'ordinaryWhiteIntervalUnreachable';

/**
 * A conditioned draw, or null when the intervals hold no probability for it
 * (for example a word that holds at a single scan point: a zero-width
 * interval). Any other error is a bug and still throws.
 */
function conditionedDrawOrNull(input) {
  try {
    return drawConditionedOrdinaryWhite(input);
  } catch (error) {
    if (error?.message === unreachableDrawError) {
      return null;
    }
    throw error;
  }
}

/** Whether every value of a fit can be saved. */
const isWithinLimits = values =>
  Object.values(values).every(part => Object.values(part).every(isLatentOrdinaryWhiteValue));

/**
 * The block and development for a prior. With words, each seed is tried until
 * every word is reachable, and the draw is conditioned on the words; without,
 * the first seed and a free draw are used. Only with words: `keptBreedingValues`
 * stay as they are and just the horse's own part is fitted; `leftOutOfFit` names
 * the white genes the words do not know (an empty list: they know them all). With
 * `showLeftOutWhite` the white of those genes shows on top of the fit instead of coming off
 * the horse's own part: the masks can then read as more white than the words, and the own
 * and inherited parts are those of a twin without the genes. No random number is used for it.
 */
function realize({
  prior,
  words,
  colorGenotype,
  keptBreedingValues,
  leftOutOfFit = genesMarksWereRolledWithout,
  showLeftOutWhite = false,
  nextSeed,
  rng,
  provenance,
}) {
  const genes = {
    facts: ordinaryWhitePatternFacts(colorGenotype),
    splashStrength: splashMarkingStrength(colorGenotype?.SW_SplashWhite),
  };
  const { centre, scale } = keptBreedingValues ? { centre: keptBreedingValues, scale: 0 } : prior;
  const attempts = words === null ? 1 : maxSeedAttempts;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const seed = nextSeed();
    const effects = drawPatternEffects({ seed, ...genes });
    const wholeShifts = sumPatternEffects(effects);
    if (words === null) {
      const values = { ...prior.freeDraw(), patternShifts: wholeShifts };
      return finish(seed, values, values, provenance);
    }
    const patternShifts = sumPatternEffects(effects, leftOutOfFit);
    const intervals = {};
    for (const region of ordinaryWhiteRegions) {
      intervals[region] = liabilityIntervalsForLiveWord({
        seed,
        region,
        liveWord: words[region],
      }).map(([low, high]) => [low - patternShifts[region], high - patternShifts[region]]);
    }
    if (ordinaryWhiteRegions.some(region => intervals[region].length === 0)) {
      continue;
    }
    for (let draw = 0; draw < maxConditionedAttempts; draw++) {
      const drawn = conditionedDrawOrNull({ centre, scale, intervals, rng });
      const fitted = { ...drawn, patternShifts };
      if (drawn === null || !isWithinLimits(fitted)) {
        // A failed attempt (no probability, or a value that could not be saved), so the next
        // seed is tried. Checked before white is moved: a twin without the genes fails too.
        break;
      }
      const saved = saveWhiteLeftOutOfFit(fitted, wholeShifts);
      const result = finish(seed, fitted, saved, provenance);
      if (!readsAs(result.development.ordinaryWhiteMasks, words)) {
        continue;
      }
      if (!showLeftOutWhite) {
        return result;
      }
      const shown = { ...drawn, patternShifts: wholeShifts };
      return finish(seed, shown, shown, provenance);
    }
  }
  return quarantined(provenance.kind, [{ code: 'liveMarkingsUnreachable' }]);
}

/** The masks come from the `drawn` values, the block keeps the `saved` ones. */
function finish(seed, drawn, saved, provenance) {
  return {
    ordinaryWhite: {
      ordinaryWhiteModelVersion,
      status: 'current',
      ...saved,
      provenance,
      problems: [],
    },
    development: {
      developmentModelVersion,
      seed,
      ordinaryWhiteMasks: developOrdinaryWhiteMasks({
        seed,
        liabilities: realizedOrdinaryWhiteLiabilities(drawn),
      }),
    },
  };
}

/** The words to condition on, or null for a free draw; problems when unreadable. */
function wordsFor(liveMarkings) {
  return liveMarkings === undefined
    ? { words: null, problems: [] }
    : liveMarkingWords(liveMarkings);
}

/**
 * A foundation horse: breed priors from its breed's marking data, its own
 * developmental seed, and (before the cutover) its live words. The last three
 * inputs are for a build with words, see realize.
 *
 * @param {{ markingBias?: unknown, colorGenotype?: unknown, liveMarkings?: unknown, rng: () => number,
 *   keptBreedingValues?: Object<string, number>, leftOutOfFit?: string[], showLeftOutWhite?: boolean }} input
 * @returns {{ ordinaryWhite: object, development: object|null }} never throws
 */
export function buildFoundationOrdinaryWhite({
  markingBias,
  colorGenotype,
  liveMarkings,
  rng,
  keptBreedingValues,
  leftOutOfFit,
  showLeftOutWhite,
}) {
  try {
    const read = wordsFor(liveMarkings);
    if (read.problems.length > 0) {
      return quarantined('breedSeed', read.problems);
    }
    const { means, sources } = ordinaryWhitePriorMeans({ markingBias });
    return realize({
      prior: { centre: means, scale: 1, freeDraw: () => drawFoundationOrdinaryWhite(means, rng) },
      words: read.words,
      colorGenotype,
      keptBreedingValues,
      leftOutOfFit,
      showLeftOutWhite,
      nextSeed: () => newDevelopmentSeed(rng),
      rng,
      provenance: {
        kind: 'breedSeed',
        regions: sources,
        conditionedOn: read.words ? 'liveMarkings' : 'nothing',
      },
    });
  } catch (error) {
    return quarantined('breedSeed', [buildFailedProblem(error)]);
  }
}

function inherited({
  sireBlock,
  damBlock,
  colorGenotype,
  liveMarkings,
  keptBreedingValues,
  leftOutOfFit,
  rng,
  relatedness,
  nextSeed,
}) {
  try {
    const parents = [
      ['sire', readOrdinaryWhiteBlock(sireBlock)],
      ['dam', readOrdinaryWhiteBlock(damBlock)],
    ];
    const parentProblems = parents
      .filter(([, parentRead]) => parentRead.state !== 'current' && !neverCurrent(parentRead))
      .map(([parent, parentRead]) => ({
        code: 'parentOrdinaryWhiteNotCurrent',
        parent,
        state: parentRead.state,
      }));
    if (parentProblems.length > 0) {
      return quarantined('inherited', parentProblems);
    }
    const read = wordsFor(liveMarkings);
    if (read.problems.length > 0) {
      return quarantined('inherited', read.problems);
    }
    // A parent whose block can never become current is stood in for by a
    // draw from the population prior, as for an unknown parent, so its line
    // is never left waiting. The foal's block says so.
    const standInMeans = ordinaryWhitePriorMeans().means;
    const stoodIn = [];
    const valuesOf = (parent, parentRead) => {
      if (parentRead.state === 'current') {
        return parentRead.block.breedingValues;
      }
      stoodIn.push({
        code: 'parentOrdinaryWhiteStoodIn',
        parent,
        reasons: parentRead.block.problems.map(problem => problem?.code),
      });
      return drawFoundationOrdinaryWhite(standInMeans, rng).breedingValues;
    };
    const sireValues = valuesOf(...parents[0]);
    const damValues = valuesOf(...parents[1]);
    const built = realize({
      prior: {
        centre: parentAverageOrdinaryWhite(sireValues, damValues),
        scale: mendelianSamplingScale(relatedness.sireInbreeding, relatedness.damInbreeding),
        freeDraw: () => drawInheritedOrdinaryWhite(sireValues, damValues, rng, relatedness),
      },
      words: read.words,
      colorGenotype,
      keptBreedingValues,
      leftOutOfFit,
      nextSeed,
      rng,
      provenance: {
        kind: 'inherited',
        regions: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 'inherited'])),
        conditionedOn: read.words ? 'liveMarkings' : 'nothing',
      },
    });
    if (stoodIn.length > 0 && built.ordinaryWhite.status === 'current') {
      built.ordinaryWhite.problems = stoodIn;
    }
    return built;
  } catch (error) {
    return quarantined('inherited', [buildFailedProblem(error)]);
  }
}

/**
 * Whether a parent's block is quarantined for good: quarantined for any
 * reason but one it waits on, its own parents or a late build given its horse
 * number (so: no readable words, words no seed could reach, a failed build).
 * Nothing would ever finish it, so its foals must not wait for it.
 */
function neverCurrent(parentRead) {
  return parentRead.state === 'quarantined' && !awaitsParentOrdinaryWhite(parentRead.block);
}

/**
 * A foal: its parents' breeding values only (never their masks, residuals or
 * words), Mendelian sampling reduced for inbred parents, its own seed and
 * (before the cutover) its own live words. `keptBreedingValues` and
 * `leftOutOfFit` are for a second build with words, see realize.
 *
 * @param {{ sireBlock: unknown, damBlock: unknown, colorGenotype?: unknown, liveMarkings?: unknown,
 *   keptBreedingValues?: Object<string, number>, leftOutOfFit?: string[],
 *   rng: () => number, relatedness?: { sireInbreeding?: number, damInbreeding?: number } }} input
 * @returns {{ ordinaryWhite: object, development: object|null }} never throws
 */
export function buildInheritedOrdinaryWhite({ relatedness = {}, rng, ...input }) {
  return inherited({ ...input, rng, relatedness, nextSeed: () => newDevelopmentSeed(rng) });
}

/** A deterministic draw source and seed source for one horse and purpose (backfills). */
function horseSources(horseId, purpose) {
  const seedRng = seededDevelopmentRandom(`horse:${horseId}`, `${purpose}Seed`);
  return {
    rng: seededDevelopmentRandom(`horse:${horseId}`, purpose),
    nextSeed: () => newDevelopmentSeed(seedRng),
  };
}

/**
 * A waiting foal once both parents have current blocks (the backfill): the
 * birth rule with draws seeded from `horseId`, the text the caller passes (the
 * scripts make it from their seed and the foal's number).
 */
export function buildLateInheritedOrdinaryWhite({ horseId, relatedness = {}, ...input }) {
  return lateBuild(horseId, {
    draws: () => horseSources(horseId, 'lateInherited'),
    build: sources => inherited({ ...input, relatedness, ...sources }),
    waits: built => awaitsParentOrdinaryWhite(built.ordinaryWhite),
    quarantine: quarantined,
  });
}

/**
 * A horse that existed before this slice (the backfill): breed priors,
 * conditioned on the words it shows, every region 'legacyInferred'.
 * Deterministic per `horseId` (see above). A horse with no readable words is
 * quarantined (nothing is guessed).
 *
 * @param {{ horseId: number, markingBias?: unknown, colorGenotype?: unknown, phenotype: unknown }} input
 * @returns {{ ordinaryWhite: object, development: object|null }} never throws
 */
export function buildLegacySeedOrdinaryWhite({ horseId, markingBias, colorGenotype, phenotype }) {
  try {
    const read = liveMarkingWords(phenotype);
    if (read.problems.length > 0) {
      return quarantined('legacySeed', read.problems);
    }
    const { means } = ordinaryWhitePriorMeans({ markingBias });
    const { rng, nextSeed } = horseSources(horseId, 'legacySeed');
    return realize({
      prior: { centre: means, scale: 1, freeDraw: () => drawFoundationOrdinaryWhite(means, rng) },
      words: read.words,
      colorGenotype,
      nextSeed,
      rng,
      provenance: {
        kind: 'legacySeed',
        regions: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 'legacyInferred'])),
        conditionedOn: 'liveMarkings',
      },
    });
  } catch (error) {
    return quarantined('legacySeed', [buildFailedProblem(error)]);
  }
}
