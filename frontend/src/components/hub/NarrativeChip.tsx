/**
 * deriveHorseChip (Task 23-2): one line on a horse's state, such as
 * "Training: 3d 4h", and how urgent it is.
 */

import { isBadHealth } from '@/lib/healthWords';

type ChipVariant = 'ready' | 'active' | 'cooldown' | 'neutral' | 'warning';

/** The horse's raw state; the line and its variant are made from it. */
interface HorseChipData {
  trainingCooldownEndsAt?: string | null;
  breedingCooldownEndsAt?: string | null;
  isEligibleForCompetition?: boolean;
  hasFoalsInDevelopment?: number;
  /** Any health value: the displayedHealth band or a stored healthStatus (healthWords.ts). */
  health?: string | null;
  /** The horse's name, which the Bad health line speaks of. */
  name?: string | null;
  /** The horse's hunger band (feedHealth from the backend serializer). */
  feedHealth?: string | null;
}

/**
 * The line for a horse in Bad health, in the owner's words (ruling 2026-10-23,
 * decisions q28): "<name> is in bad health and needs to be vetted.", with
 * "and fed" added when its hunger is Fair or Bad (Equoria-2uqdg).
 */
function badHealthChapter(name?: string | null, feedHealth?: string | null): string {
  const hungry = feedHealth === 'Fair' || feedHealth === 'Bad';
  return `${name || 'This horse'} is in bad health and needs to be vetted${hungry ? ' and fed' : ''}.`;
}

export function deriveHorseChip(
  data: HorseChipData
): { text: string; variant: ChipVariant } | null {
  const now = Date.now();

  if (isBadHealth(data.health)) {
    return { text: badHealthChapter(data.name, data.feedHealth), variant: 'warning' };
  }

  if (data.trainingCooldownEndsAt) {
    const cooldownMs = new Date(data.trainingCooldownEndsAt).getTime() - now;
    if (cooldownMs > 0) {
      const days = Math.floor(cooldownMs / (1000 * 60 * 60 * 24));
      const hours = Math.floor((cooldownMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const label = days > 0 ? `${days}d ${hours}h` : `${hours}h`;
      return { text: `Training: ${label}`, variant: 'cooldown' };
    }
  }

  if (data.isEligibleForCompetition) {
    return { text: 'Ready to compete!', variant: 'ready' };
  }

  if (data.hasFoalsInDevelopment) {
    return {
      text: `${data.hasFoalsInDevelopment} foal${data.hasFoalsInDevelopment > 1 ? 's' : ''} developing`,
      variant: 'active',
    };
  }

  return null;
}
