/**
 * Groom Personality Type System
 *
 * Defines personality types for grooms and their effects on horse care.
 * Each personality influences different horse traits.
 *
 * Owner rulings Q-DESK-546 A and Q-DESK-559 A (2026-12-09, Equoria-ppll8): a groom's
 * fit with a horse shows only once the groom's stars reveal it, so nothing here says
 * which horses or temperaments a personality suits. Old contract: descriptions with
 * 'Excels with sensitive or nervous horses', 'Works well with any horse temperament'
 * and similar, and a compatibilityRatings list of horse types per personality.
 */

export type GroomPersonality = 'gentle' | 'energetic' | 'patient' | 'strict';

export interface TraitInfluence {
  trait: string;
  magnitude: 'high' | 'medium' | 'low';
}

export interface PersonalityInfo {
  label: string;
  icon: string;
  description: string;
  traitInfluences: TraitInfluence[];
  effectivenessRating: 'high' | 'medium' | 'low';
  developmentNote: string;
  colorClass: string;
  badgeClass: string;
}

export const personalityData: Record<GroomPersonality, PersonalityInfo> = {
  gentle: {
    label: 'Gentle',
    icon: '🌿',
    description: 'Creates a calm, trusting environment for horses.',
    traitInfluences: [
      { trait: 'Bonding', magnitude: 'high' },
      { trait: 'Obedience', magnitude: 'medium' },
    ],
    effectivenessRating: 'high',
    developmentNote:
      'Gentle grooms grow in empathy over their career, increasing bond-building effectiveness.',
    colorClass: 'bg-green-50 text-green-700',
    badgeClass: 'bg-green-50 text-green-700 border border-green-200',
  },
  energetic: {
    label: 'Energetic',
    icon: '⚡',
    description: 'Keeps horses active and engaged.',
    traitInfluences: [
      { trait: 'Agility', magnitude: 'high' },
      { trait: 'Speed', magnitude: 'medium' },
      { trait: 'Training Focus', magnitude: 'medium' },
    ],
    effectivenessRating: 'high',
    developmentNote:
      'Energetic grooms channel enthusiasm into expertise, improving training routines over time.',
    colorClass: 'bg-amber-50 text-amber-700',
    badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200',
  },
  patient: {
    label: 'Patient',
    icon: '⏳',
    description: 'Methodical and consistent approach.',
    traitInfluences: [
      { trait: 'Intelligence', magnitude: 'high' },
      { trait: 'Precision', magnitude: 'high' },
      { trait: 'Calm Demeanor', magnitude: 'medium' },
    ],
    effectivenessRating: 'high',
    developmentNote:
      'Patient grooms develop refined techniques over years, making them universally effective.',
    colorClass: 'bg-[rgba(37,99,235,0.15)] text-[var(--gold-primary)]',
    badgeClass:
      'bg-[rgba(37,99,235,0.15)] text-[var(--gold-primary)] border border-[rgba(37,99,235,0.3)]',
  },
  strict: {
    label: 'Strict',
    icon: '📋',
    description: 'Disciplined, high-standard care.',
    traitInfluences: [
      { trait: 'Discipline', magnitude: 'high' },
      { trait: 'Performance', magnitude: 'high' },
      { trait: 'Obedience', magnitude: 'medium' },
    ],
    effectivenessRating: 'high',
    developmentNote:
      'Strict grooms refine their standards over their career, producing top competitive results.',
    colorClass: 'bg-purple-50 text-purple-700',
    badgeClass: 'bg-purple-50 text-purple-700 border border-purple-200',
  },
};

/** Return personality info for a given personality string; falls back to patient. */
export function getPersonalityInfo(personality: string): PersonalityInfo {
  const key = personality.toLowerCase() as GroomPersonality;
  return personalityData[key] ?? personalityData.patient;
}

/** Return a CSS color class for a trait influence magnitude. */
export function magnitudeColorClass(magnitude: 'high' | 'medium' | 'low'): string {
  const classes: Record<'high' | 'medium' | 'low', string> = {
    high: 'text-green-700 font-bold',
    medium: 'text-amber-700',
    low: 'text-slate-500',
  };
  return classes[magnitude];
}
