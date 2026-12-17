/**
 * Authentication Rate Limiter Middleware
 *
 * Re-exports the in-memory auth rate limiter from rateLimiting/rateLimiterCatalog.mjs
 * for backward compatibility with existing imports. Counters are per process.
 *
 * Configuration (verified Equoria-f5r1, 2026-05-15):
 * - 200 failed attempts per 15 minutes per IP/user (see authRateLimiter in rateLimiting.mjs)
 * - skipSuccessfulRequests: true — only failed logins count toward the cap
 * - Rate limit headers in all responses (RFC standard)
 * - Per-user rate limiting for authenticated requests
 * - IP-based rate limiting for unauthenticated requests
 *
 * @see backend/middleware/rateLimiting/rateLimiterCatalog.mjs for implementation details
 */

import { authRateLimiter } from './rateLimiting/rateLimiterCatalog.mjs';
import logger from '../utils/logger.mjs';

/**
 * In-memory authentication rate limiter
 * Prevents brute force attacks
 */
export { authRateLimiter };

/**
 * Legacy function: Create authentication rate limiter
 * Returns the shared authRateLimiter
 *
 * @deprecated Use authRateLimiter directly from rateLimiting.mjs
 * @param {Object} options - Configuration options (ignored)
 * @returns {Function} Rate limiter middleware
 */
export function createAuthRateLimiter(_options = {}) {
  logger.warn('[AuthRateLimiter] createAuthRateLimiter() is deprecated, using the shared limiter');
  return authRateLimiter;
}

/**
 * Legacy function: Reset rate limit for specific IP
 * Counters expire on their own; there is nothing to reset
 *
 * @deprecated Not needed (counters expire automatically)
 * @param {string} ip - IP address to reset
 */
export function resetAuthRateLimit(ip) {
  logger.warn('[AuthRateLimiter] resetAuthRateLimit() is deprecated', { ip });
  // Counters auto-expire, no manual reset needed
}

/**
 * Legacy function: Reset all rate limits
 * Counters expire naturally
 *
 * @deprecated Not needed (counters expire automatically)
 */
export function resetAllAuthRateLimits() {
  logger.warn('[AuthRateLimiter] resetAllAuthRateLimits() is deprecated');
  // Counters auto-expire, no manual reset needed
}

/**
 * Legacy function: Get store instance
 *
 * @deprecated The store is internal to express-rate-limit
 * @returns {null} Always returns null
 */
export function getAuthRateLimitStore() {
  logger.warn('[AuthRateLimiter] getAuthRateLimitStore() is deprecated');
  return null;
}

// Default export for backward compatibility
export default authRateLimiter;
