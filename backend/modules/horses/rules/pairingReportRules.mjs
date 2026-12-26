/**
 * Which two horses a Breeding Specialist may compare (Equoria-omqzc.9; Q-DESK-634): only a pair
 * that could breed, so a mare and a stallion, both 3 to 20, of one recorded breed. A report breeds
 * nothing, so health, a foal on the way, rest and a waiting stud request do not refuse, as they do
 * in validateBreedingPair. Whose horses they are, and whether he stands at stud, is for the order.
 */

import {
  mareAgeRefusal,
  mareSexRefusal,
  sireAgeRefusal,
  sireSexRefusal,
} from '../services/breedingPairRules.mjs';

const refuse = (kind, message) => ({ ok: false, status: 400, message, kind });

function breedRefusal(mare, stallion) {
  for (const [horse, kind] of [
    [mare, 'mare'],
    [stallion, 'sire'],
  ]) {
    if (!Number.isInteger(horse.breedId)) {
      return refuse(kind, `${horse.name} has no breed on record, so there is nothing to compare.`);
    }
  }
  return mare.breedId === stallion.breedId
    ? null
    : refuse(
        'pair',
        `${mare.name} and ${stallion.name} are not the same breed. Only a mare and a stallion of the same breed can be compared.`,
      );
}

/**
 * Why this pair may not be compared, or null. Reads nothing.
 *
 * @param {object} mare - `id`, `name`, `sex`, `age`, `dateOfBirth`, `breedId`
 * @param {object} stallion - the same
 * @param {Date} now - inside an order, the time holdBreedingPairTx gave
 * @returns {null | { ok: false, status: 400, message: string, kind: 'sire' | 'mare' | 'pair' }}
 */
export function pairingReportRefusal(mare, stallion, now) {
  if (mare.id === stallion.id) {
    return refuse('pair', 'Choose two different horses to compare.');
  }
  return (
    sireSexRefusal(stallion, now) ??
    mareSexRefusal(mare, now) ??
    sireAgeRefusal(stallion, now) ??
    mareAgeRefusal(mare, now) ??
    breedRefusal(mare, stallion)
  );
}
