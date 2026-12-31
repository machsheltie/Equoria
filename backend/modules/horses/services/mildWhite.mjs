/**
 * mildWhite.mjs (Equoria-lvdh1)
 *
 * The two mild white genes, W34 and W35. A horse with one keeps its own color (owner ruling
 * Q-DESK-1231 A), and the gene only adds to the white its other genes gave (Q-DESK-1273 A):
 * the markings are first made exactly as for the same horse without the gene, from the same
 * draws, and then the gene's own white is put on them. Each copy is one more chance of a mark
 * on a region without one, and one step more white on a region with one, as a W20 copy is.
 *
 * Whether that white clearly shows is rolled once, at birth:
 *
 *   - it shows: the gene gives at least one clear sign, a blaze, a stocking or body white,
 *     which the horse would not have without it. Two copies always show;
 *   - it does not: the gene still adds ordinary marks, never a clear sign, and very few of
 *     these horses have no white at all. A horse whose only white gene is the mild one is held
 *     below the clear signs altogether, so that about half of them show one; a horse with
 *     another white gene keeps all the white that gene gave.
 *
 * The answer is saved on the phenotype as `mildWhiteShows`. It is read from one comparison, the
 * horse with the gene's white against the same horse without it (withAnswer), and it alone makes
 * the white pattern read "Sabino" (storedMarkings.mjs): the finished marks cannot tell, because
 * a horse without the gene can have a blaze. It is not one of the fields a player is sent
 * (publicGenotypeView.mjs). A horse that a stronger gene makes white has nothing to show, so no
 * answer is saved for it.
 *
 * Only a carrier draws here, always the same number, after every other marking.
 */

import { mildWhiteAlleles, mildWhiteCopies, whiteEnhancerCopies } from './coatColorNaming.mjs';
import {
  faceWeightsFor,
  legMarkingDefaults,
  maxMarkedLegs,
  sampleWeightedFromMap,
} from './markingBreedLimits.mjs';
import {
  carriesWhitePatternGene,
  enhancedChance,
  faceMarkingLadder,
  legMarkingLadder,
  stepMarking,
  whiteEnhancementLevel,
} from './markingWhiteEnhancer.mjs';

const oneCopyShows = 0.5;
/** Of the carriers that do not show it clearly, the share without any white (Q-DESK-1273: "very few"). */
const plainShare = 0.05;

const isMarked = word => typeof word === 'string' && word !== 'none';
const hasBodyWhite = ({ advancedMarkings }) => advancedMarkings?.bodyWhitePresent === true;

/** Whether a face or a leg has any white. */
const hasMarkedRegion = ({ faceMarking, legMarkings }) =>
  isMarked(faceMarking) || Object.values(legMarkings).some(isMarked);

/** Whether another gene, W20 or a white-pattern gene, may have given a mild carrier its white. */
const hasOtherWhiteGene = colorGenotype =>
  whiteEnhancerCopies(colorGenotype.W_DominantWhite) > 0 || carriesWhitePatternGene(colorGenotype);

/** The same genes without W34 and W35; those of a horse without them are returned as they came. */
export function withoutMildWhite(colorGenotype) {
  const wPair = colorGenotype?.W_DominantWhite;
  if (mildWhiteCopies(wPair) === 0) {
    return colorGenotype;
  }
  const others = wPair.split('/').map(allele => (mildWhiteAlleles.includes(allele) ? 'w' : allele));
  return { ...colorGenotype, W_DominantWhite: others.join('/') };
}

// --- the answer ------------------------------------------------------------

/**
 * Whether a horse has a clear sign, body white, a stocking or a blaze, where the same horse
 * without the mild gene has none.
 */
function raisesClearWhite(markings, without) {
  return (
    (markings.faceMarking === 'blaze' && without.faceMarking !== 'blaze') ||
    Object.entries(markings.legMarkings).some(
      ([leg, word]) => word === 'stocking' && without.legMarkings[leg] !== 'stocking',
    ) ||
    (hasBodyWhite(markings) && !hasBodyWhite(without))
  );
}

/** The markings with the one saved answer: whether the mild gene itself gave a clear sign. */
const withAnswer = (markings, without) => ({
  ...markings,
  mildWhiteShows: raisesClearWhite(markings, without),
});

// --- draws and limits ------------------------------------------------------

