/**
 * The Bad health line (owner ruling q28) of the Roster's list rows. The horse
 * cards do not say it: Stacey, 2026-12-23, their care marks already show it.
 */

import { AlertTriangle } from 'lucide-react';
import { deriveHorseChip } from '@/components/hub/NarrativeChip';
import type { HorseCardData } from '@/lib/api-client';
import { isUnnamed } from '@/lib/horseNamePolicy';
import './badHealthLine.css';

/** Her sentence, or null when the horse is not in Bad health. */
export function badHealthSentence(
  horse: Pick<HorseCardData, 'name' | 'displayedHealth' | 'feedHealth'>
): string | null {
  // Only that line is asked for; every other chip needs a field not passed here.
  const chip = deriveHorseChip({
    name: isUnnamed(horse.name) ? null : horse.name,
    health: horse.displayedHealth,
    feedHealth: horse.feedHealth,
  });
  return chip?.text ?? null;
}

/** `id` lets the card or row that holds the line be described by it. */
export function BadHealthLine({ id, sentence }: { id: string; sentence: string }) {
  return (
    <span className="bad-health-line">
      <AlertTriangle className="bad-health-line__mark" aria-hidden="true" />
      <span id={id}>{sentence}</span>
    </span>
  );
}
