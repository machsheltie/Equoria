/**
 * The Roster's Bad health line (owner ruling q28), the same on a horse's card
 * and in its list row (Equoria-7ho8q.4, Equoria-f1gh2).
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
