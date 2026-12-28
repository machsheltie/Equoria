/**
 * groomMarketplace / trainerMarketplace — unit tests (Equoria-rr7)
 *
 * Both files import only `crypto` (no DB). No DB required.
 *
 * Equoria-cs5sh.9: the rider cases went with the private rider offers (Q-DESK-873 B,
 * owner ruling 2026-12-18: riders are one shared pool). New riders are covered by
 * modules/riders/__tests__/riderPool*.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import {
  marketplaceConfig,
  generateRandomGroom,
  generateMarketplace,
  needsRefresh,
  getRefreshCost,
} from '../modules/grooms/services/groomMarketplace.mjs';
import {
  trainerMarketplaceConfig,
  generateRandomTrainer,
  generateTrainerMarketplace,
  trainerMarketplaceNeedsRefresh,
  getTrainerRefreshCost,
} from '../modules/trainers/services/trainerMarketplace.mjs';
import { staffLevelFee } from '../constants/staffLevels.mjs';

// ---------------------------------------------------------------------------
// marketplaceConfig (groom)
// ---------------------------------------------------------------------------
describe('marketplaceConfig', () => {
  it('has defaultMarketplaceSize of 12', () => {
    expect(marketplaceConfig.defaultMarketplaceSize).toBe(12);
  });

  it('has premiumRefreshCost of 100', () => {
    expect(marketplaceConfig.premiumRefreshCost).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// generateRandomGroom
// ---------------------------------------------------------------------------
describe('generateRandomGroom', () => {
  it('returns an object with expected fields', () => {
    const g = generateRandomGroom();
    expect(typeof g.firstName).toBe('string');
    expect(typeof g.lastName).toBe('string');
    expect(g).not.toHaveProperty('specialty');
    expect(g.starLevel).toBe('rookie');
    expect(typeof g.personality).toBe('string');
    expect(typeof g.experience).toBe('number');
    expect(typeof g.sessionRate).toBe('number');
    expect(typeof g.bio).toBe('string');
    expect(g.availability).toBe(true);
    expect(typeof g.marketplaceId).toBe('string');
  });

  it('marketplaceId starts with mkt-', () => {
    const g = generateRandomGroom();
    expect(g.marketplaceId.startsWith('mkt-')).toBe(true);
  });

  it('personality is one of known personalities', () => {
    const valid = new Set(['gentle', 'energetic', 'patient', 'strict']);
    for (let i = 0; i < 20; i++) {
      expect(valid.has(generateRandomGroom().personality)).toBe(true);
    }
  });

  it('Rookie starts with one or two years of experience', () => {
    for (let i = 0; i < 30; i++) {
      const g = generateRandomGroom();
      expect(g.experience).toBeGreaterThanOrEqual(1);
      expect(g.experience).toBeLessThanOrEqual(2);
    }
  });

  it('sessionRate is positive', () => {
    for (let i = 0; i < 10; i++) {
      expect(generateRandomGroom().sessionRate).toBeGreaterThan(0);
    }
  });

  it('bio is a non-empty string', () => {
    const g = generateRandomGroom();
    expect(g.bio.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// generateMarketplace (groom)
// ---------------------------------------------------------------------------
describe('generateMarketplace', () => {
  it('returns array of default size (12)', () => {
    const m = generateMarketplace();
    expect(Array.isArray(m)).toBe(true);
    expect(m).toHaveLength(marketplaceConfig.defaultMarketplaceSize);
  });

  it('returns exact count when size given', () => {
    expect(generateMarketplace(5)).toHaveLength(5);
    expect(generateMarketplace(20)).toHaveLength(20);
  });

  it('returns empty array for size 0', () => {
    expect(generateMarketplace(0)).toHaveLength(0);
  });

  it('each entry is a valid groom object', () => {
    const m = generateMarketplace(3);
    for (const g of m) {
      expect(typeof g.firstName).toBe('string');
      expect(g.starLevel).toBe('rookie');
      expect(g.availability).toBe(true);
    }
  });

  it('all marketplaceIds are unique', () => {
    const m = generateMarketplace(12);
    const ids = m.map(g => g.marketplaceId);
    expect(new Set(ids).size).toBe(12);
  });
});

// ---------------------------------------------------------------------------
// needsRefresh / getRefreshCost (groom)
// ---------------------------------------------------------------------------
describe('needsRefresh (groom)', () => {
  it('returns true when lastRefresh is null', () => {
    expect(needsRefresh(null)).toBe(true);
  });

  it('returns true when lastRefresh is undefined', () => {
    expect(needsRefresh(undefined)).toBe(true);
  });

  it('returns false for a recent lastRefresh', () => {
    const recent = new Date(Date.now() - 30 * 60 * 1000); // 30 min ago
    // In test env refreshIntervalHours is 1 hour
    expect(needsRefresh(recent)).toBe(false);
  });

  it('returns true for lastRefresh older than refreshIntervalHours', () => {
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000); // 25 hours ago
    expect(needsRefresh(old)).toBe(true);
  });
});

describe('getRefreshCost (groom)', () => {
  it('returns 0 when refresh is needed (null lastRefresh)', () => {
    expect(getRefreshCost(null)).toBe(0);
  });

  it('returns premiumRefreshCost when refresh is not needed', () => {
    const recent = new Date(Date.now() - 30 * 60 * 1000);
    expect(getRefreshCost(recent)).toBe(marketplaceConfig.premiumRefreshCost);
  });

  it('returns 0 when lastRefresh is very old', () => {
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
    expect(getRefreshCost(old)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// trainerMarketplaceConfig
// ---------------------------------------------------------------------------
describe('trainerMarketplaceConfig', () => {
  it('has defaultMarketplaceSize', () => {
    expect(typeof trainerMarketplaceConfig.defaultMarketplaceSize).toBe('number');
  });

  // Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2) retired the trainers' skill word.
  // Old contract: skillDistribution (novice/developing/expert) summed to 100. New contract:
  // the star-level odds do.
  it('starLevelDistribution sums to 100', () => {
    expect(trainerMarketplaceConfig).not.toHaveProperty('skillDistribution');
    const sum = Object.values(trainerMarketplaceConfig.starLevelDistribution).reduce((a, b) => a + b, 0);
    expect(sum).toBe(100);
  });

  // Owner ruling 2026-10-21: specialties are an even pick across every competition
  // discipline. Old contract: a 6-discipline percentage spread summing to 100.
  it('SPECIALTIES lists every competition discipline once', () => {
    expect(trainerMarketplaceConfig.SPECIALTIES).toHaveLength(24);
    expect(new Set(trainerMarketplaceConfig.SPECIALTIES).size).toBe(24);
    expect(trainerMarketplaceConfig.SPECIALTIES).toContain('Pleasure Driving');
  });
});

// ---------------------------------------------------------------------------
// generateRandomTrainer
// ---------------------------------------------------------------------------
describe('generateRandomTrainer', () => {
  it('returns object with expected fields', () => {
    const t = generateRandomTrainer();
    expect(typeof t.firstName).toBe('string');
    expect(typeof t.lastName).toBe('string');
    // Old contract: a skill word; Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2) retired the trainers' skill word.
    expect(t).not.toHaveProperty('skillLevel');
    expect(typeof t.starLevel).toBe('string');
    expect(typeof t.personality).toBe('string');
    expect(typeof t.speciality).toBe('string');
    expect(typeof t.sessionRate).toBe('number');
    expect(typeof t.bio).toBe('string');
    expect(t.availability).toBe(true);
  });

  it('marketplaceId starts with mkt-trainer-', () => {
    const t = generateRandomTrainer();
    expect(t.marketplaceId.startsWith('mkt-trainer-')).toBe(true);
  });

  // OLD CONTRACT: a random rate inside a per-skill range. OWNER RULING 2026-10-28
  // (Equoria-nawn5): the price is the star level's (Rookie 100 ... Expert 500).
  it('sessionRate is the star level price', () => {
    for (let i = 0; i < 30; i++) {
      const t = generateRandomTrainer();
      expect(t.sessionRate).toBe(staffLevelFee(t.starLevel));
    }
  });

  // Old contract: skillLevel was one of the skill-distribution words. New contract
  // (Equoria-2yb2b.2): starLevel is one of the star-level distribution's levels.
  it('starLevel is one of known levels', () => {
    const valid = new Set(Object.keys(trainerMarketplaceConfig.starLevelDistribution));
    for (let i = 0; i < 20; i++) {
      expect(valid.has(generateRandomTrainer().starLevel)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// generateTrainerMarketplace
// ---------------------------------------------------------------------------
describe('generateTrainerMarketplace', () => {
  it('returns array of default size', () => {
    const m = generateTrainerMarketplace();
    expect(Array.isArray(m)).toBe(true);
    expect(m).toHaveLength(trainerMarketplaceConfig.defaultMarketplaceSize);
  });

  it('returns exact count when size given', () => {
    expect(generateTrainerMarketplace(4)).toHaveLength(4);
  });

  // Old contract: the starter carried skillLevel 'novice' (and starLevel 'rookie').
  // Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2) retired the trainers' skill word; the starter is a Rookie.
  it('first entry is a starter trainer (rookie)', () => {
    const m = generateTrainerMarketplace(3);
    expect(m[0].starLevel).toBe('rookie');
    expect(m[0]).not.toHaveProperty('skillLevel');
  });

  it('all marketplaceIds are unique', () => {
    const m = generateTrainerMarketplace();
    const ids = m.map(t => t.marketplaceId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ---------------------------------------------------------------------------
// trainerMarketplaceNeedsRefresh / getTrainerRefreshCost
// ---------------------------------------------------------------------------
describe('trainerMarketplaceNeedsRefresh', () => {
  it('returns true for null', () => {
    expect(trainerMarketplaceNeedsRefresh(null)).toBe(true);
  });

  it('returns false for recent timestamp', () => {
    const recent = new Date(Date.now() - 60 * 60 * 1000);
    expect(trainerMarketplaceNeedsRefresh(recent)).toBe(false);
  });

  it('returns true for old timestamp (25 hours)', () => {
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    expect(trainerMarketplaceNeedsRefresh(old)).toBe(true);
  });
});

describe('getTrainerRefreshCost', () => {
  it('returns 0 for null (free refresh needed)', () => {
    expect(getTrainerRefreshCost(null)).toBe(0);
  });

  it('returns premiumRefreshCost for recent timestamp', () => {
    const recent = new Date(Date.now() - 60 * 60 * 1000);
    expect(getTrainerRefreshCost(recent)).toBe(trainerMarketplaceConfig.premiumRefreshCost);
  });

  it('returns 0 for expired timestamp', () => {
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
    expect(getTrainerRefreshCost(old)).toBe(0);
  });
});
