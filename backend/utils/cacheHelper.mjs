/**
 * 🚀 Cache Helper Utilities
 *
 * Generic caching utilities for controller-level query caching
 * Features:
 * - Easy-to-use getCachedQuery() for controllers
 * - Automatic cache key generation
 * - Cache invalidation patterns
 * - Cache statistics tracking
 * - In-memory, per-process storage (bounded, TTL-expiring)
 *
 * Usage in controllers:
 * ```javascript
 * import { getCachedQuery, invalidateCache } from '../utils/cacheHelper.mjs';
 *
 * const horses = await getCachedQuery(
 *   'horses:forSale:page1',
 *   () => prisma.horse.findMany({ where: { forSale: true } }),
 *   120 // 2min TTL
 * );
 * ```
 */

import logger from './logger.mjs';

// In-memory cache (per process)
const localCache = new Map();
const localCacheMaxItems = 1000;

// Cache statistics
export const cacheStats = {
  hits: 0,
  misses: 0,
  errors: 0,
  invalidations: 0,
  totalKeys: 0,
  lastUpdate: new Date(),
  localHits: 0,
  localMisses: 0,
};

/**
 * Generate standardized cache key from components
 * @param {...string} components - Key components (e.g., 'horses', 'forSale', 'page1')
 * @returns {string} Cache key (e.g., 'horses:forSale:page1')
 */
export function generateCacheKey(...components) {
  return components
    .filter(c => c !== null && c !== undefined)
    .map(c => String(c).replace(/[:\s]/g, '_'))
    .join(':');
}

/**
 * Get cached query result or execute query and cache it
 * Results are held in the in-memory cache until their TTL expires
 *
 * @param {string} cacheKey - Cache key
 * @param {Function} queryFn - Async function that executes the query
 * @param {number} ttl - Time to live in seconds (default: 60)
 * @returns {Promise<any>} Query result (from cache or fresh)
 */
export async function getCachedQuery(cacheKey, queryFn, ttl = 60) {
  const localItem = localCache.get(cacheKey);
  if (localItem) {
    const now = Date.now();
    if (localItem.expires > now) {
      cacheStats.localHits++;
      cacheStats.lastUpdate = new Date();
      logger.debug(`[cacheHelper] Local Cache HIT: ${cacheKey}`);
      return localItem.data;
    } else {
      localCache.delete(cacheKey); // Expired
    }
  } else {
    cacheStats.localMisses++;
  }

  const result = await queryFn();

  // Cache the result
  if (result !== undefined && result !== null) {
    // Enforce size limit
    if (localCache.size >= localCacheMaxItems) {
      // Simple eviction: delete first item (FIFO-ish since Maps preserve insertion order)
      const firstKey = localCache.keys().next().value;
      localCache.delete(firstKey);
    }

    localCache.set(cacheKey, {
      data: result,
      expires: Date.now() + ttl * 1000,
    });
  }

  return result;
}

/**
 * Invalidate cache by exact key
 * @param {string} cacheKey - Cache key to invalidate
 * @returns {Promise<number>} Number of keys deleted
 */
export async function invalidateCache(cacheKey) {
  let deletedCount = 0;

  // Invalidate local
  if (localCache.delete(cacheKey)) {
    deletedCount++;
  }

  if (deletedCount > 0) {
    cacheStats.invalidations++;
  }

  return deletedCount;
}

/**
 * Invalidate cache by pattern
 * Note: Pattern matching on Map is O(N), so use sparingly
 * @param {string} pattern - Key pattern with wildcards (e.g., 'horses:*')
 * @returns {Promise<number>} Number of keys deleted
 */
export async function invalidateCachePattern(pattern) {
  let deletedCount = 0;

  // Convert pattern 'horses:*' to Regex '^horses:.*'
  const regex = new RegExp(`^${pattern.replace(/\*/g, '.*')}$`);

  for (const key of localCache.keys()) {
    if (regex.test(key)) {
      localCache.delete(key);
      deletedCount++;
    }
  }

  if (deletedCount > 0) {
    cacheStats.invalidations += deletedCount;
  }

  return deletedCount;
}

/**
 * Invalidate multiple specific cache keys at once
 * @param {string[]} cacheKeys - Array of cache keys to invalidate
 * @returns {Promise<number>} Number of keys deleted
 */
export async function invalidateCacheMultiple(cacheKeys) {
  let deleted = 0;
  for (const key of cacheKeys) {
    if (localCache.delete(key)) {
      deleted++;
    }
  }
  if (deleted > 0) {
    cacheStats.invalidations += deleted;
    logger.debug(`[cacheHelper] Invalidated ${deleted} cache keys`);
  }
  return deleted;
}

/**
 * Clear all cache keys (use with caution!)
 * @returns {Promise<boolean>} Success status
 */
export async function clearAllCache() {
  localCache.clear();
  cacheStats.invalidations++;
  logger.warn('[cacheHelper] Cleared ALL cache keys');
  return true;
}

/**
 * Get cache statistics
 * @returns {Promise<Object>} Cache statistics
 */
export async function getCacheStatistics() {
  return {
    ...cacheStats,
    hitRate: cacheStats.hits / (cacheStats.hits + cacheStats.misses) || 0,
  };
}

/**
 * Reset cache statistics counters
 */
export function resetCacheStatistics() {
  cacheStats.hits = 0;
  cacheStats.misses = 0;
  cacheStats.errors = 0;
  cacheStats.invalidations = 0;
  cacheStats.lastUpdate = new Date();
  logger.info('[cacheHelper] Cache statistics reset');
}

/**
 * Pre-defined cache invalidation helpers for common patterns
 */
export const cacheInvalidation = {
  /**
   * Invalidate all horse-related caches
   */
  async horses() {
    return await invalidateCachePattern('horses:*');
  },

  /**
   * Invalidate specific horse cache
   */
  async horse(horseId) {
    return await invalidateCache(`horse:${horseId}`);
  },

  /**
   * Invalidate all groom-related caches
   */
  async grooms() {
    return await invalidateCachePattern('grooms:*');
  },

  /**
   * Invalidate specific groom cache
   */
  async groom(groomId) {
    return await invalidateCache(`groom:${groomId}`);
  },

  /**
   * Invalidate all leaderboard caches
   */
  async leaderboards() {
    return await invalidateCachePattern('leaderboard:*');
  },

  /**
   * Invalidate all competition-related caches
   */
  async competitions() {
    return await invalidateCachePattern('competition:*');
  },

  /**
   * Invalidate specific competition cache
   */
  async competition(competitionId) {
    return await invalidateCache(`competition:${competitionId}`);
  },

  /**
   * Invalidate all user-related caches
   */
  async users() {
    return await invalidateCachePattern('user:*');
  },

  /**
   * Invalidate specific user cache
   */
  async user(userId) {
    return await invalidateCache(`user:${userId}`);
  },
};

// Default export
export default {
  generateCacheKey,
  getCachedQuery,
  invalidateCache,
  invalidateCachePattern,
  invalidateCacheMultiple,
  clearAllCache,
  getCacheStatistics,
  resetCacheStatistics,
  cacheInvalidation,
  cacheStats,
};
