/**
 * personalityModifierEngine — unit tests (Equoria-rr7)
 *
 * Pure functions: applyPersonalityEffectsToMilestone, calculateTraitDevelopmentBonus,
 * getPersonalityEffectPreview. Depends only on groomPersonalityTraitBonus (pure).
 */

import { describe, it, expect } from '@jest/globals';
import {
  applyPersonalityEffectsToMilestone,
  calculateTraitDevelopmentBonus,
  getPersonalityEffectPreview,
} from '../../../utils/personalityModifierEngine.mjs';

// Canonical grooms use the same neutral legacy milestone adapter.
const matchGroom = 'gentle';
const matchFoal = 'Nervous';
const mismatchGroom = 'strict';
const mismatchFoal = 'Nervous';

// ---------------------------------------------------------------------------
// applyPersonalityEffectsToMilestone
// ---------------------------------------------------------------------------
describe('applyPersonalityEffectsToMilestone', () => {
  it('returns original values when groomPersonality is missing', () => {
    const result = applyPersonalityEffectsToMilestone({
      groomPersonality: null,
      foalTemperament: matchFoal,
      baseMilestoneScore: 5,
      baseBondingRate: 2,
    });
    expect(result.modifiedMilestoneScore).toBe(5);
    expect(result.modifiedBondingRate).toBe(2);
    expect(result.personalityEffectApplied).toBe(false);
  });

  it('returns original values when foalTemperament is missing', () => {
    const result = applyPersonalityEffectsToMilestone({
      groomPersonality: matchGroom,
      foalTemperament: null,
      baseMilestoneScore: 5,
    });
    expect(result.personalityEffectApplied).toBe(false);
  });

  it('applies personality effects and sets personalityEffectApplied=true', () => {
    const result = applyPersonalityEffectsToMilestone({
      groomPersonality: matchGroom,
      foalTemperament: matchFoal,
      bondScore: 50,
      baseMilestoneScore: 3,
      baseBondingRate: 1,
    });
    expect(result.personalityEffectApplied).toBe(true);
    expect(result).toHaveProperty('modifiedMilestoneScore');
    expect(result).toHaveProperty('modifiedBondingRate');
  });

  it('returns result with effects shape including isMatch/isStrongMatch', () => {
    const result = applyPersonalityEffectsToMilestone({
      groomPersonality: matchGroom,
      foalTemperament: matchFoal,
      bondScore: 50,
      baseMilestoneScore: 5,
      baseBondingRate: 2,
    });
    expect(result.effects).toHaveProperty('milestoneScoreChange');
    expect(result.effects).toHaveProperty('bondingRateChange');
    expect(typeof result.effects.isMatch).toBe('boolean');
    expect(typeof result.effects.isStrongMatch).toBe('boolean');
  });

  it('passes base scores through when params is default (no-op return on null personality)', () => {
    const result = applyPersonalityEffectsToMilestone({
      groomPersonality: '',
      foalTemperament: matchFoal,
      baseMilestoneScore: 7,
      baseBondingRate: 1,
    });
    expect(result.baseMilestoneScore).toBe(7);
    expect(result.baseBondingRate).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// calculateTraitDevelopmentBonus
// ---------------------------------------------------------------------------
describe('calculateTraitDevelopmentBonus', () => {
  it('uses the preexisting no-match path for canonical grooms', () => {
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: matchGroom,
      foalTemperament: matchFoal,
      bondScore: 50,
      baseMilestoneScore: 0,
    });
    expect(result.traitModifier).toBe(-1);
    expect(result.personalityEffectApplied).toBe(true);
  });

  it('returns a traitModifier of -1 for a mismatch', () => {
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: mismatchGroom,
      foalTemperament: mismatchFoal,
      bondScore: 0,
      baseMilestoneScore: 0,
    });
    expect(result.traitModifier).toBe(-1);
  });

  it('assigns positive trait when finalScore >= 3', () => {
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: matchGroom,
      foalTemperament: matchFoal,
      bondScore: 100,
      baseMilestoneScore: 5,
    });
    // Even with the legacy no-match adjustment, the score still clears 3.
    expect(result.finalTraitAssignment).toBe('positive');
  });

  it('assigns negative trait when finalScore <= -3', () => {
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: mismatchGroom,
      foalTemperament: mismatchFoal,
      bondScore: 0,
      baseMilestoneScore: -10,
    });
    // finalScore = -10 + (-1) = -11, which is <= -3
    expect(result.finalTraitAssignment).toBe('negative');
  });

  it('assigns randomized when score is between -2 and 2', () => {
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: mismatchGroom,
      foalTemperament: mismatchFoal,
      bondScore: 0,
      baseMilestoneScore: 0, // 0 + (-1) = -1, in [-2, 2]
    });
    expect(result.finalTraitAssignment).toBe('randomized');
  });

  it('includes personalityCompatibility in result', () => {
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: matchGroom,
      foalTemperament: matchFoal,
      bondScore: 50,
      baseMilestoneScore: 0,
    });
    expect(result.personalityCompatibility).toBeDefined();
  });

  it('returns graceful fallback on error (empty personality)', () => {
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: '',
      foalTemperament: '',
      bondScore: 0,
      baseMilestoneScore: 3,
    });
    // calculatePersonalityCompatibility with unknown types may throw or return default
    expect(result).toHaveProperty('traitModifier');
    expect(result).toHaveProperty('finalTraitAssignment');
  });
});

