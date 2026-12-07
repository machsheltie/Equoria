/**
 * UNIT TEST: groom system constants (no database).
 *
 * Validates personalityTraits and defaultGrooms.
 * The interaction-effects calculator that used to live beside them was removed
 * (Equoria-c39bq): "groom horse" (groomCareService) is the only grooming door.
 */

import { describe, it, expect } from '@jest/globals';
import { personalityTraits, defaultGrooms } from '../../../utils/groomSystem.mjs';

describe('🧮 UNIT: Groom System Logic - Pure Business Logic Validation', () => {
  describe('System Constants', () => {
    it('should have all required personality traits', () => {
      expect(personalityTraits).toHaveProperty('gentle');
      expect(personalityTraits).toHaveProperty('energetic');
      expect(personalityTraits).toHaveProperty('patient');
      expect(personalityTraits).toHaveProperty('strict');

      // Check gentle personality
      const { gentle } = personalityTraits;
      expect(gentle.name).toBe('Gentle');
      expect(gentle.bondingModifier).toBe(1.2);
      expect(gentle.description).toBe('Calm and patient approach');

      // Check all personalities have required properties
      Object.values(personalityTraits).forEach(trait => {
        expect(trait).toHaveProperty('name');
        expect(trait).toHaveProperty('bondingModifier');
        expect(trait).toHaveProperty('description');
      });
    });

    it('should have valid default groom profiles', () => {
      expect(Array.isArray(defaultGrooms)).toBe(true);
      expect(defaultGrooms.length).toBe(3);

      // Check the first authored groom profile
      const [sarah] = defaultGrooms;
      expect(sarah.name).toBe('Sarah Johnson');
      expect(sarah.starLevel).toBe('rookie');
      expect(sarah.personality).toBe('gentle');
      expect(sarah.sessionRate).toBe(18.0);
      expect(sarah.experience).toBe(5);

      // Check all default grooms have required properties
      defaultGrooms.forEach(groom => {
        expect(groom).toHaveProperty('name');
        expect(groom).toHaveProperty('experience');
        expect(groom.starLevel).toBe('rookie');
        expect(groom).toHaveProperty('personality');
        expect(groom).toHaveProperty('sessionRate');
        expect(groom).toHaveProperty('bio');
        expect(groom).toHaveProperty('availability');

        // Validate personality
        expect(Object.keys(personalityTraits)).toContain(groom.personality);

        // Validate numeric values
        expect(groom.experience).toBeGreaterThan(0);
        expect(groom.sessionRate).toBeGreaterThan(0);
      });
    });
  });
});
