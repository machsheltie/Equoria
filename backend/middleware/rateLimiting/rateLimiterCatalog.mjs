/**
 * Named route limiter catalog.
 *
 * This module owns endpoint policy and values. Generic middleware behavior is
 * implemented by rateLimiterFactory; Redis connection state is supplied by the
 * lifecycle owner after its bounded startup race.
 */

import { getRedisRateLimiterDependencies } from './redisLifecycle.mjs';
import { createRateLimiter } from './rateLimiterFactory.mjs';

const redisDependencies = getRedisRateLimiterDependencies();
const createCatalogLimiter = options => createRateLimiter(options, redisDependencies);

/** Authentication brute-force protection: 200 failed attempts per 15 minutes. */
export const authRateLimiter = createCatalogLimiter({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: 'Too many failed authentication attempts. Please try again in 15 minutes.',
  skipSuccessfulRequests: true,
  keyPrefix: 'rl:auth',
  failClosed: true,
});

/** Training action limiter: failed actions count, successful actions do not. */
export const trainingRateLimiter = createCatalogLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Training limit exceeded. Please wait a moment before training again.',
  skipSuccessfulRequests: true,
  keyPrefix: 'rl:training',
});

/** Query limiter: protects reads while allowing ordinary browsing. */
export const queryRateLimiter = createCatalogLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5000,
  message: 'Query limit exceeded. Please slow down.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:query',
});

/** Profile limiter: higher local-development ceiling avoids polling lockouts. */
export const profileRateLimiter = createCatalogLimiter({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 200 : 300,
  message: 'Too many profile requests. Please slow down.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:profile',
});

/** Mutation limiter used by POST/PUT/DELETE routes. */
export const mutationRateLimitMaxByEnv = {
  beta: 600,
  development: 600,
  production: 600,
};

export const mutationRateLimiter = createCatalogLimiter({
  windowMs: 60 * 1000,
  max: mutationRateLimitMaxByEnv[process.env.NODE_ENV] ?? 600,
  message: 'Too many actions. Please wait a moment.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:mutation',
});

/** Admin operations: 50 requests per five minutes. */
export const adminRateLimiter = createCatalogLimiter({
  windowMs: 5 * 60 * 1000,
  max: 50,
  message: 'Admin rate limit exceeded.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:admin',
});

/** Foal development actions: 300 actions per minute. */
export const foalRateLimiter = createCatalogLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'Foal action limit exceeded. Please wait a moment.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:foal',
});

/** Breeding mutations fail closed when expected Redis is unavailable. */
export const breedingRateLimiter = createCatalogLimiter({
  windowMs: 5 * 60 * 1000,
  max: 300,
  message: 'Breeding limit exceeded. Please wait before starting another breeding.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:breeding',
  failClosed: true,
});

/** Competition entries fail closed because they move entry-fee economy state. */
export const competitionRateLimiter = createCatalogLimiter({
  windowMs: 5 * 60 * 1000,
  max: 1000,
  message: 'Competition entry limit exceeded.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:competition',
  failClosed: true,
});

/** Financial mutations fail closed to protect the in-game currency ledger. */
export const financialRateLimiter = createCatalogLimiter({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: 'Financial action limit exceeded. Please wait before making more economy actions.',
  skipSuccessfulRequests: false,
  keyPrefix: 'rl:financial',
  failClosed: true,
});
