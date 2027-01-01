/**
 * Who trains a horse now, said beside it wherever a trainer is given a horse
 * (Equoria-sriba). A horse has one trainer: one already with this trainer cannot be
 * picked again, and one with another trainer loses them.
 */

import type { TrainerAssignmentEntry } from '@/hooks/api/useTrainers';

export function trainerHorseNote(
  assignments: TrainerAssignmentEntry[],
  horseId: number,
  /** Undefined for a trainer not yet hired. */
  trainerId?: number
): { isTheirs: boolean; words: string } | null {
  const current = assignments.find((a) => a.isActive && a.horseId === horseId);
  if (!current) return null;
  return current.trainerId === trainerId
    ? { isTheirs: true, words: 'Already with this trainer' }
    : { isTheirs: false, words: replacedWords(current.trainerName) };
}

/** Said of a horse that another hire or assignment would take from this trainer. */
export const replacedWords = (trainerName: string) =>
  `Now with ${trainerName}, who will be replaced`;

/** A trainer needs a horse, and the one in the address is not hers (Equoria-hxt2t). */
export const horseNotYoursWords = 'The horse you came from is not in your stable. Choose another.';
