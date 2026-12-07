/**
 * Groom Marketplace System Tests
 * Tests for the groom marketplace generation and management system
 *
 * Test Coverage:
 * - Random groom generation
 * - Rookie-only offers
 * - Marketplace refresh mechanics
 * - Pricing calculations
 * - Bio generation
 */

import { describe, it, expect } from '@jest/globals';
import {
  generateRandomGroom,
  generateMarketplace,
  needsRefresh,
  getRefreshCost,
  marketplaceConfig,
} from '../services/groomMarketplace.mjs';

describe('🏪 Groom Marketplace System', () => {
  describe('Random Groom Generation', () => {
    it('should generate a valid groom with all required properties', () => {
      const groom = generateRandomGroom();

      // Check all required properties exist
      expect(groom).toHaveProperty('firstName');
      expect(groom).toHaveProperty('lastName');
      expect(groom).not.toHaveProperty('specialty');
      expect(groom).not.toHaveProperty('skillLevel');
      expect(groom).toHaveProperty('personality');
      expect(groom).toHaveProperty('experience');
      expect(groom).toHaveProperty('sessionRate');
      expect(groom).toHaveProperty('bio');
      expect(groom).toHaveProperty('availability');
      expect(groom).toHaveProperty('marketplaceId');

      // Check property types
      expect(typeof groom.firstName).toBe('string');
      expect(typeof groom.lastName).toBe('string');
      expect(typeof groom.personality).toBe('string');
      expect(typeof groom.experience).toBe('number');
      expect(typeof groom.sessionRate).toBe('number');
      expect(typeof groom.bio).toBe('string');
      expect(typeof groom.availability).toBe('boolean');
      expect(typeof groom.marketplaceId).toBe('string');

      // Check valid values
      expect(['gentle', 'energetic', 'patient', 'strict']).toContain(groom.personality);
      expect(groom.experience).toBeGreaterThanOrEqual(1);
      expect(groom.experience).toBeLessThanOrEqual(20);
      expect(groom.sessionRate).toBeGreaterThan(0);
      expect(groom.availability).toBe(true);
      expect(groom.marketplaceId).toMatch(/^mkt-[a-f0-9-]+$/);
    });

    it('should generate one or two years of experience', () => {
      // Generate multiple grooms to test ranges
      for (let i = 0; i < 50; i++) {
        const groom = generateRandomGroom();

        expect(groom.experience).toBeGreaterThanOrEqual(1);
        expect(groom.experience).toBeLessThanOrEqual(2);
      }
    });

    it('quotes the Rookie weekly fee', () => {
      expect(generateRandomGroom()).toMatchObject({ starLevel: 'rookie', weeklyFee: 100 });
    });

    it('should generate unique marketplace IDs', () => {
      const ids = new Set();

      for (let i = 0; i < 100; i++) {
        const groom = generateRandomGroom();
        expect(ids.has(groom.marketplaceId)).toBe(false);
        ids.add(groom.marketplaceId);
      }
    });

    it("should generate meaningful bios that include the groom's name", () => {
      const groom = generateRandomGroom();

      expect(groom.bio).toContain(groom.firstName);
      expect(groom.bio.length).toBeGreaterThan(50); // Reasonable bio length
    });
  });

  describe('Marketplace Generation', () => {
    it('should generate marketplace with default size', () => {
      const marketplace = generateMarketplace();

      expect(Array.isArray(marketplace)).toBe(true);
      expect(marketplace.length).toBe(marketplaceConfig.defaultMarketplaceSize);

      // All grooms should be valid
      marketplace.forEach(groom => {
        expect(groom).toHaveProperty('firstName');
        expect(groom).not.toHaveProperty('skillLevel');
        expect(groom).toHaveProperty('sessionRate');
      });
    });

    it('should generate marketplace with custom size', () => {
      const customSize = 8;
      const marketplace = generateMarketplace(customSize);

      expect(marketplace.length).toBe(customSize);
    });

    it('every game-generated offer is Rookie', () => {
      expect(new Set(generateMarketplace(1000).map(groom => groom.starLevel))).toEqual(new Set(['rookie']));
    });
  });

  describe('Refresh Mechanics', () => {
    it('should need refresh when no last refresh provided', () => {
      expect(needsRefresh(null)).toBe(true);
      expect(needsRefresh(undefined)).toBe(true);
    });

    it('should need refresh when enough time has passed', () => {
      const oldDate = new Date();
      oldDate.setHours(oldDate.getHours() - (marketplaceConfig.refreshIntervalHours + 1));

      expect(needsRefresh(oldDate)).toBe(true);
    });

    it('should not need refresh when not enough time has passed', () => {
      const recentDate = new Date();
      // In test environment, refresh interval is 0.0001 hours, so use a very recent time
      recentDate.setMilliseconds(recentDate.getMilliseconds() - 1); // 1 millisecond ago

      expect(needsRefresh(recentDate)).toBe(false);
    });

    it('should calculate correct refresh cost', () => {
      // Free refresh when needed
      const oldDate = new Date();
      oldDate.setHours(oldDate.getHours() - (marketplaceConfig.refreshIntervalHours + 1));
      expect(getRefreshCost(oldDate)).toBe(0);

      // Paid refresh when not needed
      const recentDate = new Date();
      // In test environment, use a very recent time that doesn't need refresh
      recentDate.setMilliseconds(recentDate.getMilliseconds() - 1);
      expect(getRefreshCost(recentDate)).toBe(marketplaceConfig.premiumRefreshCost);

      // Free refresh when no last refresh
      expect(getRefreshCost(null)).toBe(0);
    });
  });

  describe('Configuration Validation', () => {
    it('should have valid marketplace configuration', () => {
      // Check required config properties
      expect(marketplaceConfig).toHaveProperty('defaultMarketplaceSize');
      expect(marketplaceConfig).toHaveProperty('refreshIntervalHours');
      expect(marketplaceConfig).toHaveProperty('premiumRefreshCost');
    });
  });
});
