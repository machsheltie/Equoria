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

// In-memory cache (per process). A pool drops its oldest answer when it is full, so answers of
// one kind that come in great numbers get a pool of their own (createCachePool).
const sharedPool = { items: new Map(), maxItems: 1000 };
const pools = [sharedPool];

/**
 * A cache of its own size, for getCachedQuery and readCached. Clearing by key or pattern
 * reaches every pool.
 *
 * @param {number} maxItems
 */
export function createCachePool(maxItems) {
  const pool = { items: new Map(), maxItems };
  pools.push(pool);
  return pool;
}

/** Removes a key from every pool; how many held it. */
const removeEverywhere = key => pools.filter(({ items }) => items.delete(key)).length;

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
 * The answer kept under a key, or undefined when there is none or it has expired.
 *
 * @param {string} cacheKey
 * @param {object} [pool] - from createCachePool; the shared cache when not given
 */
export function readCached(cacheKey, pool = sharedPool) {
  const item = pool.items.get(cacheKey);
  if (!item) {
    cacheStats.localMisses++;
    return undefined;
  }
  if (item.expires <= Date.now()) {
    pool.items.delete(cacheKey);
    return undefined;
  }
  cacheStats.localHits++;
  cacheStats.lastUpdate = new Date();
  logger.debug(`[cacheHelper] Local Cache HIT: ${cacheKey}`);
  return item.data;
}

/**
 * Get cached query result or execute query and cache it
 * Results are held in the in-memory cache until their TTL expires
 *
 * @param {string} cacheKey - Cache key
 * @param {Function} queryFn - Async function that executes the query
 * @param {number} ttl - Time to live in seconds (default: 60)
 * @param {object} [pool] - from createCachePool; the shared cache when not given
 * @returns {Promise<any>} Query result (from cache or fresh)
 */
export async function getCachedQuery(cacheKey, queryFn, ttl = 60, pool = sharedPool) {
  const kept = readCached(cacheKey, pool);
  if (kept !== undefined) {
    return kept;
  }

  const result = await queryFn();

  // Cache the result
  if (result !== undefined && result !== null) {
    // Enforce size limit
    if (pool.items.size >= pool.maxItems) {
      // Simple eviction: delete first item (FIFO-ish since Maps preserve insertion order)
      const firstKey = pool.items.keys().next().value;
      pool.items.delete(firstKey);
    }

    pool.items.set(cacheKey, {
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
  const deletedCount = removeEverywhere(cacheKey);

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

  for (const { items } of pools) {
    for (const key of items.keys()) {
      if (regex.test(key)) {
        items.delete(key);
        deletedCount++;
      }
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
    deleted += removeEverywhere(key);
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
  pools.forEach(({ items }) => items.clear());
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
  cacheStats.localHits = 0;
  cacheStats.localMisses = 0;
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
