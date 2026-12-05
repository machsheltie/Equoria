/**
 * Transitional response adapter for legacy compatibility consumers.
 *
 * These consumers already applied zero effects to canonical lowercase groom
 * personalities. Keep that behavior until the competing compatibility routes
 * and milestone engine are retired.
 */
import { groomPersonalityValues, isValidGroomPersonality } from '../constants/schema.mjs';

export const foalTemperamentTypes = {
  SPIRITED: 'Spirited',
  STEADY: 'Steady',
  REACTIVE: 'Reactive',
  STUBBORN: 'Stubborn',
  LAZY: 'Lazy',
  DRIVEN: 'Driven',
  WILLING: 'Willing',
  AGGRESSIVE: 'Aggressive',
  CALM: 'Calm',
  BOLD: 'Bold',
  NERVOUS: 'Nervous',
  INDEPENDENT: 'Independent',
};

export function calculatePersonalityCompatibility(groomPersonality) {
  return {
    isMatch: false,
    isStrongMatch: false,
    traitModifierScore: 0,
    bondModifier: 0,
    description: isValidGroomPersonality(groomPersonality)
      ? 'No legacy compatibility modifier'
      : 'Unknown personality type',
  };
}

export function validatePersonalityTemperament(personality, temperament) {
  const validTemperaments = Object.values(foalTemperamentTypes);
  return {
    isValidPersonality: isValidGroomPersonality(personality),
    isValidTemperament: validTemperaments.includes(temperament),
    validPersonalities: groomPersonalityValues,
    validTemperaments,
  };
}
