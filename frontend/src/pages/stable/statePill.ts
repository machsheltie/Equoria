/**
 * The one state a horse's card says on the foot of its arch (Equoria-7ho8q.6.5).
 * The first that is true, in this order: in foal, a stud request waiting, ready to
 * train, at stud, resting after a foal, retired; otherwise none.
 *
 * Nothing in the game is decided here: training is the server's own answer (GET
 * /training/trainable, through trainingMarks) and breeding is the state GET /horses
 * sends.
 */
import { gameDayIndex } from '@/lib/gameTime';
import type { HorseListItemDto } from '@/lib/api-client';
import type { RosterTrainableHorse } from '@/lib/rosterStates';
import { getPregnancyProgress } from '@/lib/utils/pregnancyChances';
import { trainingMarks } from '@/lib/utils/training-marks';

export type StatePillKind = 'foal' | 'request' | 'train' | 'stud' | 'rest' | 'retired';

export interface StatePill {
  kind: StatePillKind;
  /** As drawn: "In Foal · 3d". */
  words: string;
  /** As spoken: "In Foal, 3 days left". */
  spoken: string;
}

export type StatePillHorse = Pick<
  HorseListItemDto,
  | 'ageYears'
  | 'breedingCooldownEndsAt'
  | 'breedingState'
  | 'displayedHealth'
  | 'inFoalSinceDate'
  | 'trainingCooldown'
>;

const plain = (kind: StatePillKind, words: string): StatePill => ({ kind, words, spoken: words });

const counted = (kind: StatePillKind, state: string, days: number): StatePill => ({
  kind,
  words: `${state} · ${days}d`,
  spoken: `${state}, ${days} ${days === 1 ? 'day' : 'days'} left`,
});

function foalPill(inFoalSinceDate: string | null | undefined, now: number): StatePill {
  const pregnancy = getPregnancyProgress(inFoalSinceDate, now);
  if (!pregnancy) return plain('foal', 'In Foal');
  if (pregnancy.isOverdue) {
    return { kind: 'foal', words: 'Foaling Imminent', spoken: 'In Foal, foaling imminent' };
  }
  return counted('foal', 'In Foal', pregnancy.daysRemaining);
}

function restPill(endsAt: string | null | undefined, now: number): StatePill | null {
  if (!endsAt) return null;
  const days = gameDayIndex(endsAt) - gameDayIndex(now);
  return days > 0 ? counted('rest', 'Resting', days) : null;
}

export function statePill(
  horse: StatePillHorse,
  trainable: RosterTrainableHorse | undefined,
  now: number = Date.now()
): StatePill | null {
  const { breedingState } = horse;
  if (breedingState === 'inFoal') return foalPill(horse.inFoalSinceDate, now);
  if (breedingState === 'requestWaiting') return plain('request', 'Request Waiting');
  if (trainingMarks(horse, trainable, now).chip.status === 'good') {
    return plain('train', 'Ready to Train');
  }
  if (breedingState === 'atStud') return plain('stud', 'At Stud');
  if (breedingState === 'resting') return restPill(horse.breedingCooldownEndsAt, now);
  return breedingState === 'retired' ? plain('retired', 'Retired') : null;
}
