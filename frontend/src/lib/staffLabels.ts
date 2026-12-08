/**
 * Authored labels for the words a groom, rider or trainer carries (Equoria-bdpvw).
 *
 * Owner ruling 2026-10-23: players never see a stored code name. Every stored
 * word is shown through a label in the game's voice, title-cased, and a value
 * the map has not been taught reads as a generic authored phrase, never the
 * stored value.
 *
 * Personality labels are shared across staff. Riders, grooms and trainers display
 * their levels with StaffLevelStars: the star level is the only level each has (riders
 * q282, grooms G4, trainers owner ruling 2026-12-03 #1, Equoria-2yb2b.2), so no staff
 * skill word is left to label.
 */

const personalityLabels: Readonly<Record<string, string>> = Object.freeze({
  // Groom.
  gentle: 'Gentle',
  energetic: 'Energetic',
  patient: 'Patient',
  strict: 'Strict',
  confident: 'Confident',
  calm: 'Calm',
  // Rider.
  daring: 'Daring',
  methodical: 'Methodical',
  intuitive: 'Intuitive',
  competitive: 'Competitive',
  // Trainer (patient, competitive and technical are shared words).
  focused: 'Focused',
  encouraging: 'Encouraging',
  technical: 'Technical',
});

function lookup(
  map: Readonly<Record<string, string>>,
  value: string | null | undefined,
  fallback: string
): string {
  if (typeof value !== 'string') return fallback;
  return map[value.trim()] ?? fallback;
}

/** A staff member's personality as a title-cased word. */
export function personalityLabel(personality: string | null | undefined): string {
  return lookup(personalityLabels, personality, 'Hard to Read');
}

/** Exported so the test can prove every stored staff value is covered. */
export const knownPersonalityLabels = personalityLabels;
