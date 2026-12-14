/**
 * Redis lifecycle for rate limiting.
 *
 * This module owns the connection, readiness state, listeners, startup policy,
 * health snapshot, and graceful shutdown. The limiter factory deliberately does
 * not import this module, so importing policy code cannot open Redis.
 */

import { createClient } from 'redis';

import logger from '../../utils/logger.mjs';
import { createRedisCircuitBreaker } from '../../utils/redisCircuitBreaker.mjs';

let redisClient = null;
let redisCircuitBreaker = null;
let isRedisAvailable = false;

/**
 * Is Redis intentionally disabled? Test/Jest and beta-readiness are
 * Postgres-only profiles; REDIS_DISABLED=true is the explicit operator switch.
 */
export function redisIntentionallyDisabled() {
  const nodeEnv = process.env.NODE_ENV;
  const isTestLike =
    nodeEnv === 'test' || nodeEnv === 'beta-readiness' || process.env.JEST_WORKER_ID !== undefined;
  return isTestLike || process.env.REDIS_DISABLED === 'true';
}

const deployableEnvsForRedis = new Set(['production', 'beta']);

/** Return whether the operator explicitly requires Redis at startup. */
export function rateLimitRequiresRedis() {
  return process.env.RATE_LIMIT_REQUIRE_REDIS === 'true';
}

/**
 * Pure startup decision. Redis is mandatory only for an opted-in deployable
 * process that is not intentionally running without Redis.
 */
export function shouldFailStartupWithoutRedis({
  nodeEnv,
  requireRedis,
  redisConnected,
  redisIntentionallyDisabled: intentionallyDisabled,
}) {
  return (
    requireRedis === true &&
    deployableEnvsForRedis.has(nodeEnv) &&
    intentionallyDisabled === false &&
    redisConnected === false
  );
}

/**
 * Initialize the shared Redis client with automatic reconnection and the
 * circuit breaker used by the health surface.
 */
async function initializeRedis() {
  if (redisIntentionallyDisabled()) {
    logger.info('[rateLimiting] Using in-memory rate limiting for test/disabled Redis environment');
    isRedisAvailable = false;
    redisClient = null;
    return null;
  }

  try {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    const redisPassword = process.env.REDIS_PASSWORD;
    const redisTls = process.env.REDIS_TLS === 'true';

    logger.info('[Redis] Initializing connection...', {
      url: redisUrl.replace(/:[^:]*@/, ':****@'),
      tls: redisTls,
    });

    redisClient = createClient({
      url: redisUrl,
      password: redisPassword || undefined,
      socket: {
        tls: redisTls,
        reconnectStrategy: retries => {
          const delay = Math.min(retries * 50, 500);
          logger.warn(`[Redis] Reconnection attempt ${retries}, waiting ${delay}ms`);
          return delay;
        },
      },
    });

    redisClient.on('error', err => {
      isRedisAvailable = false;
      redisCircuitBreaker = null;
      logger.error('[rateLimiting] Redis connection error:', {
        error: err.message,
        code: err.code,
      });
    });

    redisClient.on('connect', () => {
      logger.info('[rateLimiting] Redis connected successfully');
      isRedisAvailable = true;
    });

    redisClient.on('ready', () => {
      logger.info('[rateLimiting] Redis ready to accept commands');
      isRedisAvailable = true;
    });

    redisClient.on('reconnecting', () => {
      logger.warn('[rateLimiting] Redis reconnecting...');
      isRedisAvailable = false;
      redisCircuitBreaker = null;
    });

    redisClient.on('end', () => {
      logger.warn('[rateLimiting] Redis connection closed');
      isRedisAvailable = false;
      redisCircuitBreaker = null;
    });

    await redisClient.connect();

    redisCircuitBreaker = createRedisCircuitBreaker(redisClient, {
      errorThresholdPercentage: 50,
      resetTimeout: 30000,
      timeout: 3000,
      volumeThreshold: 10,
      halfOpenRequests: 3,
    });

    logger.info('[rateLimiting] Redis circuit breaker initialized for rate limiting');
    return redisClient;
  } catch (error) {
    isRedisAvailable = false;
    redisCircuitBreaker = null;
    logger.error('[rateLimiting] Failed to initialize Redis:', {
      error: error.message,
      stack: error.stack,
    });
    return null;
  }
}

