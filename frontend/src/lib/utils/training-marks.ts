/**
 * What a card says about training one horse: its mark.
 *
 * What the server refuses is read from the horse's own row of GET
 * /training/trainable (Equoria-k219j), through the same words the Roster writes
 * (rosterTrainingWords). Age, Bad health and a running cooldown are also on the
 * horse list's own row, so they count even before that answer or without it: a
 * foal or a retired horse never has a mark (Q-DESK-1112 A).
 *
 * Kept apart from care-status-utils, which rosterStates imports.
 */

import { isBadHealth } from '../healthWords';
import { minActiveAgeYears, retirementAgeYears } from '../horseAgePolicy';
import { rosterTrainingWords, type RosterTrainableHorse } from '../rosterStates';

interface TrainingMarks {
  /** Only 'good' draws the card's Ready to Train. */
  chip: { status: 'good' | 'warn' | 'bad' | 'none' };
}

/** Whether a rest is still running, by the horse or the server's answer. */
function isResting(times: unknown[], now: number): boolean {
  return times.some((time) => !!time && new Date(time as string | number | Date).getTime() > now);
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
  const mark = (status: TrainingMarks['chip']['status']): TrainingMarks => ({ chip: { status } });
  // The answer's age is the live one the refusal was decided on.
  const age = trainable?.age ?? horse.ageYears;
  if (age != null && (age < minActiveAgeYears || age >= retirementAgeYears)) return mark('none');

  if (isResting([horse.trainingCooldown, trainable?.nextEligibleAt], now)) return mark('warn');
  if (isBadHealth(horse.displayedHealth)) return mark('bad');
  if (!trainable) return mark('none');
  const words = rosterTrainingWords(trainable, now);
  if (words === 'No trainer') return mark('bad');
  // The server sends a wait only when nothing else stands in the way.
  if (words !== 'Ready' && !(words && trainable.nextEligibleAt)) return mark('bad');
  return mark('good');
}
