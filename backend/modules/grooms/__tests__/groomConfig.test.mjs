/**
 * groomConfig — unit tests (Equoria-rr7)
 *
 * Pure constants/config, no imports. No DB required.
 */

import { describe, it, expect } from '@jest/globals';
import groomConfig from '../../../config/groomConfig.mjs';

// ---------------------------------------------------------------------------
// groomConfig structure
// ---------------------------------------------------------------------------
describe('groomConfig structure', () => {
  it('is a non-null object', () => {
    expect(groomConfig).not.toBeNull();
    expect(typeof groomConfig).toBe('object');
  });

  it('has bondScoreMax of 100', () => {
    expect(groomConfig.bondScoreMax).toBe(100);
  });

  it('has bondScoreStart of 0', () => {
    expect(groomConfig.bondScoreStart).toBe(0);
  });

  it('has positive dailyBondGain', () => {
    expect(typeof groomConfig.dailyBondGain).toBe('number');
    expect(groomConfig.dailyBondGain).toBeGreaterThan(0);
  });
});

// Equoria-czpa5: the age thresholds (FOAL_ENRICHMENT_MAX_AGE, FOAL_GROOMING_MIN/MAX_AGE,
// GENERAL_GROOMING_MIN_AGE, MIN_AGE_FOR_GROOMING_TASKS), ELIGIBLE_GENERAL_GROOMING_TASKS and
// FOAL_STREAK_BONUS_THRESHOLD had no reader after utils/groomBondingSystem.mjs was deleted
// (Equoria-4twey); they were removed from groomConfig with their assertions.

// ---------------------------------------------------------------------------
// No burnout. Old contract: BURNOUT_IMMUNITY_THRESHOLD_DAYS 7,
// BURNOUT_RESET_GRACE_DAYS 2 and BURNOUT_STATUS {NONE, AT_RISK, IMMUNE}.
// Owner ruling 2026-10-23 (Equoria-0gl9o): there is no burnout, so the grooming
// burnout immunity label and Horse.burnoutStatus are gone.
// The care-streak grace period lives on as foalStreakGraceDays (below).
// ---------------------------------------------------------------------------
describe('groomConfig has no burnout settings', () => {
  it('carries no burnout immunity threshold, burnout grace period or burnout status', () => {
    expect(Object.keys(groomConfig).filter(key => /burnout/i.test(key))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Streak config
// ---------------------------------------------------------------------------
describe('groomConfig streak config', () => {
  it('foalStreakGraceDays is 2', () => {
    expect(groomConfig.foalStreakGraceDays).toBe(2);
  });
});

// ─── merged from legacy backend/tests, Equoria-wvuin ──────────────────────────
// The foal task lists and their invariants went with the lists themselves, which had no
// production reader (the weekly foal care schedule owns the activities; Equoria-u5q75).
describe('groomConfig — bond gain (merged from legacy backend/tests, Equoria-wvuin)', () => {
  // Owner ruling 2026-10-26 (q87) replaced the old +2: each daily groom adds +5.
  it('dailyBondGain is exactly 5', () => {
    expect(groomConfig.dailyBondGain).toBe(5);
  });
});
