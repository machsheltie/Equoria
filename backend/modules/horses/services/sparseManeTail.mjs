/**
 * sparseManeTail.mjs
 *
 * Owner rulings Q-DESK-552 A (2026-12-09) and Q-DESK-830 A (2026-12-17),
 * Equoria-41k97 (q338: a visible feature, not a coat color): a new horse of one
 * of the five spotted breeds gets "Sparse mane and tail" about 1 time in 4,
 * recorded as advancedMarkings.sparseManeTailPresent and shown as a plain line
 * with the other markings. No other breed ever has the key.
 *
 * Owner ruling Q-DESK-1315 A (2026-12-30, Equoria-enm04) replaced "never
 * inherited": a foal of those breeds gets it more often from parents that show it.
 * It is still one roll for each horse; the parents only change its chance. How
 * strongly it runs in families is a game choice, not a known gene. The chances
 * live only here, never sent to players.
 */

/** The five spotted breeds that can have a sparse mane and tail (Q-DESK-830 A); names as in the Breed table. */
export const sparseManeTailBreeds = Object.freeze([
  'Appaloosa',
  'AraAppaloosa',
  'Knabstrupper',
  'Colorado Ranger',
  'British Spotted Pony',
]);

/** About 1 horse in 4 of those breeds (Q-DESK-830 A). Private: never sent to players. */
const sparseManeTailRate = 0.25;

/** The split of every inherited marking flag (markingGenerationService.mjs): sire, dam, and a fresh breed roll. */
const parentWeight = 0.4;
const freshRollWeight = 0.2;

/**
 * What a parent adds: all or nothing by the look it shows now. A parent whose
 * look was never recorded shows none; one with no stored look at all counts as an
 * average horse of the breed.
 *
 * @param {Object|null|undefined} phenotype
 * @returns {number}
 */
function parentShare(phenotype) {
  if (!phenotype) {
    return sparseManeTailRate;
  }
  return phenotype.advancedMarkings?.sparseManeTailPresent === true ? 1 : 0;
}

/** The chance held against the one roll; a horse without parents has its breed's own. */
function sparseManeTailChance(parents) {
  if (!parents) {
    return sparseManeTailRate;
  }
  const [sire, dam] = parents;
  return (
    parentWeight * parentShare(sire) +
    parentWeight * parentShare(dam) +
    freshRollWeight * sparseManeTailRate
  );
}

/**
 * Roll the sparse mane and tail for a new horse of the named breed. A breed
 * outside the five rolls nothing and gets no key, so its stored markings are
 * exactly as before.
 *
 * @param {string|null|undefined} breedName
 * @param {Function} rng
 * @param {Array<Object|null|undefined>|null} [parents]
 * @returns {{ sparseManeTailPresent?: boolean }}
 */
function rollSparseManeTail(breedName, rng, parents) {
  if (typeof breedName !== 'string' || !sparseManeTailBreeds.includes(breedName)) {
    return {};
  }
  return { sparseManeTailPresent: rng() < sparseManeTailChance(parents) };
}

/**
 * Add the roll to finished markings, drawn after every other marking so a
 * seeded generator gives every other value exactly as before.
 *
 * @param {{ advancedMarkings: Object }} markings
 * @param {string|null|undefined} breedName
 * @param {Function} rng
 * @param {Array<Object|null|undefined>|null} [parents] - a foal's `[sirePhenotype, damPhenotype]`;
 *   left out for a new horse without parents
 * @returns {Object} the markings with the key added for the five breeds only
 */
export function withSparseManeTail(markings, breedName, rng, parents) {
  return {
    ...markings,
    advancedMarkings: {
      ...markings.advancedMarkings,
      ...rollSparseManeTail(breedName, rng, parents),
    },
  };
}