/**
 * Every random number a carrier uses, drawn at once, so that the live game and the hidden
 * genetics, which add the white to different marks, use the same ones.
 */
export function drawMildWhite(rng) {
  const mark = () => ({ chance: rng(), word: rng() });
  return {
    shows: rng(),
    plain: rng(),
    face: mark(),
    legs: [mark(), mark(), mark(), mark()],
    kind: rng(),
    leg: rng(),
    word: rng(),
  };
}

/** The words a table gives a chance, each also up to `level` steps bigger. */
const reachableWords = (table, ladder, level) =>
  ladder.filter((_, index) =>
    ladder.some((word, i) => table[word] > 0 && i <= index && index <= i + level),
  );

/**
 * What the breed allows a carrier. A face white the horse's sex may never have (Q-DESK-964 A) is
 * never given; any other mark may be stepped past the breed's table, as W20 white is.
 */
function limitsOf({ breedGeneticProfile, colorGenotype, sex, legLimitSex }) {
  const bias = breedGeneticProfile?.markingBias;
  const level = whiteEnhancementLevel(colorGenotype);
  const faceTable = faceWeightsFor(bias, sex);
  const maxLegs = maxMarkedLegs(bias, legLimitSex);
  const legChance = bias?.legsGeneralProbability ?? legMarkingDefaults.legsGeneralProbability;
  const hasLegWhite = legChance > 0 && maxLegs > 0;
  const legTable = hasLegWhite
    ? (bias?.legSpecificProbabilities ?? legMarkingDefaults.legSpecificProbabilities)
    : {};
  const faceMayBe = word => !bias?.faceBySex || faceTable[word] > 0;
  return {
    level,
    faceTable,
    faceMayBe,
    faceWords: reachableWords(faceTable, faceMarkingLadder, level).filter(faceMayBe),
    legChance: hasLegWhite ? legChance : 0,
    legTable,
    legWords: reachableWords(legTable, legMarkingLadder, level),
    maxLegs,
  };
}

// --- adding white ----------------------------------------------------------

const withBody = markings => ({
  ...markings,
  advancedMarkings: { ...markings.advancedMarkings, bodyWhitePresent: true },
});
const withFace = (markings, faceMarking) => ({ ...markings, faceMarking });
const withLeg = (markings, leg, word) => ({
  ...markings,
  legMarkings: { ...markings.legMarkings, [leg]: word },
});

const pickOne = (list, roll) => list[Math.floor(roll * list.length)];

/** The words of a breed's table that it gives a chance, without those named. */
const wordsWithChance = (table, without) =>
  Object.fromEntries(
    Object.entries(table).filter(([word, chance]) => chance > 0 && !without.includes(word)),
  );

/** The chance that a face rolled from the table is marked. */
function markedShare(faceTable) {
  const marked = Object.values(wordsWithChance(faceTable, ['none'])).reduce((sum, w) => sum + w, 0);
  return marked > 0 ? marked / (marked + Math.max(0, faceTable.none ?? 0)) : 0;
}

/** Each copy's white on every region: one more chance of a mark, or one step on the mark it has. */
function raised(markings, copies, draws, limits) {
  const { level, faceTable, faceMayBe, legChance, legTable, maxLegs } = limits;
  /** The biggest word of up to `steps` steps that the face may have, else the word it had. */
  const steppedFace = (word, steps, had) =>
    Array.from({ length: steps + 1 }, (_, i) =>
      stepMarking(word, faceMarkingLadder, steps - i),
    ).find(faceMayBe) ?? had;

  let face = markings.faceMarking;
  if (isMarked(face)) {
    face = steppedFace(face, copies, face);
  } else if (draws.face.chance < enhancedChance(markedShare(faceTable), copies - 1)) {
    const words = wordsWithChance(faceTable, ['none']);
    face = steppedFace(
      sampleWeightedFromMap(words, () => draws.face.word),
      level,
      face,
    );
  }

  let markedLegs = Object.values(markings.legMarkings).filter(isMarked).length;
  const legs = Object.entries(markings.legMarkings).map(([leg, word], i) => {
    if (isMarked(word)) {
      return [leg, stepMarking(word, legMarkingLadder, copies)];
    }
    if (markedLegs >= maxLegs || !(draws.legs[i].chance < enhancedChance(legChance, copies - 1))) {
      return [leg, word];
    }
    markedLegs += 1;
    const rolled = sampleWeightedFromMap(legTable, () => draws.legs[i].word) ?? 'coronet';
    return [leg, stepMarking(rolled, legMarkingLadder, level)];
  });
  return { ...markings, faceMarking: face, legMarkings: Object.fromEntries(legs) };
}

