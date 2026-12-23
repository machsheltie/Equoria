/**
 * Groom Personality Type System
 *
 * The name and one-line description of each groom personality. Owner ruling
 * Q-DESK-1101 A (2026-12-23, Equoria-rffq9): the panel shows only those; the trait
 * influences, effectiveness rating and career note applied nothing in the game.
 *
 * Owner rulings Q-DESK-546 A and Q-DESK-559 A (2026-12-09, Equoria-ppll8): a groom's
 * fit with a horse shows only once the groom's stars reveal it, so nothing here says
 * which horses or temperaments a personality suits. Old contract: descriptions with
 * 'Excels with sensitive or nervous horses', 'Works well with any horse temperament'
 * and similar, and a compatibilityRatings list of horse types per personality.
 */

export type GroomPersonality = 'gentle' | 'energetic' | 'patient' | 'strict';

export interface PersonalityInfo {
  label: string;
  icon: string;
  description: string;
  colorClass: string;
  badgeClass: string;
}

export const personalityData: Record<GroomPersonality, PersonalityInfo> = {
  gentle: {
    label: 'Gentle',
    icon: '🌿',
    description: 'Creates a calm, trusting environment for horses.',
    colorClass: 'bg-green-50 text-green-700',
    badgeClass: 'bg-green-50 text-green-700 border border-green-200',
  },
  energetic: {
    label: 'Energetic',
    icon: '⚡',
    description: 'Keeps horses active and engaged.',
    colorClass: 'bg-amber-50 text-amber-700',
    badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200',
  },
  patient: {
    label: 'Patient',
    icon: '⏳',
    description: 'Methodical and consistent approach.',
    colorClass: 'bg-[rgba(37,99,235,0.15)] text-[var(--gold-primary)]',
    badgeClass:
      'bg-[rgba(37,99,235,0.15)] text-[var(--gold-primary)] border border-[rgba(37,99,235,0.3)]',
  },
  strict: {
    label: 'Strict',
    icon: '📋',
    description: 'Disciplined, high-standard care.',
    colorClass: 'bg-purple-50 text-purple-700',
    badgeClass: 'bg-purple-50 text-purple-700 border border-purple-200',
  },
};

/** Return personality info for a given personality string; falls back to patient. */
export function getPersonalityInfo(personality: string): PersonalityInfo {
  const key = personality.toLowerCase() as GroomPersonality;
  return personalityData[key] ?? personalityData.patient;
}
