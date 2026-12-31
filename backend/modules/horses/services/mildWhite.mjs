/**
 * mildWhite.mjs (Equoria-lvdh1)
 *
 * The two mild white genes, W34 and W35. A horse with one keeps its own color (owner ruling
 * Q-DESK-1231 A). Whether its white clearly shows is rolled once, at birth, and saved on its
 * phenotype as `mildWhiteShows` (Q-DESK-1273 A):
 *
 *   - yes: it has at least one clear sign, a blaze, a stocking or body white, and its white
 *     pattern reads "Sabino" (storedMarkings.mjs). Two copies always show;
 *   - no: it has a raised chance of every ordinary mark (whiteEnhancementLevel), and very few of
 *     these horses have no white at all. Its marks are held below the clear signs, unless it has
 *     another white gene: a mild gene never takes away white that another gene gave.
 *
 * The answer is saved because marks cannot tell: a horse without the genes can have a blaze. It
 * is not one of the fields a player is sent (publicGenotypeView.mjs). A horse that a stronger
 * gene makes white has nothing more to show, so nothing is rolled for it.
 *
 * Only a carrier draws here, after every other marking, so all other horses keep their draws.
 */

import { mildWhiteCopies, whiteEnhancerCopies } from './coatColorNaming.mjs';
import { carriesWhitePatternGene } from './markingWhiteEnhancer.mjs';

const oneCopyShows = 0.5;
/** Of the carriers that do not show it clearly, the share without any white (Q-DESK-1273: "very few"). */
const plainShare = 0.05;

const isMarked = word => typeof word === 'string' && word !== 'none';

/** Whether a horse has one of the owner's clear signs: body white, a high stocking or a blaze. */
export function showsClearWhite({ faceMarking, legMarkings, advancedMarkings }) {
  return (
    faceMarking === 'blaze' ||
    Object.values(legMarkings).includes('stocking') ||
    advancedMarkings?.bodyWhitePresent === true
  );
}

/** Whether a face or a leg has any white. */
export const hasMarkedRegion = ({ faceMarking, legMarkings }) =>
  isMarked(faceMarking) || Object.values(legMarkings).some(isMarked);

/** Whether another gene, W20 or a white-pattern gene, may have given a mild carrier its white. */
const hasOtherWhiteGene = colorGenotype =>
  whiteEnhancerCopies(colorGenotype.W_DominantWhite) > 0 || carriesWhitePatternGene(colorGenotype);

/** Whether marks are held below the clear signs: the answer was no, and no other gene gave them. */
export const isHeldBelowClearWhite = ({ mildWhiteShows }, colorGenotype) =>
  mildWhiteShows === false && !hasOtherWhiteGene(colorGenotype);

/** The face and legs with a blaze held to a strip, and a stocking to a sock. */
export function heldBelowClearWhite(markings) {
  return {
    ...markings,
    faceMarking: markings.faceMarking === 'blaze' ? 'strip' : markings.faceMarking,
    legMarkings: Object.fromEntries(
      Object.entries(markings.legMarkings).map(([leg, word]) => [
        leg,
        word === 'stocking' ? 'sock' : word,
      ]),
    ),
  };
}

/**
 * A horse saved as showing its white keeps a clear sign when a later limit took its only one:
 * body white, which every breed can have. Any other markings are returned as they came.
 */
export function keepClearWhite(markings) {
  return markings.mildWhiteShows === true && !showsClearWhite(markings)
    ? withBody(markings)
    : markings;
}

const withBody = markings => ({
  ...markings,
  advancedMarkings: { ...markings.advancedMarkings, bodyWhitePresent: true },
});
const withFace = (markings, faceMarking) => ({ ...markings, faceMarking });
const withLeg = (markings, leg, word) => ({
  ...markings,
  legMarkings: { ...markings.legMarkings, [leg]: word },
});

const pickOne = (list, rng) => list[Math.floor(rng() * list.length)];

/** The words of a breed's table that it gives a chance, without those named. */
const wordsWithChance = (table, without) =>
  Object.fromEntries(
    Object.entries(table).filter(([word, chance]) => chance > 0 && !without.includes(word)),
  );

/** One clear sign the breed allows. A leg that is marked already is raised before another is marked. */
function withClearSign(markings, { faceTable, legTable }, rng) {
  const signs = [withBody];
  if (faceTable.blaze > 0) {
    signs.push(marks => withFace(marks, 'blaze'));
  }
  if (legTable.stocking > 0) {
    signs.push(marks => {
      const legs = Object.keys(marks.legMarkings);
      const marked = legs.filter(leg => isMarked(marks.legMarkings[leg]));
      return withLeg(marks, pickOne(marked.length > 0 ? marked : legs, rng), 'stocking');
    });
  }
  return pickOne(signs, rng)(markings);
}

/** One ordinary mark the breed allows, for a horse without any; a breed without white has none. */
function withOrdinaryMark(markings, { faceTable, legTable, pickWord }, rng) {
  const faceWords = wordsWithChance(faceTable, ['none', 'blaze']);
  const legWords = wordsWithChance(legTable, ['none', 'stocking']);
  const kinds = [];
  if (Object.keys(faceWords).length > 0) {
    kinds.push(marks => withFace(marks, pickWord(faceWords, rng)));
  }
  if (Object.keys(legWords).length > 0) {
    kinds.push(marks =>
      withLeg(marks, pickOne(Object.keys(marks.legMarkings), rng), pickWord(legWords, rng)),
    );
  }
  return kinds.length > 0 ? pickOne(kinds, rng)(markings) : markings;
}

const withoutMarks = markings => ({
  ...markings,
  faceMarking: 'none',
  legMarkings: Object.fromEntries(Object.keys(markings.legMarkings).map(leg => [leg, 'none'])),
});

/**
 * A newborn's finished markings with its mild white decided. Markings of a horse without W34 or
 * W35 are returned as they came, and nothing is drawn.
 *
 * @param {object} markings - every marking of the horse, made and limited
 * @param {{ colorGenotype: object|null, colorName: string|null, rng: () => number,
 *   breedLimits: { faceTable: object, legTable: object, pickWord: Function } }} input -
 *   breedLimits: the marks the breed gives a chance, by region
 * @returns {object}
 */
export function withMildWhite(markings, { colorGenotype, colorName, rng, breedLimits }) {
  const copies = mildWhiteCopies(colorGenotype?.W_DominantWhite);
  if (copies === 0 || colorName?.includes('Dominant White')) {
    return markings;
  }
  if (copies === 2 || rng() < oneCopyShows) {
    const shown = { ...markings, mildWhiteShows: true };
    return showsClearWhite(shown) ? shown : withClearSign(shown, breedLimits, rng);
  }
  const answered = { ...markings, mildWhiteShows: false };
  const isHeld = isHeldBelowClearWhite(answered, colorGenotype);
  const quiet = isHeld ? heldBelowClearWhite(answered) : answered;
  if (rng() < plainShare) {
    return isHeld ? withoutMarks(quiet) : quiet;
  }
  return hasMarkedRegion(quiet) ? quiet : withOrdinaryMark(quiet, breedLimits, rng);
}
