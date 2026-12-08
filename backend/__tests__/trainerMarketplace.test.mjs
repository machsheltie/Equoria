/**
 * trainerMarketplace — unit tests (Equoria-rr7)
 *
 * Covers all exported functions from backend/modules/trainers/services/trainerMarketplace.mjs.
 * No database required — all functions are pure random generators or date checks.
 *
 * Exported:
 *   - trainerMarketplaceConfig (constant)
 *   - generateRandomTrainer()
 *   - generateTrainerMarketplace(size?)
 *   - trainerMarketplaceNeedsRefresh(lastRefresh)
 *   - getTrainerRefreshCost(lastRefresh)
 */

import { describe, it, expect } from '@jest/globals';
import {
  trainerMarketplaceConfig,
  generateRandomTrainer,
  generateTrainerMarketplace,
  trainerMarketplaceNeedsRefresh,
  getTrainerRefreshCost,
} from '../modules/trainers/services/trainerMarketplace.mjs';
import { disciplineValues } from '../constants/schema.mjs';
import { staffLevelFee, staffLevels } from '../constants/staffLevels.mjs';

// ─── trainerMarketplaceConfig ───────────────────────────────────────────────

describe('trainerMarketplaceConfig', () => {
  it('has defaultMarketplaceSize of 6', () => {
    expect(trainerMarketplaceConfig.defaultMarketplaceSize).toBe(6);
  });

  it('has refreshIntervalHours of 24', () => {
    expect(trainerMarketplaceConfig.refreshIntervalHours).toBe(24);
  });

  it('has premiumRefreshCost of 50', () => {
    expect(trainerMarketplaceConfig.premiumRefreshCost).toBe(50);
  });

  // OLD CONTRACT: a random session rate inside a per-skill range.
  // OWNER RULING 2026-10-28 (Equoria-nawn5): the price is the star level's (Rookie 100 ...
  // Expert 500). Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2): the star level is drawn
  // directly; there is no skill tier.
  it('prices every trainer session from its star level', () => {
    for (let i = 0; i < 20; i++) {
      const trainer = generateRandomTrainer();
      expect(staffLevels).toContain(trainer.starLevel);
      expect(trainer.sessionRate).toBe(staffLevelFee(trainer.starLevel));
    }
  });

  // Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2). Old contract: skillDistribution held
  // the three skill-word odds (novice 45 / developing 40 / expert 15). New contract: the
  // star-level odds, which are the per-level odds that two-step draw gave.
  it('starLevelDistribution is the preserved per-level odds and sums to 100', () => {
    expect(trainerMarketplaceConfig).not.toHaveProperty('skillDistribution');
    expect(trainerMarketplaceConfig.starLevelDistribution).toEqual({
      rookie: 22.5,
      novice: 22.5,
      intermediate: 20,
      advanced: 20,
      expert: 15,
    });
    const total = Object.values(trainerMarketplaceConfig.starLevelDistribution).reduce((s, v) => s + v, 0);
    expect(total).toBe(100);
  });

  // Owner ruling 2026-10-21: specialties are an even pick across every competition
  // discipline. Old contract: a 6-discipline percentage spread summing to 100.
  it('SPECIALTIES is every competition discipline', () => {
    expect(trainerMarketplaceConfig.SPECIALTIES).toEqual(disciplineValues);
  });
});

// ─── generateRandomTrainer ────────────────────────────────────────────────────

