/**
 * What a card says about training one horse: its mark and its countdown.
 *
 * What the server refuses is read from the horse's own row of GET
 * /training/trainable (Equoria-k219j), through the same words the Roster writes
 * (rosterTrainingWords). Age, Bad health and a running cooldown are also on the
 * horse list's own row, so they count even before that answer or without it: a
 * foal or a retired horse never has a mark or a timer (Q-DESK-1112 A).
 *
 * Kept apart from care-status-utils, which rosterStates imports.
 */

import { isBadHealth } from '../healthWords';
import { minActiveAgeYears, retirementAgeYears } from '../horseAgePolicy';
import { rosterTrainingWords, type RosterTrainableHorse } from '../rosterStates';

/** What a card says in place of Can Train or Ready when the horse is refused. */
export const cannotTrainLabel = "Can't Train";

export interface TrainingMarks {
  /** The card's mark; a status of 'none' draws nothing. */
  chip: { label: string; status: 'good' | 'warn' | 'bad' | 'none' };
  /**
   * The countdown; null for a horse that does not train (too young or retired).
   * `notReadyLabel` is said in place of "Ready!" once the wait is over.
   */
  timer: { endsAt: string | null; notReadyLabel?: string } | null;
}

/** When the rest still running ends, from the horse or the server's answer. */
function restingUntil(times: unknown[], now: number): string | null {
  const ends = times
    .map((time) => (time ? new Date(time as string | number | Date).getTime() : NaN))
    .filter((end) => end > now);
  return ends.length > 0 ? new Date(Math.max(...ends)).toISOString() : null;
}

export function trainingMarks(
  horse: {
    ageYears?: number | null;
    trainingCooldown?: unknown;
    displayedHealth?: string | null;
  },
  trainable: RosterTrainableHorse | undefined,
  now: number = Date.now()
): TrainingMarks {
  // The answer's age is the live one the refusal was decided on.
  const age = trainable?.age ?? horse.ageYears;
  if (age != null && (age < minActiveAgeYears || age >= retirementAgeYears)) {
    return { chip: { label: '', status: 'none' }, timer: null };
  }

  const words = rosterTrainingWords(trainable, now);
  const endsAt = restingUntil([horse.trainingCooldown, trainable?.nextEligibleAt], now);
  // What stands in the way apart from the wait; undefined when nothing does.
  let refusal: string | undefined;
  if (isBadHealth(horse.displayedHealth)) refusal = cannotTrainLabel;
  else if (!trainable) refusal = '—';
  else if (words === 'No trainer') refusal = words;
  // The server sends a wait only when nothing else stands in the way.
  else if (words !== 'Ready' && !(words && trainable.nextEligibleAt)) refusal = cannotTrainLabel;

  let chip: TrainingMarks['chip'];
  if (endsAt) chip = { label: 'Cooldown', status: 'warn' };
  else if (refusal === '—') chip = { label: '', status: 'none' };
  else if (refusal) chip = { label: refusal, status: 'bad' };
  else chip = { label: 'Can Train', status: 'good' };

  return { chip, timer: { endsAt, notReadyLabel: refusal } };
}
