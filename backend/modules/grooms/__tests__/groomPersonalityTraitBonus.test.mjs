import { describe, it, expect } from '@jest/globals';
import {
  foalTemperamentTypes,
  calculatePersonalityCompatibility,
  validatePersonalityTemperament,
} from '../../../utils/groomPersonalityTraitBonus.mjs';
import { horseTemperamentValues } from '../../../constants/schema.mjs';

describe('legacy groom personality modifier', () => {
  it('keeps the complete canonical horse temperament set', () => {
    expect(Object.values(foalTemperamentTypes).sort()).toEqual([...horseTemperamentValues].sort());
  });

  it.each(['gentle', 'energetic', 'patient', 'strict'])('keeps %s neutral for legacy modifiers', personality => {
    expect(calculatePersonalityCompatibility(personality, 'Reactive', 80)).toEqual({
      isMatch: false,
      isStrongMatch: false,
      traitModifierScore: 0,
      bondModifier: 0,
      description: 'No legacy compatibility modifier',
    });
    expect(validatePersonalityTemperament(personality, 'Reactive')).toMatchObject({
      isValidPersonality: true,
      isValidTemperament: true,
      validPersonalities: ['gentle', 'energetic', 'patient', 'strict'],
    });
  });

  it.each(['calm', 'methodical', 'confident', 'balanced', 'Telepathic'])(
    'rejects the noncanonical %s personality without adding a modifier',
    personality => {
      expect(calculatePersonalityCompatibility(personality, 'Reactive', 80)).toEqual({
        isMatch: false,
        isStrongMatch: false,
        traitModifierScore: 0,
        bondModifier: 0,
        description: 'Unknown personality type',
      });
      expect(validatePersonalityTemperament(personality, 'Reactive')).toMatchObject({
        isValidPersonality: false,
        isValidTemperament: true,
      });
    },
  );

  it('rejects unknown horse temperaments', () => {
    expect(validatePersonalityTemperament('gentle', 'Extraterrestrial')).toMatchObject({
      isValidPersonality: true,
      isValidTemperament: false,
    });
  });
});
