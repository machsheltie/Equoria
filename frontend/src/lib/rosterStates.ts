/**
 * The words the Horse Roster writes under a horse: Care, Training and Breeding
 * (Equoria-1sx3d.3; rebuild plan section 4). Nothing in the game is decided here.
 * Care is the shared rule behind Requires Care, and a horse in Bad health is
 * never called Well; Training is the server's answer
 * from GET /training/trainable; Breeding is the one state GET /horses sends.
 *
 * Null means not known: still loading, failed, or an answer there is no word
 * for. The caller draws the dash; a server code is never shown.
 */
import { horseNeedsCare, type CareStatusFields } from './utils/care-status-utils';
import { isBadHealth } from './healthWords';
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

type RosterCareHorse = CareStatusFields & Pick<HorseListItemDto, 'displayedHealth'>;

/** The fields of a `GET /horses` row the words read. */
export type RosterStatesHorse = RosterCareHorse &
  Pick<HorseListItemDto, 'breedingState' | 'breedingCooldownEndsAt'>;

/** The fields of a `GET /training/trainable` row the words read. */
export type RosterTrainableHorse = Pick<
  TrainableHorse,
  'age' | 'canTrain' | 'nextEligibleAt' | 'ineligibleReason' | 'ineligibleCode'
>;

const msPerMinute = 60_000;
const minutesPerDay = 24 * 60;

const dayCount = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`;

/**
 * The care dates, or Bad health: a horse in Bad health needs care whatever its
 * dates say, so the word cannot be Well then. Only the Roster's list view also
 * spells that out, in a line beside the word.
 */
function showsNeedsCare(horse: RosterCareHorse): boolean {
  return horseNeedsCare(horse) || isBadHealth(horse.displayedHealth);
}

export function rosterCareWord(horse: RosterCareHorse): string {
  return showsNeedsCare(horse) ? 'Needs Care' : 'Well';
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

/* ─── The Ledger's order ─────────────────────────────────────────────── */

/**
 * Where each answer comes when the Ledger is sorted by it, lowest first: the
 * answer decides, not its word. Null exactly when the word is.
 */
export interface RosterStateRanks {
  care: number | null;
  training: number | null;
  breeding: number | null;
}

/** After Ready and every wait. */
const trainingRefusals = ['No trainer', 'Bad health', 'Too young', 'Retired'];
const afterEveryWait = Number.MAX_SAFE_INTEGER - trainingRefusals.length;

function trainingRank(trainable: RosterTrainableHorse | undefined, now: number): number | null {
  const words = rosterTrainingWords(trainable, now);
  if (words === null) return null;
  if (words === 'Ready') return 0;
  const refusal = trainingRefusals.indexOf(words);
  if (refusal >= 0) return afterEveryWait + refusal;
  return new Date(trainable?.nextEligibleAt ?? now).getTime() - now;
}

const breedingOrder: RosterBreedingState[] = [
  'breedable',
  'atStud',
  'requestWaiting',
  'resting',
  'inFoal',
  'badHealth',
  'tooYoung',
  'retired',
];
/** More days than any wait, so the state decides before its days do. */
const daysPerBreedingState = 10_000;

function breedingRank(
  horse: RosterStatesHorse & { inFoalSinceDate?: string | null },
  now: number
): number | null {
  const state = horse.breedingState;
  if (!state || rosterBreedingWords(horse, now) === null) return null;
  let days = 0;
  if (state === 'inFoal') {
    days = getPregnancyProgress(horse.inFoalSinceDate, now)?.daysRemaining ?? 0;
  } else if (state === 'resting' && horse.breedingCooldownEndsAt) {
    days = gameDayIndex(horse.breedingCooldownEndsAt) - gameDayIndex(now);
  }
  return breedingOrder.indexOf(state) * daysPerBreedingState + days;
}

export function rosterStateRanks(
  horse: RosterStatesHorse & { inFoalSinceDate?: string | null },
  trainable: RosterTrainableHorse | undefined,
  now: number = Date.now()
): RosterStateRanks {
  return {
    care: showsNeedsCare(horse) ? 0 : 1,
    training: trainingRank(trainable, now),
    breeding: breedingRank(horse, now),
  };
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
