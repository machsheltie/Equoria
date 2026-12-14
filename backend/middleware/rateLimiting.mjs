/**
 * Public compatibility surface for rate limiting.
 *
 * New production consumers should import lifecycle, factory, or catalog owners
 * directly. These explicit named exports preserve the existing import contract
 * for tests and integrations without hiding ownership behind a star export.
 */

import {
  getRedisRateLimiterDependencies,
  getRateLimitingHealth,
  getRedisClient,
  isRedisConnected,
  closeRedis,
  rateLimitRequiresRedis,
  redisIntentionallyDisabled,
  shouldFailStartupWithoutRedis,
} from './rateLimiting/redisLifecycle.mjs';
import {
  _alertTimestamps,
  emitDegradationAlert,
  shouldFailClosed,
  createRateLimiter as createRateLimiterWithDependencies,
} from './rateLimiting/rateLimiterFactory.mjs';
import {
  adminRateLimiter,
  authRateLimiter,
  breedingRateLimiter,
  competitionRateLimiter,
  financialRateLimiter,
  foalRateLimiter,
  mutationRateLimitMaxByEnv,
  mutationRateLimiter,
  profileRateLimiter,
  queryRateLimiter,
  trainingRateLimiter,
} from './rateLimiting/rateLimiterCatalog.mjs';

export {
  _alertTimestamps,
  adminRateLimiter,
  authRateLimiter,
  breedingRateLimiter,
  closeRedis,
  competitionRateLimiter,
  emitDegradationAlert,
  financialRateLimiter,
  foalRateLimiter,
  getRateLimitingHealth,
  getRedisClient,
  isRedisConnected,
  mutationRateLimitMaxByEnv,
  mutationRateLimiter,
  profileRateLimiter,
  queryRateLimiter,
  rateLimitRequiresRedis,
  redisIntentionallyDisabled,
  shouldFailClosed,
  shouldFailStartupWithoutRedis,
  trainingRateLimiter,
};

/**
 * Backward-compatible factory entry point. The implementation remains pure
 * with respect to lifecycle state; this adapter injects production state for
 * callers that still import the historical facade.
 */
export function createRateLimiter(options = {}) {
  return createRateLimiterWithDependencies(options, getRedisRateLimiterDependencies());
}
