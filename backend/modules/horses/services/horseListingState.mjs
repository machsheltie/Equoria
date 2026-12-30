/**
 * What a horse is offered for right now: the one rule for "for sale" and "at stud"
 * (Equoria-m2jpv.1), read by the Marketplace search and by a Horse Sales thread's card.
 */

import { studStatuses } from '../../../constants/schema.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { isMaleHorse, maxBreedingAgeYears, minBreedingAgeYears } from './breedingPairRules.mjs';

const modeByStatus = Object.freeze({
  [studStatuses.public]: 'public',
  [studStatuses.private]: 'private',
});

/** A stallion stands at stud only from 3 to 20, whatever his stored status says. */
function standsAtStud(horse, now) {
  const born = new Date(horse.dateOfBirth);
  return (
    isMaleHorse(horse) &&
    modeByStatus[horse.studStatus] !== undefined &&
    born <= birthDateForAge(minBreedingAgeYears, now) &&
    born > birthDateForAge(maxBreedingAgeYears + 1, now)
  );
}

/**
 * The horse's sale and stud terms, each null when it is not offered that way. Needs `forSale`,
 * `salePrice`, `sex`, `dateOfBirth`, `studStatus` and `studFee`. A caller that chose the horse by
 * its age hands in the `now` it chose with.
 */
export function marketTermsOf(horse, now = new Date()) {
  return {
    sale: horse.forSale === true ? { price: horse.salePrice ?? 0 } : null,
    stud: standsAtStud(horse, now)
      ? { mode: modeByStatus[horse.studStatus], fee: horse.studFee ?? 0 }
      : null,
  };
}
