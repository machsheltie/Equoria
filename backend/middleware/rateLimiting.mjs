/**
 * Public compatibility surface for rate limiting.
 *
 * New production consumers should import the factory or catalog owners
 * directly. These explicit named exports preserve the existing import contract
 * for tests and integrations without hiding ownership behind a star export.
 */

import { createRateLimiter } from './rateLimiting/rateLimiterFactory.mjs';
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
  adminRateLimiter,
  authRateLimiter,
  breedingRateLimiter,
  competitionRateLimiter,
  createRateLimiter,
  financialRateLimiter,
  foalRateLimiter,
  mutationRateLimitMaxByEnv,
  mutationRateLimiter,
  profileRateLimiter,
  queryRateLimiter,
  trainingRateLimiter,
};