// ---------------------------------------------------------------------------
// getPersonalityEffectPreview
// ---------------------------------------------------------------------------
describe('getPersonalityEffectPreview', () => {
  it('returns expected shape', () => {
    const preview = getPersonalityEffectPreview(matchGroom, matchFoal, 50);
    expect(preview).toHaveProperty('isCompatible');
    expect(preview).toHaveProperty('compatibilityLevel');
    expect(preview).toHaveProperty('traitBonus');
    expect(preview).toHaveProperty('bondingBonus');
    expect(preview).toHaveProperty('description');
    expect(preview).toHaveProperty('recommendation');
  });

  it('does not report a match in legacy previews', () => {
    const preview = getPersonalityEffectPreview(matchGroom, matchFoal, 50);
    expect(preview.isCompatible).toBe(false);
  });

  it('high bond does not enable the retired personality bonus', () => {
    const preview = getPersonalityEffectPreview(matchGroom, matchFoal, 100);
    expect(preview.compatibilityLevel).toBe('poor');
  });

  it('compatibilityLevel is poor for mismatch', () => {
    const preview = getPersonalityEffectPreview(mismatchGroom, mismatchFoal, 0);
    expect(preview.compatibilityLevel).toBe('poor');
  });

  it('returns unknown-compatibility fallback on error (empty personality)', () => {
    const preview = getPersonalityEffectPreview('', '', 0);
    expect(preview).toHaveProperty('compatibilityLevel');
  });

  // ── default bondScore=0 branch ──────────────────────────────────────────────
  it('keeps the bonus at zero when bondScore is omitted', () => {
    // The legacy preview remains neutral regardless of the bond.
    const preview = getPersonalityEffectPreview('gentle', 'Nervous');
    expect(preview.compatibilityLevel).toBe('poor');
    expect(preview.isCompatible).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Branch-coverage additions (Equoria-jkht): default params + catch paths
// ---------------------------------------------------------------------------

describe('applyPersonalityEffectsToMilestone — defaults + catch', () => {
  it('uses default 0 for baseMilestoneScore/baseBondingRate when omitted', () => {
    const result = applyPersonalityEffectsToMilestone({
      groomPersonality: 'gentle',
      foalTemperament: 'Nervous',
      bondScore: 50,
    });
    expect(result.baseMilestoneScore).toBe(0);
    expect(result.baseBondingRate).toBe(0);
    expect(result.personalityEffectApplied).toBe(true);
  });

  it('returns safe fallback when params getter throws (catch path)', () => {
    const evil = Object.defineProperty({}, 'groomPersonality', {
      get() {
        throw new Error('params getter bomb');
      },
    });
    const result = applyPersonalityEffectsToMilestone(evil);
    expect(result.personalityEffectApplied).toBe(false);
    expect(result.modifiedMilestoneScore).toBe(0);
    expect(result.modifiedBondingRate).toBe(0);
  });
});

describe('calculateTraitDevelopmentBonus — defaults + catch', () => {
  it('uses default bondScore=0 and baseMilestoneScore=0 when omitted', () => {
    // Canonical grooms use the legacy no-match adjustment.
    // The adjusted score remains in the randomized range.
    const result = calculateTraitDevelopmentBonus({
      groomPersonality: 'gentle',
      foalTemperament: 'Nervous',
    });
    expect(result.traitModifier).toBe(-1);
    expect(result.finalTraitAssignment).toBe('randomized');
  });

  it('returns fallback when params getter throws (catch path)', () => {
    const evil = Object.defineProperty({}, 'groomPersonality', {
      get() {
        throw new Error('bomb');
      },
    });
    const result = calculateTraitDevelopmentBonus(evil);
    expect(result.personalityEffectApplied).toBe(false);
    expect(result.finalTraitAssignment).toBe('randomized');
    expect(result.traitModifier).toBe(0);
  });
});
