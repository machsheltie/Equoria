/**
 * Generic rate-limiter factory.
 *
 * Counters live in express-rate-limit's in-memory store, per process.
 */

import rateLimit from 'express-rate-limit';

import logger from '../../utils/logger.mjs';
import { applyE2eRateLimitOverride } from '../e2eRateLimitOverride.mjs';

/** Create a rate-limit middleware backed by the in-memory store. */
export function createRateLimiter(options = {}) {
  const {
    windowMs = 15 * 60 * 1000,
    max = 100,
    message = 'Too many requests, please try again later',
    skipSuccessfulRequests = false,
    skipFailedRequests = false,
    keyPrefix = 'rl',
    useEnvOverride = true,
  } = options;

  if (windowMs <= 0 || max <= 0) {
    throw new Error('windowMs and max must be positive numbers');
  }

  const isTestEnv = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined;
  const getEffectiveWindowMs = () =>
    isTestEnv && useEnvOverride
      ? parseInt(process.env.TEST_RATE_LIMIT_WINDOW_MS || `${windowMs}`, 10)
      : windowMs;
  const getEffectiveMax = () =>
    isTestEnv && useEnvOverride
      ? parseInt(process.env.TEST_RATE_LIMIT_MAX_REQUESTS || `${max}`, 10)
      : applyE2eRateLimitOverride(max);

  const limiter = rateLimit({
    windowMs: getEffectiveWindowMs(),
    max: () => {
      const effectiveMax = getEffectiveMax();
      logger.debug(`[RateLimit:${keyPrefix}] Current max limit: ${effectiveMax}`);
      return effectiveMax;
    },
    message: { success: false, message },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    skipFailedRequests,
    keyGenerator: req => {
      const key = req.user?.id ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`;
      logger.debug(`[RateLimit:${keyPrefix}] Key generated: ${key}`);
      return key;
    },
    handler: (req, res) => {
      const identifier = req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`;
      const effectiveMax = getEffectiveMax();
      const effectiveWindowMs = getEffectiveWindowMs();
      const retryAfter = Math.max(1, Math.ceil(effectiveWindowMs / 1000));

      logger.warn(`[RateLimit:${keyPrefix}] Limit exceeded`, {
        identifier,
        path: req.path,
        method: req.method,
        max: effectiveMax,
        windowMs: effectiveWindowMs,
        retryAfter,
      });

      res.status(429).json({
        success: false,
        status: 'error',
        message,
        retryAfter,
        limit: effectiveMax,
        window: retryAfter,
      });
    },
  });

  return limiter;
}