describe('generateRandomTrainer', () => {
  it('returns an object with required fields', () => {
    const trainer = generateRandomTrainer();
    expect(trainer).toHaveProperty('marketplaceId');
    expect(trainer).toHaveProperty('firstName');
    expect(trainer).toHaveProperty('lastName');
    expect(trainer).toHaveProperty('starLevel');
    expect(trainer).toHaveProperty('personality');
    expect(trainer).toHaveProperty('speciality');
    expect(trainer).toHaveProperty('sessionRate');
    expect(trainer).toHaveProperty('bio');
    expect(trainer).toHaveProperty('availability');
  });

  it('marketplaceId starts with mkt-trainer-', () => {
    const trainer = generateRandomTrainer();
    expect(trainer.marketplaceId).toMatch(/^mkt-trainer-/);
  });

  // Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2). Old contract: every offer carried a
  // skill word (novice / developing / expert). New contract: the star level is its only level.
  it('starLevel is one of the five levels and no offer carries a skill word', () => {
    for (let i = 0; i < 20; i++) {
      const trainer = generateRandomTrainer();
      expect(staffLevels).toContain(trainer.starLevel);
      expect(trainer).not.toHaveProperty('skillLevel');
    }
  });

  it('personality is one of the 5 valid personalities', () => {
    const validPersonalities = ['focused', 'encouraging', 'technical', 'competitive', 'patient'];
    for (let i = 0; i < 20; i++) {
      const trainer = generateRandomTrainer();
      expect(validPersonalities).toContain(trainer.personality);
    }
  });

  it('speciality is one of the defined disciplines', () => {
    const validSpecialties = trainerMarketplaceConfig.SPECIALTIES;
    for (let i = 0; i < 20; i++) {
      const trainer = generateRandomTrainer();
      expect(validSpecialties).toContain(trainer.speciality);
    }
  });

  // Old contract: the star level sat inside the drawn skill tier. New contract (owner
  // ruling 2026-12-03 #1): there is no tier; only an Expert's bio names the speciality (q278).
  it('only an Expert bio names the speciality', () => {
    for (let i = 0; i < 50; i++) {
      const trainer = generateRandomTrainer();
      expect(trainer.bio.includes(trainer.speciality)).toBe(trainer.starLevel === 'expert');
    }
  });

  it('availability is true', () => {
    const trainer = generateRandomTrainer();
    expect(trainer.availability).toBe(true);
  });

  it('bio is a non-empty string', () => {
    const trainer = generateRandomTrainer();
    expect(typeof trainer.bio).toBe('string');
    expect(trainer.bio.length).toBeGreaterThan(0);
  });

  it('firstName and lastName are non-empty strings', () => {
    const trainer = generateRandomTrainer();
    expect(typeof trainer.firstName).toBe('string');
    expect(trainer.firstName.length).toBeGreaterThan(0);
    expect(typeof trainer.lastName).toBe('string');
    expect(trainer.lastName.length).toBeGreaterThan(0);
  });

  it('generates unique marketplaceIds on repeated calls', () => {
    const ids = new Set(Array.from({ length: 10 }, () => generateRandomTrainer().marketplaceId));
    expect(ids.size).toBe(10);
  });
});

// ─── generateTrainerMarketplace ────────────────────────────────────────────────

describe('generateTrainerMarketplace', () => {
  it('returns an array of default size (6) when no size given', () => {
    const marketplace = generateTrainerMarketplace();
    expect(Array.isArray(marketplace)).toBe(true);
    expect(marketplace).toHaveLength(trainerMarketplaceConfig.defaultMarketplaceSize);
  });

  it('returns array of the requested size', () => {
    expect(generateTrainerMarketplace(3)).toHaveLength(3);
    expect(generateTrainerMarketplace(10)).toHaveLength(10);
    expect(generateTrainerMarketplace(1)).toHaveLength(1);
  });

  it('first trainer is always a starter trainer (rookie/patient)', () => {
    // The internal generateStarterTrainer always sets starLevel='rookie',
    // personality='patient', speciality='Dressage'. Old contract: it also carried
    // skillLevel='novice' (retired by owner ruling 2026-12-03 #1, Equoria-2yb2b.2).
    const marketplace = generateTrainerMarketplace(6);
    const starter = marketplace[0];
    expect(starter.starLevel).toBe('rookie');
    expect(starter).not.toHaveProperty('skillLevel');
    expect(starter.personality).toBe('patient');
    expect(starter.speciality).toBe('Dressage');
  });

  it('starter trainer is a Rookie at the Rookie price', () => {
    const marketplace = generateTrainerMarketplace(6);
    const starter = marketplace[0];
    expect(starter.starLevel).toBe('rookie');
    expect(starter.sessionRate).toBe(100);
  });

  it('all trainers have the required shape', () => {
    const marketplace = generateTrainerMarketplace(4);
    marketplace.forEach(trainer => {
      expect(trainer).toHaveProperty('marketplaceId');
      expect(trainer).toHaveProperty('firstName');
      expect(trainer).toHaveProperty('starLevel');
      expect(trainer).not.toHaveProperty('skillLevel');
      expect(trainer).toHaveProperty('sessionRate');
      expect(trainer).toHaveProperty('availability');
    });
  });

  it('returns array of length 1 for size=1 (only starter)', () => {
    const marketplace = generateTrainerMarketplace(1);
    expect(marketplace).toHaveLength(1);
    expect(marketplace[0].starLevel).toBe('rookie');
  });
});

// ─── trainerMarketplaceNeedsRefresh ───────────────────────────────────────────

