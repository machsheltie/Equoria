/**
 * featureFlagService tests (Equoria-rr7)
 *
 * Pure in-memory service — no DB calls, no mocks needed.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { isFeatureEnabled, getAllFlags, getEvaluationStats } from '../modules/admin/index.mjs';
import {
  getFeatureVariant,
  resetEvaluationStats,
  overrideFlag,
  clearOverrides,
} from '../modules/admin/services/featureFlagService.mjs';

let originalEnv;

beforeEach(() => {
  originalEnv = { ...process.env };
  resetEvaluationStats();
  clearOverrides();
});

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, originalEnv);
  resetEvaluationStats();
  clearOverrides();
});

describe('isFeatureEnabled', () => {
  it('returns false when flag is not set and has no default', async () => {
    const result = await isFeatureEnabled('FF_NONEXISTENT_FLAG_XYZ');
    expect(result).toBe(false);
  });

  it('returns true when env var is set to "true"', async () => {
    process.env.FF_AUTH_PASSWORDLESS_LOGIN = 'true';
    const result = await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');
    expect(result).toBe(true);
  });

  it('returns false when env var is set to "false"', async () => {
    process.env.FF_BREEDING_EPIGENETICS = 'false';
    const result = await isFeatureEnabled('FF_BREEDING_EPIGENETICS');
    expect(result).toBe(false);
  });

  it('returns true when default value is true and env var is not set', async () => {
    delete process.env.FF_BREEDING_EPIGENETICS;
    const result = await isFeatureEnabled('FF_BREEDING_EPIGENETICS');
    expect(result).toBe(true);
  });

  it('returns false when default value is false and env var is not set', async () => {
    delete process.env.FF_AUTH_PASSWORDLESS_LOGIN;
    const result = await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');
    expect(result).toBe(false);
  });

  it('is deterministic per userId for percentage flags', async () => {
    // Set a percentage flag at 50%
    process.env.FF_PERFORMANCE_REDIS_CACHE = '50';
    const userId = 'user-abc-123';
    const r1 = await isFeatureEnabled('FF_PERFORMANCE_REDIS_CACHE', { userId });
    const r2 = await isFeatureEnabled('FF_PERFORMANCE_REDIS_CACHE', { userId });
    expect(r1).toBe(r2); // same user always gets same result
  });

  it('returns false gracefully for errors (no throw)', async () => {
    // Simulate no definition + no env var — should return false, not throw
    const result = await isFeatureEnabled('FF_TOTALLY_FAKE_FLAG_99');
    expect(typeof result).toBe('boolean');
  });
});

describe('getFeatureVariant', () => {
  it('returns default when flag is not set', async () => {
    const variant = await getFeatureVariant('FF_NONEXISTENT', 'control');
    expect(variant).toBe('control');
  });

  it('returns the string value when env var is a string', async () => {
    process.env.FF_LANDING_PAGE_VARIANT = 'variantA';
    const variant = await getFeatureVariant('FF_LANDING_PAGE_VARIANT', 'control');
    expect(variant).toBe('variantA');
  });

  it('returns default when raw value is boolean (not a string)', async () => {
    process.env.FF_AUTH_PASSWORDLESS_LOGIN = 'true';
    const variant = await getFeatureVariant('FF_AUTH_PASSWORDLESS_LOGIN', 'default');
    expect(variant).toBe('default');
  });
});

describe('getEvaluationStats', () => {
  it('starts empty after resetEvaluationStats', () => {
    resetEvaluationStats();
    const stats = getEvaluationStats();
    expect(Object.keys(stats)).toHaveLength(0);
  });

  it('tracks enabled counts', async () => {
    process.env.FF_AUTH_PASSWORDLESS_LOGIN = 'true';
    await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');
    await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');

    const stats = getEvaluationStats();
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN).toBeDefined();
    // Each check counts exactly once (Equoria-6lqe9: the old double count made this disabled:2)
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.enabled).toBe(2);
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.total).toBeGreaterThanOrEqual(2);
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.enabledRate).toBeGreaterThan(0);
  });

  it('tracks disabled evaluations', async () => {
    delete process.env.FF_AUTH_PASSWORDLESS_LOGIN;
    await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');

    const stats = getEvaluationStats();
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.disabled).toBeGreaterThanOrEqual(1);
  });
});

describe('getAllFlags', () => {
  it('returns an object with flag names as keys', async () => {
    const flags = await getAllFlags();
    expect(typeof flags).toBe('object');
    expect(Object.keys(flags).length).toBeGreaterThan(0);
  });

  it('all returned values are boolean or string', async () => {
    const flags = await getAllFlags();
    for (const value of Object.values(flags)) {
      expect(['boolean', 'string']).toContain(typeof value);
    }
  });
});

describe('overrideFlag and clearOverrides', () => {
  it('overrideFlag does not throw', () => {
    expect(() => overrideFlag('FF_AUTH_SOCIAL_LOGIN', true)).not.toThrow();
  });

  it('clearOverrides does not throw', () => {
    overrideFlag('FF_AUTH_SOCIAL_LOGIN', true);
    expect(() => clearOverrides()).not.toThrow();
  });

  it('a runtime override changes what isFeatureEnabled returns, and clearing it restores the default', async () => {
    delete process.env.FF_AUTH_SOCIAL_LOGIN;
    expect(await isFeatureEnabled('FF_AUTH_SOCIAL_LOGIN')).toBe(false);

    overrideFlag('FF_AUTH_SOCIAL_LOGIN', true);
    expect(await isFeatureEnabled('FF_AUTH_SOCIAL_LOGIN')).toBe(true);

    clearOverrides();
    expect(await isFeatureEnabled('FF_AUTH_SOCIAL_LOGIN')).toBe(false);
  });

  it('a runtime override beats the environment value', async () => {
    process.env.FF_AUTH_SOCIAL_LOGIN = 'true';
    overrideFlag('FF_AUTH_SOCIAL_LOGIN', false);
    expect(await isFeatureEnabled('FF_AUTH_SOCIAL_LOGIN')).toBe(false);
  });
});

describe('evaluation counting: one check counts once', () => {
  it('two enabled checks count as two enabled and zero disabled', async () => {
    process.env.FF_AUTH_PASSWORDLESS_LOGIN = 'true';
    await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');
    await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');

    const stats = getEvaluationStats();
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.enabled).toBe(2);
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.disabled).toBe(0);
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.total).toBe(2);
  });

  it('one disabled check counts as exactly one disabled evaluation', async () => {
    delete process.env.FF_AUTH_PASSWORDLESS_LOGIN;
    await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');

    const stats = getEvaluationStats();
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.disabled).toBe(1);
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.enabled).toBe(0);
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.total).toBe(1);
  });
});

// ── featureFlagService — uncovered branches (Equoria-jkht) ────────────────────
// userList type branches: userId match, email match, no match.
// Default truthy string path: string-type flag with truthy default value.

describe('featureFlagService — userList and default truthy branches (Equoria-jkht)', () => {
  beforeEach(() => {
    resetEvaluationStats();
    clearOverrides();
  });

  afterEach(() => {
    delete process.env.FF_BETA_FEATURES;
    resetEvaluationStats();
    clearOverrides();
  });

  it('userList: returns true when context.userId is in whitelist', async () => {
    process.env.FF_BETA_FEATURES = 'user-123,user-456';
    const result = await isFeatureEnabled('FF_BETA_FEATURES', { userId: 'user-123' });
    expect(result).toBe(true);
  });

  it('userList: returns true when context.email is in whitelist', async () => {
    process.env.FF_BETA_FEATURES = 'admin@test.com,tester@test.com';
    const result = await isFeatureEnabled('FF_BETA_FEATURES', { email: 'tester@test.com' });
    expect(result).toBe(true);
  });

  it('userList: returns false when neither userId nor email matches whitelist', async () => {
    process.env.FF_BETA_FEATURES = 'user-999';
    const result = await isFeatureEnabled('FF_BETA_FEATURES', { userId: 'user-000', email: 'other@test.com' });
    expect(result).toBe(false);
  });

  it('Default truthy path: string-type flag with truthy default returns true', async () => {
    // FF_AB_LANDING_PAGE has type string and defaultValue 'control' (truthy string)
    // isFeatureEnabled falls through to Boolean(rawValue) → true
    delete process.env.FF_AB_LANDING_PAGE;
    const result = await isFeatureEnabled('FF_AB_LANDING_PAGE');
    expect(result).toBe(true);
  });

  it('getEvaluationStats includes enabledRate=0 for flag never enabled', async () => {
    delete process.env.FF_AUTH_PASSWORDLESS_LOGIN;
    await isFeatureEnabled('FF_AUTH_PASSWORDLESS_LOGIN');
    const stats = getEvaluationStats();
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.enabled).toBe(0);
    expect(stats.FF_AUTH_PASSWORDLESS_LOGIN.enabledRate).toBe(0);
  });

  it('percentage path with real userId covers context.userId || "anonymous" left side (Equoria-rr7)', async () => {
    // FF_BREEDING_NEW_UI is percentage type — calling with real userId triggers line 114 left branch
    process.env.FF_BREEDING_NEW_UI = '100';
    const result = await isFeatureEnabled('FF_BREEDING_NEW_UI', { userId: 'user-real-id-rr7' });
    expect(typeof result).toBe('boolean');
    // bucket for this user must be < 100 → true
    expect(result).toBe(true);
  });
});
