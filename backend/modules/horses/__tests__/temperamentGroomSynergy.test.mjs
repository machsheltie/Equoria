/**
 * Tests for Story 31D.4: Groom Temperament Synergy
 *
 * Covers:
 * - getTemperamentGroomSynergy() — all pairings from PRD-03 §7.6
 * - Data integrity — temperamentGroomSynergy keys match temperamentTypes
 */

import { describe, it, expect } from '@jest/globals';

// NO MOCKS. Equoria-p6fx (no-mocks doctrine epic 2026-04-30): the
// previous logger mock was used to assert on logger.warn / logger.info
// calls. Per doctrine, observing logger calls cross-module is dropped
// in favor of behavioural assertions on the function return values.

import {
  getTemperamentGroomFit,
  getTemperamentGroomSynergy,
  temperamentGroomSynergy,
} from '../services/temperamentService.mjs';
import { temperamentTypes } from '../data/temperamentTypes.mjs';
import { groomPersonalityValues } from '../../../constants/schema.mjs';

describe('Story 31D.4: Groom Temperament Synergy', () => {
  // ─── Unit tests: getTemperamentGroomSynergy() ────────────────────────────

  describe('getTemperamentGroomSynergy() — explicit pairings (AC #3)', () => {
    // Task 4.1 — all 17 explicit pairings from the AC table

    it('Spirited + energetic → +0.20', () => {
      expect(getTemperamentGroomSynergy('Spirited', 'energetic')).toBe(0.2);
    });

    it('Nervous + patient → +0.25', () => {
      expect(getTemperamentGroomSynergy('Nervous', 'patient')).toBe(0.25);
    });

    it('Nervous + gentle → +0.25', () => {
      expect(getTemperamentGroomSynergy('Nervous', 'gentle')).toBe(0.25);
    });

    it('Nervous + strict → -0.15', () => {
      expect(getTemperamentGroomSynergy('Nervous', 'strict')).toBe(-0.15);
    });

    it('Bold + energetic → +0.15', () => {
      expect(getTemperamentGroomSynergy('Bold', 'energetic')).toBe(0.15);
    });

    it('Bold + strict → +0.15', () => {
      expect(getTemperamentGroomSynergy('Bold', 'strict')).toBe(0.15);
    });

    it('Independent + patient → +0.15', () => {
      expect(getTemperamentGroomSynergy('Independent', 'patient')).toBe(0.15);
    });

    it('Reactive + patient → +0.20', () => {
      expect(getTemperamentGroomSynergy('Reactive', 'patient')).toBe(0.2);
    });

    it('Reactive + gentle → +0.20', () => {
      expect(getTemperamentGroomSynergy('Reactive', 'gentle')).toBe(0.2);
    });

    it('Stubborn + strict → +0.15', () => {
      expect(getTemperamentGroomSynergy('Stubborn', 'strict')).toBe(0.15);
    });

    // Owner ruling 2026-10-21: Playful renamed Driven, Willing added (12 temperaments).
    // Old contract: Playful + energetic → +0.15. Driven keeps that cell; Willing is new.
    it('Driven + energetic → +0.15', () => {
      expect(getTemperamentGroomSynergy('Driven', 'energetic')).toBe(0.15);
    });

    it('Willing + gentle → +0.15', () => {
      expect(getTemperamentGroomSynergy('Willing', 'gentle')).toBe(0.15);
    });

    it('Willing + patient → +0.10', () => {
      expect(getTemperamentGroomSynergy('Willing', 'patient')).toBe(0.1);
    });

    it('Playful is no longer a temperament → 0', () => {
      expect(getTemperamentGroomSynergy('Playful', 'energetic')).toBe(0);
    });

    it('Lazy + energetic → +0.10', () => {
      expect(getTemperamentGroomSynergy('Lazy', 'energetic')).toBe(0.1);
    });

    it('Lazy + strict → +0.10', () => {
      expect(getTemperamentGroomSynergy('Lazy', 'strict')).toBe(0.1);
    });

    it('Aggressive + strict → +0.10', () => {
      expect(getTemperamentGroomSynergy('Aggressive', 'strict')).toBe(0.1);
    });

    it('Aggressive + patient → +0.10', () => {
      expect(getTemperamentGroomSynergy('Aggressive', 'patient')).toBe(0.1);
    });
  });

  describe('getTemperamentGroomSynergy() — Calm universal bonus (AC #3)', () => {
    // Task 4.2 — Calm + any personality returns +0.10

    it('Calm + gentle → +0.10', () => {
      expect(getTemperamentGroomSynergy('Calm', 'gentle')).toBe(0.1);
    });

    it('Calm + energetic → +0.10', () => {
      expect(getTemperamentGroomSynergy('Calm', 'energetic')).toBe(0.1);
    });

    it('Calm + patient → +0.10', () => {
      expect(getTemperamentGroomSynergy('Calm', 'patient')).toBe(0.1);
    });

    it('Calm + strict → +0.10', () => {
      expect(getTemperamentGroomSynergy('Calm', 'strict')).toBe(0.1);
    });
  });

  describe('getTemperamentGroomSynergy() — Steady universal bonus (AC #3)', () => {
    // Task 4.3 — Steady + any personality returns +0.10

    it('Steady + gentle → +0.10', () => {
      expect(getTemperamentGroomSynergy('Steady', 'gentle')).toBe(0.1);
    });

    it('Steady + energetic → +0.10', () => {
      expect(getTemperamentGroomSynergy('Steady', 'energetic')).toBe(0.1);
    });

    it('Steady + patient → +0.10', () => {
      expect(getTemperamentGroomSynergy('Steady', 'patient')).toBe(0.1);
    });

    it('Steady + strict → +0.10', () => {
      expect(getTemperamentGroomSynergy('Steady', 'strict')).toBe(0.1);
    });
  });

  describe('getTemperamentGroomSynergy() — null/unknown inputs (AC #5, #6)', () => {
    // Task 4.4 — null temperament → 0
    it('null temperament → 0 (AC #5)', () => {
      expect(getTemperamentGroomSynergy(null, 'patient')).toBe(0);
    });

    it('undefined temperament → 0 (AC #5)', () => {
      expect(getTemperamentGroomSynergy(undefined, 'patient')).toBe(0);
    });

    // Task 4.5 — null groomPersonality → 0
    it('null groomPersonality → 0 (AC #6)', () => {
      expect(getTemperamentGroomSynergy('Nervous', null)).toBe(0);
    });

    it('undefined groomPersonality → 0 (AC #6)', () => {
      expect(getTemperamentGroomSynergy('Nervous', undefined)).toBe(0);
    });

    // Task 4.6 — unknown temperament → 0 (logger.warn assertion dropped per no-mocks doctrine)
    it('unknown temperament string → 0', () => {
      const result = getTemperamentGroomSynergy('UnknownBreed', 'patient');
      expect(result).toBe(0);
    });

    // Task 4.7 — unknown personality → 0 (no error)
    it('unknown personality string → 0 (no error)', () => {
      expect(() => getTemperamentGroomSynergy('Nervous', 'mystic')).not.toThrow();
      expect(getTemperamentGroomSynergy('Nervous', 'mystic')).toBe(0);
    });

    // Review: _any bypass only fires for canonical personalities (Calm/Steady)
    it('Calm + invalid personality (e.g. "methodical") → 0 (not a canonical personality)', () => {
      expect(getTemperamentGroomSynergy('Calm', 'methodical')).toBe(0);
    });

    it('Steady + invalid personality (e.g. "balanced") → 0 (not a canonical personality)', () => {
      expect(getTemperamentGroomSynergy('Steady', 'balanced')).toBe(0);
    });

    // Review: whitespace in personality is trimmed correctly
    it('personality with leading/trailing whitespace is normalised (e.g. " patient ")', () => {
      expect(getTemperamentGroomSynergy('Nervous', ' patient ')).toBe(0.25);
    });

    // Review: whitespace in temperament is trimmed correctly
    it('temperament with leading/trailing whitespace is normalised (e.g. " Nervous ")', () => {
      expect(getTemperamentGroomSynergy(' Nervous ', 'patient')).toBe(0.25);
    });
  });

  // ─── Data integrity test ──────────────────────────────────────────────────

  describe('temperamentGroomSynergy data integrity (Task 4.13)', () => {
    // Old contract: 11 keys. Owner ruling 2026-10-21: Playful renamed Driven, Willing added (12 temperaments).
    it('all 12 keys in temperamentGroomSynergy match temperamentTypes array', () => {
      const synergyKeys = Object.keys(temperamentGroomSynergy).sort();
      const temperamentTypesKeys = [...temperamentTypes].sort();
      expect(synergyKeys).toEqual(temperamentTypesKeys);
    });
  });

  // ─── Q-DESK-505 (owner ruling 2026-12-07, Equoria-tj2j9) ─────────────────
  // Each groom personality is positive, neutral or negative for each horse
  // temperament. A pair the table does not name is neutral (the lookup's own
  // rule: no entry is no synergy). This pins the whole 12 x 4 table as words.
  describe('Q-DESK-505: every personality x temperament pair is positive, neutral or negative', () => {
    const expectedFit = {
      Spirited: { gentle: 'neutral', energetic: 'positive', patient: 'neutral', strict: 'neutral' },
      Nervous: { gentle: 'positive', energetic: 'neutral', patient: 'positive', strict: 'negative' },
      Calm: { gentle: 'positive', energetic: 'positive', patient: 'positive', strict: 'positive' },
      Bold: { gentle: 'neutral', energetic: 'positive', patient: 'neutral', strict: 'positive' },
      Steady: { gentle: 'positive', energetic: 'positive', patient: 'positive', strict: 'positive' },
      Willing: { gentle: 'positive', energetic: 'neutral', patient: 'positive', strict: 'neutral' },
      Independent: { gentle: 'neutral', energetic: 'neutral', patient: 'positive', strict: 'neutral' },
      Reactive: { gentle: 'positive', energetic: 'neutral', patient: 'positive', strict: 'neutral' },
      Stubborn: { gentle: 'neutral', energetic: 'neutral', patient: 'neutral', strict: 'positive' },
      Driven: { gentle: 'neutral', energetic: 'positive', patient: 'neutral', strict: 'neutral' },
      Lazy: { gentle: 'neutral', energetic: 'positive', patient: 'neutral', strict: 'positive' },
      Aggressive: { gentle: 'neutral', energetic: 'neutral', patient: 'positive', strict: 'positive' },
    };

    it('covers exactly the 12 temperaments and the 4 groom personalities', () => {
      expect(Object.keys(expectedFit).sort()).toEqual([...temperamentTypes].sort());
      for (const row of Object.values(expectedFit)) {
        expect(Object.keys(row).sort()).toEqual([...groomPersonalityValues].sort());
      }
    });

    it('the table names only canonical personalities (or the all-personality key)', () => {
      for (const row of Object.values(temperamentGroomSynergy)) {
        for (const key of Object.keys(row)) {
          expect([...groomPersonalityValues, '_any']).toContain(key);
        }
      }
    });

    it('gives every one of the 48 pairs a fit word that follows the sign of the table', () => {
      let pairs = 0;
      for (const temperament of temperamentTypes) {
        for (const personality of groomPersonalityValues) {
          const fit = getTemperamentGroomFit(temperament, personality);
          expect(['positive', 'neutral', 'negative']).toContain(fit);
          const sign = Math.sign(getTemperamentGroomSynergy(temperament, personality));
          expect(fit).toBe(sign > 0 ? 'positive' : sign < 0 ? 'negative' : 'neutral');
          expect([temperament, personality, fit]).toEqual([
            temperament,
            personality,
            expectedFit[temperament][personality],
          ]);
          pairs += 1;
        }
      }
      expect(pairs).toBe(48);
    });

    it('an unknown or missing temperament or personality is neutral', () => {
      expect(getTemperamentGroomFit(null, 'patient')).toBe('neutral');
      expect(getTemperamentGroomFit('Nervous', null)).toBe('neutral');
      expect(getTemperamentGroomFit('Playful', 'energetic')).toBe('neutral');
      expect(getTemperamentGroomFit('Calm', 'methodical')).toBe('neutral');
    });
  });
});
