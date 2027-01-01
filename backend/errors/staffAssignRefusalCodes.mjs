/**
 * Machine-readable codes for a refused groom, rider or trainer assignment (Equoria-sriba).
 *
 * These refusals share a 400, so the page needs the code to say which one it was. The
 * code is for branching, never shown; the player's words are the frontend's
 * (lib/http/actionMessage.ts, assignStaffRefusalCodes). 'horseRetired' comes with
 * HorseRetiredError.
 */
export const staffAssignRefusal = Object.freeze({
  /** This staff member is already assigned to this horse. */
  alreadyOnHorse: 'alreadyOnHorse',
  /** They retired or were let go. */
  staffRetired: 'staffRetired',
  groomAtCapacity: 'groomAtCapacity',
  /** A horse under 3 is given no trainer. */
  horseTooYoungForTrainer: 'horseTooYoungForTrainer',
});
