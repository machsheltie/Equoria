/**
 * A horse's rest between trainings, for the Training tab and the Quick Actions
 * Train button (Equoria-wco76, Equoria-iuh05): one rule for when it can train
 * next, how that day and time are written, and what the Train button offers.
 */

import { useEffect, useState } from 'react';
import { formatDateTime } from '@/lib/formatDate';
import { isTooOldToTrain, isTooYoungToTrain } from '@/lib/horseAgePolicy';

/** "Wednesday, December 30 at 3:05 PM EST": a horse trains again a full week to the minute. */
const nextTrainingOptions: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
};

export const nextTrainingTime = (cooldown: string): string =>
  formatDateTime(cooldown, nextTrainingOptions);

/** The earliest cooldown still running across the disciplines, or null. */
function getGlobalCooldown(
  overview: Array<{ nextEligibleDate?: string | null }> | undefined
): string | null {
  if (!overview || overview.length === 0) return null;

  const cooldowns = overview
    .filter((d) => d.nextEligibleDate)
    .map((d) => new Date(d.nextEligibleDate!))
    .filter((d) => d > new Date());

  if (cooldowns.length === 0) return null;

  const earliest = cooldowns.sort((a, b) => a.getTime() - b.getTime())[0];
  return earliest.toISOString();
}

/**
 * The running cooldown from a training overview read, or null. Renders again
 * the moment it ends, so the page opens without a reload.
 */
export function useTrainingCooldown(
  overview: Array<{ nextEligibleDate?: string | null }> | undefined
): string | null {
  const cooldown = getGlobalCooldown(overview);
  const [, setCooldownEndedAt] = useState(0);
  useEffect(() => {
    if (!cooldown) return undefined;
    const timer = setTimeout(
      () => setCooldownEndedAt(Date.now()),
      new Date(cooldown).getTime() - Date.now() + 1000
    );
    return () => clearTimeout(timer);
  }, [cooldown]);
  return cooldown;
}

export type TrainOffer = 'none' | 'tooYoung' | 'assignTrainer' | 'wait' | 'train';

/**
 * What a Train button offers. A horse too old to train is offered nothing, with
 * a trainer or without (Equoria-tvpa2); a foal under 3 gets no trainer or
 * training offer (Q-DESK-864 A, Equoria-bopjj); otherwise a horse without a
 * trainer is offered one (q81), and a resting horse is told when it can train.
 */
export function trainOffer({
  age,
  needsTrainer,
  cooldown,
}: {
  age: number | null | undefined;
  needsTrainer: boolean;
  cooldown: string | null;
}): TrainOffer {
  if (isTooOldToTrain(age)) return 'none';
  if (isTooYoungToTrain(age)) return 'tooYoung';
  if (needsTrainer) return 'assignTrainer';
  return cooldown ? 'wait' : 'train';
}
