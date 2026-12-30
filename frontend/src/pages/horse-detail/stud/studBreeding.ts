/**
 * The words and the mare-picker rules for breeding from a stallion's page
 * (Equoria-q4uem.9; owner rulings q89-q95, q104-q110).
 *
 * The picker greys out a mare the server would refuse and says why in plain
 * words; the server stays the authority (validateBreedingPair). Refusals reach
 * the screen as authored copy keyed by status or refusal code, never as the
 * server's message or a code name (FRONTEND_ASYNC_STATE_DOCTRINE §4; owner
 * ruling 2026-10-23).
 */

import type { BreedingHorse } from '@/lib/api/breedingHorse';
import { actionMessageFor } from '@/lib/http/actionMessage';
import type { BreedingKind } from '@/hooks/api/useStuds';
import { maxBreedingAge, minBreedingAge } from '@/lib/horseAgePolicy';

export interface MareChoice {
  mare: BreedingHorse;
  /** Why she cannot go to this stallion now; null when she can. */
  unavailable: string | null;
}

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'America/New_York' });

function whyNot(mare: BreedingHorse, stallionBreed: string | null, now: Date): string | null {
  if (mare.inFoal) return 'already in foal';
  if (mare.pendingStudRequest) return 'a request is already waiting';
  if (mare.age < minBreedingAge) return 'under 3';
  if (mare.age > maxBreedingAge) return 'retired from breeding';
  if (mare.breedingCooldownEndsAt) {
    const ends = new Date(mare.breedingCooldownEndsAt);
    if (ends.getTime() > now.getTime()) return `resting until ${weekday.format(ends)}`;
  }
  if (mare.displayedHealth === 'Bad') return 'in bad health';
  if (stallionBreed && mare.breedName !== stallionBreed) return 'a different breed';
  return null;
}

/** Her mares for this stallion, the ones who can go first, each with any reason she cannot. */
export function mareChoices(
  horses: readonly BreedingHorse[],
  stallionBreed: string | null,
  now: Date = new Date()
): MareChoice[] {
  return horses
    .filter((horse) => horse.sex === 'Mare')
    .map((mare) => ({ mare, unavailable: whyNot(mare, stallionBreed, now) }))
    .sort((a, b) => Number(a.unavailable !== null) - Number(b.unavailable !== null));
}

/** The button: "Breed to Moonrise Sonata (500 EQ)", or no fee for her own stallion. */
export function breedButtonLabel(stallionName: string, kind: BreedingKind, fee: number): string {
  if (kind === 'own') return `Breed to ${stallionName}`;
  return `Breed to ${stallionName} (${fee.toLocaleString()} EQ)`;
}

/** What happened, said in place of the picker. */
export function breedingDoneLine(
  kind: BreedingKind,
  mareName: string,
  stallionName: string,
  ownerName: string | null
): string {
  if (kind === 'private') {
    return ownerName
      ? `Your request for ${mareName} is with ${ownerName}.`
      : `Your request for ${mareName} has been sent.`;
  }
  return `${mareName} is in foal to ${stallionName}. The foal is due in 7 days.`;
}

/** A mare was chosen while the terms changed: nothing went out, and these are the terms now. */
export function termsChangedLine(kind: BreedingKind, stallionName: string, fee: number): string {
  const cost = `${fee.toLocaleString()} EQ`;
  const now = {
    own: 'He is yours now, and breeding to him is free.',
    public: `He is now a Public Stud at ${cost}, and the breeding happens at once.`,
    private: `He is now a Private Stud at ${cost}, and his owner answers your request.`,
  }[kind];
  return `${stallionName}'s stud terms changed while you were choosing. Nothing was sent. ${now} Choose your mare again to go ahead.`;
}

/** A refused breeding, as the player reads it. `isNewFeeShown`: the changed fee was read since. */
export function breedingRefusal(
  error: unknown,
  stallionName: string,
  kind?: BreedingKind,
  isNewFeeShown = false
): string {
  return actionMessageFor(
    error,
    {
      400: `That breeding couldn't go ahead. Check that the mare can go to ${stallionName} and that you have the stud fee.`,
      // The server gives one answer for both, on purpose (CWE-639).
      404:
        kind === 'own'
          ? `${stallionName} or that mare is no longer yours.`
          : `${stallionName} is no longer standing at stud, or that mare is no longer yours.`,
      409: `${stallionName}'s stud terms or your mare changed. Please look again.`,
    },
    {
      // A Public booking or a Private request she cannot pay for (owner
      // ruling q106; Equoria-e7tgc.9).
      insufficientFunds: "You don't have enough EQ for this stud fee.",
      studFeeChanged: isNewFeeShown
        ? 'The stud fee changed. The button shows the new fee.'
        : 'The stud fee changed. Nothing was charged.',
      mareHasPendingRequest: 'That mare already has a request waiting for an answer.',
      studOwnerUnavailable: `${stallionName} cannot take a mare right now. Nothing was charged.`,
      ownStallion: `${stallionName} is your own stallion. Reload the page to breed to him free.`,
    }
  );
}

/** A refused stud standing change. `isModeChange`: more than his fee was to be saved. */
export function standingRefusal(error: unknown, horseName: string, isModeChange = false): string {
  return actionMessageFor(
    error,
    {
      400: `${horseName} can't stand at stud with that fee.`,
      404: `${horseName} is no longer yours.`,
    },
    {
      stallionTooYoungForStud: `${horseName} can stand at stud from age 3.`,
      stallionRetiredFromStud: `${horseName} is retired and cannot stand at stud.`,
      // His standing had changed since the page was read, so nothing was written.
      notAtStud: `The stud ${isModeChange ? 'listing' : 'fee'} was not saved. ${horseName} is no longer at stud.`,
      alreadyAtStud: `The stud listing was not saved. ${horseName} is already at stud.`,
    }
  );
}

/** A refused answer to a breeding request. */
export function requestAnswerRefusal(error: unknown): string {
  return actionMessageFor(error, {
    404: 'That request is no longer here.',
    409: "This request was already answered, withdrawn, or couldn't go ahead and was declined.",
  });
}
