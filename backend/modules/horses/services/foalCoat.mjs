/**
 * foalCoat.mjs
 *
 * The finished coat of a foal, from its parents' rows in the database (Equoria-8xxnf.49):
 * the one place that reads what `foalBirthAppearance` needs. It writes nothing.
 *
 * Dark until the genetics cutover (Q-GEN-CUTOVER): nothing calls it
 * (appearanceMarkingNotLive.test.mjs). Equoria-8xxnf.42 connects it.
 */

import { foalBirthAppearance } from './birthAppearance.mjs';
import { parentInbreeding } from './horseCreation.mjs';

/** What a birth needs of a parent. */
const parentFields = {
  id: true,
  sex: true,
  breedId: true,
  colorGenotype: true,
  phenotype: true,
  appearanceGenome: true,
  appearanceTendencies: true,
};

/**
 * Reads both parents and gives their foal's coat.
 *
 * A failed read throws. Today's coat would hide it: the foal would keep a damaged hidden
 * record for life and pass the damage on, while a birth that fails here has written nothing,
 * so the mare stays in foal and the next night tries again. A parent that is read but has a
 * record that cannot be used still gives today's coat, with a warning.
 *
 * @param {object} client - the caller's transaction client, or the global client
 * @param {{ sireId: number, damId: number, breedId: number, breedName: string,
 *   breedGeneticProfile: object|null, sex: string,
 *   rng?: () => number, hiddenRng?: () => number }} foal
 * @returns {Promise<ReturnType<typeof foalBirthAppearance>>}
 */
export async function foalCoat(
  client,
  { sireId, damId, breedId, breedName, breedGeneticProfile, sex, rng, hiddenRng },
) {
  const parents = await client.horse.findMany({
    where: { id: { in: [sireId, damId] } },
    select: parentFields,
  });
  // By id: the database returns the two rows in any order.
  const parentOf = id => parents.find(parent => parent.id === id) ?? null;
  return foalBirthAppearance({
    sire: parentOf(sireId),
    dam: parentOf(damId),
    breedId,
    breedName,
    breedGeneticProfile,
    sex,
    relatedness: await parentInbreeding(client, sireId, damId),
    rng,
    hiddenRng,
  });
}