// Wait for a reachable Redis instance before catalog modules construct their
// stores. An unreachable client still receives the bounded legacy fallback.
const redisBootTimeoutMs = parseInt(process.env.REDIS_BOOT_TIMEOUT_MS || '5000', 10);
let redisBootTimeoutHandle;
await Promise.race([
  initializeRedis().catch(error => {
    logger.error('[Redis] Failed to initialize on startup, falling back to in-memory:', error);
  }),
  new Promise(resolve => {
    redisBootTimeoutHandle = setTimeout(() => {
      if (!isRedisAvailable) {
        logger.warn(
          `[Redis] Boot-time connect did not complete within ${redisBootTimeoutMs}ms — limiters will use in-memory fallback`,
        );
      }
      resolve();
    }, redisBootTimeoutMs);
  }),
]).finally(() => clearTimeout(redisBootTimeoutHandle));

if (
  shouldFailStartupWithoutRedis({
    nodeEnv: process.env.NODE_ENV,
    requireRedis: rateLimitRequiresRedis(),
    redisConnected: isRedisConnected(),
    redisIntentionallyDisabled: redisIntentionallyDisabled(),
  })
) {
  const fatalMsg =
    '[rateLimiting] FATAL: RATE_LIMIT_REQUIRE_REDIS=true but Redis is unreachable ' +
    `in ${process.env.NODE_ENV}. Refusing to start with in-memory rate limiting — ` +
    'in a multi-node deployment that would silently disable distributed rate ' +
    'limiting (including auth brute-force protection) cluster-wide. ' +
    'Fix REDIS_URL / Redis availability, or unset RATE_LIMIT_REQUIRE_REDIS to ' +
    'accept per-process in-memory fallback.';
  logger.error(fatalMsg);
  throw new Error(fatalMsg);
}

/** True when Redis is connected, available, and its circuit is closed. */
export function isRedisConnected() {
  const basicCheck = isRedisAvailable && redisClient && redisClient.isOpen;
  if (!basicCheck) {
    return false;
  }

  if (redisCircuitBreaker?.isCircuitOpen()) {
    logger.debug('[rateLimiting] Redis circuit is OPEN, falling back to in-memory rate limiting');
    return false;
  }

  return true;
}

/** Return the shared Redis client, if one was constructed. */
export function getRedisClient() {
  return redisClient;
}

/** Close the shared Redis connection during graceful shutdown. */
export async function closeRedis() {
  if (redisClient) {
    try {
      await redisClient.quit();
      logger.info('[rateLimiting] Redis connection closed gracefully');
    } catch (error) {
      logger.error('[rateLimiting] Error closing connection:', error);
    }
  }
}

/** Return the public health snapshot used by /health and /ready. */
export function getRateLimitingHealth() {
  const health = {
    redisAvailable: isRedisAvailable,
    redisConnected: redisClient && redisClient.isOpen,
    usingDistributedLimiting: isRedisConnected(),
    timestamp: new Date().toISOString(),
  };

  if (redisCircuitBreaker) {
    const circuitHealth = redisCircuitBreaker.getHealthStatus();
    health.circuitBreaker = {
      status: circuitHealth.status,
      circuitState: circuitHealth.circuitState,
      metrics: circuitHealth.metrics,
      lastStateChange: circuitHealth.circuitHistory?.lastStateChange,
    };

    if (circuitHealth.circuitState === 'open') {
      health.status = 'degraded';
      health.message = 'Rate limiting degraded - using in-memory fallback (per-process)';
    } else if (circuitHealth.circuitState === 'halfOpen') {
      health.status = 'recovering';
      health.message = 'Rate limiting recovering - testing Redis connection';
    } else {
      health.status = 'healthy';
      health.message = 'Rate limiting healthy - using distributed Redis store';
    }
  } else {
    health.circuitBreaker = null;
    health.status = redisClient ? 'healthy' : 'degraded';
    health.message = redisClient
      ? 'Rate limiting healthy - using distributed Redis store'
      : 'Rate limiting degraded - Redis not connected, using in-memory fallback';
  }

  return health;
}

/**
 * Dependencies injected into the pure limiter factory. The object snapshots
 * the client/store choice after startup while the predicates remain live.
 */
export function getRedisRateLimiterDependencies() {
  return {
    redisClient,
    redisCircuitBreaker,
    isRedisConnected,
    redisExpected: () => !redisIntentionallyDisabled(),
  };
}
