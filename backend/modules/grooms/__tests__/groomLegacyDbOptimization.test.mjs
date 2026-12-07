/**
 * groomLegacyService unit tests (Equoria-rr7 coverage sprint).
 *
 * groomLegacyService: DB fixture (user + groom). (The databaseOptimizationService
 * half went with that dead file, deleted 2026-10-21.)
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import {
  legacyPerks,
  getLegacyPerks,
  checkLegacyEligibility,
  getUserLegacyHistory,
} from '../services/groomLegacyService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

let user;
let groom;
const cleanup = createCleanupTracker();

beforeAll(async () => {
  // Scoped, fail-loud cleanup (Equoria-1ohys): swallowed catch arms are
  // replaced by the tracker so a failed delete fails the suite. FK order —
  // groom before user (Groom.userId is Restrict).
  cleanup.add(() => prisma.groom.delete({ where: { id: groom.id } }), 'groom');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `groomlegacy-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `groomlegacy${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'GroomLegacy',
      lastName: 'Tester',
      money: 1000,
    },
  });

  groom = await prisma.groom.create({
    data: {
      name: `TestFixture-GroomLegacyGroom-${Date.now()}`,
      personality: 'gentle',
      userId: user.id,
    },
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

// ── groomLegacyService ────────────────────────────────────────────────────────

describe('legacyPerks', () => {
  it('contains personality categories', () => {
    expect(typeof legacyPerks).toBe('object');
    expect(Array.isArray(legacyPerks.gentle)).toBe(true);
    expect(legacyPerks.gentle.length).toBeGreaterThan(0);
  });
});

describe('getLegacyPerks', () => {
  it('returns array of perks for gentle personality', () => {
    const result = getLegacyPerks('gentle');
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
    expect(typeof result[0].id).toBe('string');
    // Equoria-car5d.7: nothing applied a perk's effect map, so perks carry none.
    // Old contract: typeof result[0].effect was 'object'.
    expect(result[0]).not.toHaveProperty('effect');
  });

  it('returns empty array for unknown personality', () => {
    const result = getLegacyPerks('unknownPersonality');
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(0);
  });
});

describe('checkLegacyEligibility', () => {
  it('returns groomNotFound for non-existent groom', async () => {
    const result = await checkLegacyEligibility(999999999);
    expect(result.eligible).toBe(false);
    expect(result.reason).toBe('groomNotFound');
  });

  it('returns notRetired for fresh active groom', async () => {
    const result = await checkLegacyEligibility(groom.id);
    expect(result.eligible).toBe(false);
    expect(result.reason).toBe('notRetired');
  });
});

describe('getUserLegacyHistory', () => {
  it('returns empty array for user with no legacy history', async () => {
    const result = await getUserLegacyHistory(user.id);
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(0);
  });
});
