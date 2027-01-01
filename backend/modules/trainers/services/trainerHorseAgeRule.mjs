/**
 * A horse trains from age 3, so a younger one is given no trainer (Equoria-ole5g; owner
 * ruling Q-DESK-864 A). Read on the locked horse row, at its live age, as the rider
 * rule is. Removing a trainer a foal already has is not affected.
 */
import { minActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { staffAssignRefusal } from '../../../errors/staffAssignRefusalCodes.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';

/** @param {{ age?: number|null, dateOfBirth?: Date|string|null }} horse the locked row */
export function assertHorseOldEnoughForTrainer(horse) {
  if (liveHorseAgeYears(horse) < minActiveAgeYears) {
    const error = new Error(
      `This horse is too young for a trainer. Horses train from age ${minActiveAgeYears}.`,
    );
    error.status = 400;
    error.code = staffAssignRefusal.horseTooYoungForTrainer;
    throw error;
  }
}
