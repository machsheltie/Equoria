/**
 * Generic rate-limiter factory.
 *
 * Redis lifecycle is injected by callers. Importing this module only loads
 * express-rate-limit policy and never constructs a Redis client.
 */

import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';

import logger from '../../utils/logger.mjs';
import { applyE2eRateLimitOverride } from '../e2eRateLimitOverride.mjs';

/** Alert throttle map retained as a white-box test seam. */
export const _alertTimestamps = new Map();

const alertThrottleMs = 60 * 1000;

/** Return true only for the exact fail-closed outage combination. */
export function shouldFailClosed({ failClosed, redisExpected, redisConnected }) {
  return failClosed === true && redisExpected === true && redisConnected === false;
}

/** Emit at most one degradation alert per limiter per minute. */
export function emitDegradationAlert(keyPrefix) {
  const now = Date.now();
  const last = _alertTimestamps.get(keyPrefix);
  if (last !== undefined && now - last < alertThrottleMs) {
    return;
  }

  _alertTimestamps.set(keyPrefix, now);
  logger.error(
    `[RateLimit:${keyPrefix}] DEGRADATION: Redis expected but not connected — fail-closed limiter is rejecting requests with 503`,
    {
      keyPrefix,
      throttleWindowMs: alertThrottleMs,
      alertType: 'redisDegradationFailClosed',
    },
  );
}

function createRedisStore({ redisClient, keyPrefix }) {
  return new RedisStore({
    sendCommand: (...args) => redisClient.sendCommand(args),
    prefix: `${keyPrefix}:`,
  });
}

/**
 * Create a rate-limit middleware with injected Redis state.
 *
 * `dependencies` is intentionally separate from policy options: lifecycle
 * code supplies the current client and health predicates, while tests and
 * other callers can supply an isolated store/health implementation without
 * importing or initializing the Redis lifecycle.
 */
export function createRateLimiter(options = {}, dependencies = {}) {
  const {
    redisClient = null,
    redisCircuitBreaker = null,
    isRedisConnected: redisConnectedFn = () => false,
    redisExpected: redisExpectedFn = () => true,
    createStore = createRedisStore,
  } = dependencies;
  const {
    windowMs = 15 * 60 * 1000,
    max = 100,
    message = 'Too many requests, please try again later',
    skipSuccessfulRequests = false,
    skipFailedRequests = false,
    keyPrefix = 'rl',
    useEnvOverride = true,
    failClosed = false,
    _redisExpectedFn = redisExpectedFn,
    _redisConnectedFn = redisConnectedFn,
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

  const connected = redisConnectedFn();
  let store;
  if (redisClient && connected) {
    logger.debug(`[RateLimit:${keyPrefix}] Using Redis store for distributed rate limiting`);
    store = createStore({ redisClient, keyPrefix });
  } else {
    if (redisCircuitBreaker?.isCircuitOpen()) {
      logger.warn(
        `[RateLimit:${keyPrefix}] Circuit OPEN - falling back to in-memory rate limiting (per-process)`,
      );
    } else if (!redisClient) {
      logger.info(
        `[RateLimit:${keyPrefix}] Redis not connected - using in-memory rate limiting (per-process)`,
      );
    } else {
      logger.debug(`[RateLimit:${keyPrefix}] Using in-memory rate limiting (per-process)`);
    }
  }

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
    store,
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

  if (!failClosed) {
    return limiter;
  }

  return (req, res, next) => {
    const redisExpected = _redisExpectedFn();
    const redisConnected = _redisConnectedFn();

    if (shouldFailClosed({ failClosed: true, redisExpected, redisConnected })) {
      try {
        emitDegradationAlert(keyPrefix);
      } catch {
        // Alerting is best effort; the fail-closed 503 is unconditional.
      }

      return res.status(503).json({
        success: false,
        message: 'Service temporarily unavailable, please retry shortly',
      });
    }

    return limiter(req, res, next);
  };
}
