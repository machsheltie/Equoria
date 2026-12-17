/**
 * Training Rate Limiter Middleware
 *
 * Re-exports the in-memory training rate limiter from rateLimiting/rateLimiterCatalog.mjs
 * for backward compatibility with existing imports. Counters are per process.
 *
 * Configuration:
 * - 20 training actions per minute per user
 * - Only counts failed training attempts (skipSuccessfulRequests: true)
 * - Per-user rate limiting (not per-IP)
 * - Normal gameplay: 1 training every 3 seconds = 20 per minute
 *
 * @see backend/middleware/rateLimiting/rateLimiterCatalog.mjs for implementation details
 */

import { trainingRateLimiter } from './rateLimiting/rateLimiterCatalog.mjs';

/**
 * In-memory training rate limiter
 * Prevents training spam while allowing normal gameplay
 */
export { trainingRateLimiter };

// Default export for backward compatibility
// Many routes use: import trainingLimiter from './middleware/trainingRateLimit.mjs'
export const trainingLimiter = trainingRateLimiter;

export default trainingRateLimiter;
