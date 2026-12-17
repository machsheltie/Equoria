/**
 * sparseManeTail.mjs
 *
 * Owner rulings Q-DESK-552 A (2026-12-09) and Q-DESK-830 A (2026-12-17),
 * Equoria-41k97 (q338: a visible feature, not a coat color): a new horse of one
 * of the five spotted breeds gets "Sparse mane and tail" about 1 time in 4,
 * recorded as advancedMarkings.sparseManeTailPresent and shown as a plain line
 * with the other markings. It is rolled for each horse from its own breed and
 * never inherited, and no other breed ever has the key. The rate lives only
 * here, never sent to players.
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

/**
 * Roll the sparse mane and tail for a new horse of the named breed. A breed
 * outside the five rolls nothing and gets no key, so its stored markings are
 * exactly as before.
 *
 * @param {string|null|undefined} breedName
 * @param {Function} rng
 * @returns {{ sparseManeTailPresent?: boolean }}
 */
function rollSparseManeTail(breedName, rng) {
  if (typeof breedName !== 'string' || !sparseManeTailBreeds.includes(breedName)) {
    return {};
  }
  return { sparseManeTailPresent: rng() < sparseManeTailRate };
}

/**
 * Add the roll to finished markings, drawn after every other marking so a
 * seeded generator gives every other value exactly as before.
 *
 * @param {{ advancedMarkings: Object }} markings
 * @param {string|null|undefined} breedName
 * @param {Function} rng
 * @returns {Object} the markings with the key added for the five breeds only
 */
export function withSparseManeTail(markings, breedName, rng) {
  return {
    ...markings,
    advancedMarkings: { ...markings.advancedMarkings, ...rollSparseManeTail(breedName, rng) },
  };
}
