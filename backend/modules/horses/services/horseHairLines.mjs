/**
 * horseHairLines.mjs
 *
 * The words a player reads for a horse's mane, tail and feathering
 * (Equoria-yk3fi; owner rulings Q-DESK-1012 A, Q-DESK-643 A, q205). A look is
 * free to see; estimates and gene results stay behind the vet's paid test.
 * Nothing calls this yet (appearanceHairNotLive.test.mjs); Equoria-8xxnf.16.3
 * connects it.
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
 * when it is Moderate or Heavy. Empty when no hair can be read. Never throws.
 *
 * - The "Sparse mane and tail" marking makes both sparse, whatever the record says.
 * - Feathering drawn from the general default, with no source for the breed, is
 *   left out.
 * - A horse whose coat genes could change these words gets no lines until those
 *   genes are read here.
 *
 * @param {{ appearanceTendencies?: unknown, phenotype?: unknown,
 *   breed?: { name?: string }|null }|null|undefined} horse
 * @returns {{ label: 'Mane'|'Tail'|'Feathering', value: string }[]}
 */
export function horseHairLines(horse) {
  if (horse?.breed?.name === curlyBreedName) {
    return [];
  }
  const read = readAppearanceTendencyRecord(horse?.appearanceTendencies);
  if (read.state !== 'current') {
    return [];
  }
  const { hair } = read.record;
  const { looks } = playerHairDisclosure({ hairBlock: hair });
  if (looks.length === 0) {
    return [];
  }
  const wordsOf = label => looks.find(look => look.label === label).value;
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
  return lines;
}
