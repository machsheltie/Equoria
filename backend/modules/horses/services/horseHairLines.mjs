/**
 * horseHairLines.mjs
 *
 * The words a player reads for a horse's mane, tail and feathering
 * (Equoria-yk3fi; owner rulings Q-DESK-1012 A, Q-DESK-643 A, q205), and for a
 * curly coat (Equoria-aferp; Q-DESK-1013 A). A look is free to see; estimates
 * and gene results stay behind the vet's paid test. Nothing calls this yet
 * (appearanceHairNotLive.test.mjs): Equoria-8xxnf.16.3 connects it, and
 * Equoria-8xxnf.42 gives it the genes.
 *
 * Pure: no database access.
 */

import { readAppearanceTendencyRecord } from './appearanceTendencyRecord.mjs';
import { curlyBreedName, playerHairDisclosure } from './appearanceHairPhenotype.mjs';
import { storedMarkingsOf } from './storedMarkings.mjs';

/** Lighter feathering is not worth a line. */
const shownFeathering = new Set(['Moderate', 'Heavy']);

/** "Long, thick" as "Long, sparse": the length stays. */
const asSparse = value => `${value.split(', ')[0]}, sparse`;

/**
 * The hair lines of a horse, in the order shown: Mane, Tail, then Feathering
 * when it is Moderate or Heavy, then Coat texture. Empty when no hair can be
 * read. A horse whose record is damaged never makes it throw.
 *
 * - The "Sparse mane and tail" marking makes both sparse, whatever the record says.
 * - Feathering drawn from the general default, with no source for the breed, is
 *   left out.
 * - Without readable genes there is no Coat texture and no thinning by a gene. An
 *   American Bashkir Curly gets no lines at all then; every other horse keeps the
 *   lines of its hair record, even one whose genes would change them.
 * - Coat texture shows for an American Bashkir Curly, "Curly" or "Straight" (a
 *   wavy coat is not a curly one), and for any other horse that is curly.
 *
 * @param {{ appearanceTendencies?: unknown, phenotype?: unknown,
 *   breed?: { name?: string }|null }|null|undefined} horse
 * @param {{ interpretation?: object|null }} [genes] - the horse's genes as resolved
 * @returns {{ label: 'Mane'|'Tail'|'Feathering'|'Coat texture', value: string }[]}
 */
export function horseHairLines(horse, { interpretation = null } = {}) {
  const read = readAppearanceTendencyRecord(horse?.appearanceTendencies);
  if (read.state !== 'current') {
    return [];
  }
  const { hair } = read.record;
  const { looks } = playerHairDisclosure({ hairBlock: hair, interpretation });
  if (looks.length === 0) {
    return [];
  }
  const wordsOf = label => looks.find(look => look.label === label)?.value;
  const texture = wordsOf('Coat texture');
  const isCurlyBreed = horse.breed?.name === curlyBreedName;
  if (isCurlyBreed && texture === undefined) {
    return [];
  }
  const { advancedMarkings } = storedMarkingsOf(horse.phenotype);
  const sparse = advancedMarkings?.sparseManeTailPresent === true;
  const lines = ['Mane', 'Tail'].map(label => ({
    label,
    value: sparse ? asSparse(wordsOf(label)) : wordsOf(label),
  }));
  const feathering = wordsOf('Feathering');
  if (shownFeathering.has(feathering) && hair.provenance.axes.feathering !== 'populationDefault') {
    lines.push({ label: 'Feathering', value: feathering });
  }
  if (isCurlyBreed || texture === 'Curly') {
    lines.push({ label: 'Coat texture', value: texture === 'Curly' ? 'Curly' : 'Straight' });
  }
  return lines;
}