/**
 * The markings with one clear sign more than `without` has, unless they have it already. The
 * breed must give the sign a chance; body white every breed can have. A leg that is marked
 * already is raised before another is marked.
 */
function withClearSign(markings, without, draws, { faceTable, legTable, maxLegs }) {
  if (raisesClearWhite(markings, without)) {
    return markings;
  }
  const signs = [withBody];
  if (faceTable.blaze > 0 && markings.faceMarking !== 'blaze') {
    signs.push(marks => withFace(marks, 'blaze'));
  }
  const legs = Object.keys(markings.legMarkings);
  const marked = legs.filter(leg => isMarked(markings.legMarkings[leg]));
  const canRise = marked.filter(leg => markings.legMarkings[leg] !== 'stocking');
  const free = marked.length < maxLegs ? legs.filter(leg => !marked.includes(leg)) : [];
  const candidates = canRise.length > 0 ? canRise : free;
  if (legTable.stocking > 0 && candidates.length > 0) {
    signs.push(marks => withLeg(marks, pickOne(candidates, draws.leg), 'stocking'));
  }
  return pickOne(signs, draws.kind)(markings);
}

/** One ordinary mark the breed allows, for a horse without any; a breed without white has none. */
function withOrdinaryMark(markings, draws, { faceTable, legTable }) {
  const wordFrom = words => sampleWeightedFromMap(words, () => draws.word);
  const faceWords = wordsWithChance(faceTable, ['none', 'blaze']);
  const legWords = wordsWithChance(legTable, ['none', 'stocking']);
  const kinds = [];
  if (Object.keys(faceWords).length > 0) {
    kinds.push(marks => withFace(marks, wordFrom(faceWords)));
  }
  if (Object.keys(legWords).length > 0) {
    const legs = Object.keys(markings.legMarkings);
    kinds.push(marks => withLeg(marks, pickOne(legs, draws.leg), wordFrom(legWords)));
  }
  return kinds.length > 0 ? pickOne(kinds, draws.kind)(markings) : markings;
}

const withoutMarks = markings => ({
  ...markings,
  faceMarking: 'none',
  legMarkings: Object.fromEntries(Object.keys(markings.legMarkings).map(leg => [leg, 'none'])),
});

/** The marks without any blaze or stocking. */
const withoutClearMarks = markings => ({
  ...markings,
  faceMarking: markings.faceMarking === 'blaze' ? 'none' : markings.faceMarking,
  legMarkings: Object.fromEntries(
    Object.entries(markings.legMarkings).map(([leg, word]) => [
      leg,
      word === 'stocking' ? 'none' : word,
    ]),
  ),
});

/**
 * The markings with every blaze and stocking held to the biggest smaller mark the horse may
 * have, but never below its marks in `floor`.
 */
function heldBelowClearWhite(markings, floor, { faceWords, legWords }) {
  const held = (word, least, ladder, allowed) => {
    if (word !== ladder.at(-1) || word === least) {
      return word;
    }
    const smaller = allowed.filter(
      other => other !== word && ladder.indexOf(other) >= ladder.indexOf(least),
    );
    return smaller.at(-1) ?? least;
  };
  return {
    ...markings,
    faceMarking: held(markings.faceMarking, floor.faceMarking, faceMarkingLadder, faceWords),
    legMarkings: Object.fromEntries(
      Object.entries(markings.legMarkings).map(([leg, word]) => [
        leg,
        held(word, floor.legMarkings[leg], legMarkingLadder, legWords),
      ]),
    ),
  };
}

/** The marks of a carrier whose mild gene does not clearly show. */
function quietMarks(markings, copies, hasOther, draws, limits) {
  if (draws.plain < plainShare) {
    return hasOther ? markings : withoutMarks(markings);
  }
  const floor = hasOther ? markings : withoutClearMarks(markings);
  const more = raised(markings, copies, draws, limits);
  const quiet = hasOther ? more : heldBelowClearWhite(more, floor, limits);
  return hasMarkedRegion(quiet) ? quiet : withOrdinaryMark(quiet, draws, limits);
}

