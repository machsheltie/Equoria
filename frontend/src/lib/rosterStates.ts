/**
 * The words the Horse Roster writes under a horse: Care, Training and Breeding
 * (Equoria-1sx3d.3; rebuild plan section 4). Nothing in the game is decided here.
 * Care is the shared rule behind Requires Care; Training is the server's answer
 * from GET /training/trainable; Breeding is the one state GET /horses sends.
 *
 * Null means not known: still loading, failed, or an answer there is no word
 * for. The caller draws the dash; a server code is never shown.
 */
import { horseNeedsCare, type CareStatusFields } from './utils/care-status-utils';
import { getPregnancyProgress } from './utils/pregnancyChances';
import { gameDayIndex } from './gameTime';
import { minActiveAgeYears, retirementAgeYears } from './horseAgePolicy';
import type { HorseListItemDto, RosterBreedingState } from './api/horseList.js';
import type { TrainableHorse } from './api/types.js';

export interface RosterStates {
  care: string | null;
  training: string | null;
  breeding: string | null;
}

/** The fields of a `GET /horses` row the words read. */
export type RosterStatesHorse = CareStatusFields &
  Pick<HorseListItemDto, 'breedingState' | 'breedingCooldownEndsAt'>;

/** The fields of a `GET /training/trainable` row the words read. */
export type RosterTrainableHorse = Pick<
  TrainableHorse,
  'age' | 'canTrain' | 'nextEligibleAt' | 'ineligibleReason' | 'ineligibleCode'
>;

const msPerMinute = 60_000;
const minutesPerDay = 24 * 60;

const dayCount = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`;

export function rosterCareWord(horse: CareStatusFields): string {
  return horseNeedsCare(horse) ? 'Needs Care' : 'Well';
}

/** "3 days" when over a day is left, else "18h 40m"; rounded up, never early. */
function waitWords(ms: number): string {
  const minutes = Math.ceil(ms / msPerMinute);
  if (ms > minutesPerDay * msPerMinute) return dayCount(Math.ceil(minutes / minutesPerDay));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function rosterTrainingWords(
  trainable: RosterTrainableHorse | undefined,
  now: number = Date.now()
): string | null {
  if (!trainable) return null;
  if (trainable.canTrain) return 'Ready';
  // The server sends a wait only when nothing else stands in the way.
  if (trainable.nextEligibleAt) {
    const left = new Date(trainable.nextEligibleAt).getTime() - now;
    if (Number.isNaN(left)) return null;
    return left > 0 ? waitWords(left) : 'Ready';
  }
  if (trainable.ineligibleCode === 'trainerRequired') return 'No trainer';
  // `age` is the live age the server's refusal was decided on.
  if (typeof trainable.age === 'number') {
    if (trainable.age < minActiveAgeYears) return 'Too young';
    if (trainable.age >= retirementAgeYears) return 'Retired';
  }
  return trainable.ineligibleReason?.includes('Bad health') ? 'Bad health' : null;
}

/** The states whose word needs nothing but the state itself. */
const fixedBreedingWords: Partial<Record<RosterBreedingState, string>> = {
  tooYoung: 'Too young',
  retired: 'Retired',
  badHealth: 'Bad health',
  requestWaiting: 'Request waiting',
  atStud: 'At Stud',
  breedable: 'Breedable',
};

export function rosterBreedingWords(
  horse: RosterStatesHorse & { inFoalSinceDate?: string | null },
  now: number = Date.now()
): string | null {
  const state = horse.breedingState;
  if (!state) return null;
  if (state === 'inFoal') {
    // The same countdown as the horse's page.
    const pregnancy = getPregnancyProgress(horse.inFoalSinceDate, now);
    if (!pregnancy) return 'In Foal';
    return pregnancy.isOverdue
      ? 'In Foal, foaling imminent'
      : `In Foal, ${dayCount(pregnancy.daysRemaining)}`;
  }
  if (state === 'resting') {
    if (!horse.breedingCooldownEndsAt) return null;
    const days = gameDayIndex(horse.breedingCooldownEndsAt) - gameDayIndex(now);
    return days > 0 ? `Resting, ${dayCount(days)}` : null;
  }
  return Object.prototype.hasOwnProperty.call(fixedBreedingWords, state)
    ? (fixedBreedingWords[state] ?? null)
    : null;
}

export function rosterStates(
  horse: RosterStatesHorse & { inFoalSinceDate?: string | null },
  trainable: RosterTrainableHorse | undefined,
  now: number = Date.now()
): RosterStates {
  return {
    care: rosterCareWord(horse),
    training: rosterTrainingWords(trainable, now),
    breeding: rosterBreedingWords(horse, now),
  };
}