describe('trainerMarketplaceNeedsRefresh', () => {
  it('returns true when lastRefresh is null', () => {
    expect(trainerMarketplaceNeedsRefresh(null)).toBe(true);
  });

  it('returns true when lastRefresh is undefined', () => {
    expect(trainerMarketplaceNeedsRefresh(undefined)).toBe(true);
  });

  it('returns false when lastRefresh is less than 24 hours ago', () => {
    const oneHourAgo = new Date(Date.now() - 1 * 60 * 60 * 1000);
    expect(trainerMarketplaceNeedsRefresh(oneHourAgo)).toBe(false);
  });

  it('returns false when lastRefresh is 23 hours ago', () => {
    const twentyThreeHoursAgo = new Date(Date.now() - 23 * 60 * 60 * 1000);
    expect(trainerMarketplaceNeedsRefresh(twentyThreeHoursAgo)).toBe(false);
  });

  it('returns true when lastRefresh is more than 24 hours ago', () => {
    const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
    expect(trainerMarketplaceNeedsRefresh(twentyFiveHoursAgo)).toBe(true);
  });

  it('returns true when lastRefresh is a week ago', () => {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    expect(trainerMarketplaceNeedsRefresh(sevenDaysAgo)).toBe(true);
  });

  it('accepts a date string as lastRefresh', () => {
    const recentDate = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
    expect(trainerMarketplaceNeedsRefresh(recentDate)).toBe(false);

    const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    expect(trainerMarketplaceNeedsRefresh(oldDate)).toBe(true);
  });
});

// ─── getTrainerRefreshCost ────────────────────────────────────────────────────

describe('getTrainerRefreshCost', () => {
  it('returns 0 when refresh is needed (null lastRefresh)', () => {
    expect(getTrainerRefreshCost(null)).toBe(0);
  });

  it('returns 0 when refresh is needed (old date)', () => {
    const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
    expect(getTrainerRefreshCost(oldDate)).toBe(0);
  });

  it('returns premiumRefreshCost when refresh is not yet needed', () => {
    const recentDate = new Date(Date.now() - 1 * 60 * 60 * 1000);
    expect(getTrainerRefreshCost(recentDate)).toBe(trainerMarketplaceConfig.premiumRefreshCost);
  });

  it('premiumRefreshCost matches config (50)', () => {
    const recentDate = new Date(Date.now() - 1 * 60 * 60 * 1000);
    expect(getTrainerRefreshCost(recentDate)).toBe(50);
  });
});

// ─── merged from legacy backend/tests, Equoria-wvuin ──────────────────────────
// Multi-iteration rate sweep, bio-content, statistical distribution sweep, and
// config range/positivity invariants not covered above.
describe('trainerMarketplace — distribution, bio & config invariants (merged from legacy backend/tests, Equoria-wvuin)', () => {
  it('session rate is the star level price (50-run sweep)', () => {
    for (let i = 0; i < 50; i++) {
      const trainer = generateRandomTrainer();
      expect(trainer.sessionRate).toBe(staffLevelFee(trainer.starLevel));
    }
  });

  it('bios mention the trainer first name and are reasonably long', () => {
    for (let i = 0; i < 20; i++) {
      const trainer = generateRandomTrainer();
      expect(trainer.bio).toContain(trainer.firstName);
      expect(trainer.bio.length).toBeGreaterThan(20);
    }
  });

  // Old contract: counted the three skill words against skillDistribution. New contract
  // (owner ruling 2026-12-03 #1): counts the five star levels against their odds.
  it('respects star-level distribution over a large (1000) sample within ±10%', () => {
    const sample = generateTrainerMarketplace(1000);
    const counts = { rookie: 0, novice: 0, intermediate: 0, advanced: 0, expert: 0 };
    sample.forEach(t => {
      counts[t.starLevel]++;
    });
    const expected = trainerMarketplaceConfig.starLevelDistribution;
    Object.keys(counts).forEach(level => {
      const actual = (counts[level] / 1000) * 100;
      expect(actual).toBeGreaterThanOrEqual(expected[level] - 10);
      expect(actual).toBeLessThanOrEqual(expected[level] + 10);
    });
  });

  it('session prices run 100 to 500 by star level', () => {
    expect(staffLevels.map(staffLevelFee)).toEqual([100, 200, 300, 400, 500]);
  });

  it('config marketplace size and premium cost are positive', () => {
    expect(trainerMarketplaceConfig.defaultMarketplaceSize).toBeGreaterThan(0);
    expect(trainerMarketplaceConfig.premiumRefreshCost).toBeGreaterThan(0);
  });
});