/**
 * A newborn's finished markings with the white of its mild genes put on them. Markings of a
 * horse without W34 or W35 are returned as they came, and nothing is drawn.
 *
 * @param {object} markings - every marking of the same horse without the genes, limited
 * @param {{ colorGenotype: object|null, colorName: string|null, rng: () => number,
 *   breedLimits: object, draws?: object }} input - breedLimits: see limitsOf; draws: from
 *   drawMildWhite, when they were drawn before
 * @returns {object}
 */
export function withMildWhite(
  markings,
  { colorGenotype, colorName, rng, breedLimits, draws = null },
) {
  const copies = mildWhiteCopies(colorGenotype?.W_DominantWhite);
  if (copies === 0) {
    return markings;
  }
  const drawn = draws ?? drawMildWhite(rng);
  if (colorName?.includes('Dominant White')) {
    return raised(markings, copies, drawn, breedLimits);
  }
  if (copies === 2 || drawn.shows < oneCopyShows) {
    const white = raised(markings, copies, drawn, breedLimits);
    return withAnswer(withClearSign(white, markings, drawn, breedLimits), markings);
  }
  const hasOther = hasOtherWhiteGene(colorGenotype);
  return { ...quietMarks(markings, copies, hasOther, drawn, breedLimits), mildWhiteShows: false };
}

/**
 * withMildWhite for a horse of a breed.
 *
 * @param {object} markings
 * @param {{ breedGeneticProfile: object|null, colorGenotype: object|null, colorName: string|null,
 *   sex?: string, legLimitSex?: string, rng: () => number, draws?: object }} horse -
 *   legLimitSex: the sex whose white-leg limit it follows, if any (markingBreedLimits.mjs)
 * @returns {object}
 */
export function addMildWhite(markings, horse) {
  return mildWhiteCopies(horse.colorGenotype?.W_DominantWhite) === 0
    ? markings
    : withMildWhite(markings, { ...horse, breedLimits: limitsOf(horse) });
}

const biggerWord = (a, b, ladder) => (ladder.indexOf(b) > ladder.indexOf(a) ? b : a);

/**
 * A store horse of the hidden genetics. Its white-pattern genes put their white on the marks it
 * rolled, and its mild gene did the same (`mild`, from addMildWhite, on the marks it rolled):
 * here the two are put together, and the answer is decided again, against the horse as it is
 * without the mild gene. A leg only the mild gene marked is left out above the breed's limit.
 *
 * @param {object} without - the finished markings of the same horse without the mild gene
 * @param {object} mild
 * @param {object} horse - as for addMildWhite, with the `draws` that made `mild`
 * @returns {object}
 */
export function joinMildWhite(without, mild, horse) {
  if (!hasOtherWhiteGene(horse.colorGenotype)) {
    return mild;
  }
  const limits = limitsOf(horse);
  let markedLegs = Object.values(without.legMarkings).filter(isMarked).length;
  const legs = Object.entries(without.legMarkings).map(([leg, word]) => {
    const isNew = !isMarked(word) && isMarked(mild.legMarkings[leg]);
    if (isNew && markedLegs >= limits.maxLegs) {
      return [leg, word];
    }
    markedLegs += isNew ? 1 : 0;
    return [leg, biggerWord(word, mild.legMarkings[leg], legMarkingLadder)];
  });
  const joined = {
    ...mild,
    faceMarking: biggerWord(without.faceMarking, mild.faceMarking, faceMarkingLadder),
    legMarkings: Object.fromEntries(legs),
  };
  if (mild.mildWhiteShows === undefined) {
    return joined;
  }
  const shown = mild.mildWhiteShows ? withClearSign(joined, without, horse.draws, limits) : joined;
  return withAnswer(shown, without);
}

/**
 * The marks of the same horse without the mild gene, with the gene's white in the one place that
 * no hidden mask holds, the body; for a horse whose hidden white could not be made again.
 */
export function withMildWhiteOnBody(without, mild) {
  if (mild.mildWhiteShows === undefined) {
    return without;
  }
  return withAnswer(mild.mildWhiteShows ? withBody(without) : without, without);
}
