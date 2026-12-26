/**
 * The Bad health line (owner ruling q28) of the stable page's list rows. The horse
 * cards do not say it: Stacey, 2026-12-23, their care marks already show it.
 */

import { deriveHorseChip } from '@/components/hub/NarrativeChip';
import type { HorseCardData } from '@/lib/api-client';
import { isUnnamed } from '@/lib/horseNamePolicy';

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
