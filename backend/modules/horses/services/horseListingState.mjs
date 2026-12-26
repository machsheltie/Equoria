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
function standsAtStud(horse) {
  const born = new Date(horse.dateOfBirth);
  return (
    isMaleHorse(horse) &&
    modeByStatus[horse.studStatus] !== undefined &&
    born <= birthDateForAge(minBreedingAgeYears) &&
    born > birthDateForAge(maxBreedingAgeYears + 1)
  );
}

/**
 * The horse's sale and stud terms, each null when it is not offered that way. Needs `forSale`,
 * `salePrice`, `sex`, `dateOfBirth`, `studStatus` and `studFee`.
 */
export function marketTermsOf(horse) {
  return {
    sale: horse.forSale === true ? { price: horse.salePrice ?? 0 } : null,
    stud: standsAtStud(horse)
      ? { mode: modeByStatus[horse.studStatus], fee: horse.studFee ?? 0 }
      : null,
  };
}
