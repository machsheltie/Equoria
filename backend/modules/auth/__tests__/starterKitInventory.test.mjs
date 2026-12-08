/**
 * Equoria-oroi — Lock starterKitInventory itemId/name/bonus values.
 *
 * Background: spec-all-purpose-tack.md AC requires that new user registration
 * seeds saddle with itemId='all-purpose-saddle' / name='All Purpose Saddle'
 * and bridle with itemId='all-purpose-bridle' / name='All Purpose Bridle'.
 * No prior test asserted these — a typo or rename would land silently.
 *
 * This is a pure-module-import unit test (no DB), per CLAUDE.md guidance.
 * Real-DB registration integration tests cover the seeding path itself
 * (auth-system-integration.test.mjs); this file locks the constants the
 * seeding path reads.
 */

import { starterKitInventory } from '../controllers/authController.mjs';

describe('starterKitInventory value lock (Equoria-oroi)', () => {
  test('contains exactly two entries (saddle + bridle)', () => {
    expect(starterKitInventory).toHaveLength(2);
    const categories = starterKitInventory.map(item => item.category).sort();
    expect(categories).toEqual(['bridle', 'saddle']);
  });

  test('saddle entry: locked itemId/name/bonus/quantity', () => {
    const saddle = starterKitInventory.find(item => item.category === 'saddle');
    expect(saddle).toBeDefined();
    expect(saddle.itemId).toBe('all-purpose-saddle');
    expect(saddle.name).toBe('All Purpose Saddle');
    // Owner ruling 2026-12-08 (Q-DESK-529 C): the All Purpose Saddle adds nothing in the four driving
    // disciplines. Old contract: '+2 all disciplines' (2026-10-21; +5 before that).
    expect(saddle.bonus).toBe('+2 all disciplines except driving');
    expect(saddle.quantity).toBe(1);
  });

  test('bridle entry: locked itemId/name/bonus/quantity', () => {
    const bridle = starterKitInventory.find(item => item.category === 'bridle');
    expect(bridle).toBeDefined();
    expect(bridle.itemId).toBe('all-purpose-bridle');
    expect(bridle.name).toBe('All Purpose Bridle');
    expect(bridle.bonus).toBe('+2 all disciplines'); // Owner ruling 2026-10-21: all-purpose tack is +2 in every discipline. Old contract: +5.
    expect(bridle.quantity).toBe(1);
  });

  test('all entries have a non-empty id field (used as inventory primary key)', () => {
    for (const item of starterKitInventory) {
      expect(typeof item.id).toBe('string');
      expect(item.id.length).toBeGreaterThan(0);
    }
  });
});
