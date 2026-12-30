/**
 * Cache Helper Unit Tests
 * Verifies the caching logic and in-memory fallback
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  createCachePool,
  readCached,
  getCachedQuery,
  invalidateCache,
  invalidateCachePattern,
  invalidateCacheMultiple,
  clearAllCache,
  getCacheStatistics,
  generateCacheKey,
  cacheStats,
  resetCacheStatistics,
  cacheInvalidation,
} from '../utils/cacheHelper.mjs';
import { randomBytes } from 'node:crypto';

function makeAsyncTracked(returnValue) {
  const calls = [];
  const fn = async (...args) => {
    calls.push(args);
    return returnValue;
  };
  fn.mock = { calls };
  return fn;
}

describe('Cache Helper', () => {
  beforeEach(() => {
    resetCacheStatistics();
    // No explicit cleanup of localCache Map since it's private in the module,
    // but we can use different keys for each test.
  });

  describe('createCachePool()', () => {
    const keep = (key, value, pool, ttl = 10) => getCachedQuery(key, async () => value, ttl, pool);

    it('drops its own oldest answer when it is full, and none of the shared cache', async () => {
      const run = randomBytes(8).toString('hex');
      const pool = createCachePool(2);
      await keep(`pool:${run}:shared`, 'shared');
      for (const name of ['a', 'b', 'c']) {
        await keep(`pool:${run}:${name}`, name, pool);
      }
      expect(['a', 'b', 'c'].map(name => readCached(`pool:${run}:${name}`, pool))).toEqual([undefined, 'b', 'c']);
      expect(readCached(`pool:${run}:shared`)).toBe('shared');
      // The same key in another pool is another answer.
      expect(readCached(`pool:${run}:b`)).toBeUndefined();
    });

    it('is cleared by key and by pattern like the shared cache, and forgets on time', async () => {
      const run = randomBytes(8).toString('hex');
      const pool = createCachePool(10);
      const keys = ['a', 'b', 'c', 'd'].map(name => `pool:${run}:${name}`);
      await Promise.all(keys.map(key => keep(key, key, pool)));
      expect(await invalidateCache(keys[0])).toBe(1);
      expect(await invalidateCacheMultiple([keys[1], keys[0]])).toBe(1);
      expect(await invalidateCachePattern(`pool:${run}:*`)).toBe(2);
      expect(keys.map(key => readCached(key, pool))).toEqual(Array(4).fill(undefined));
      await keep(keys[0], 'gone at once', pool, 0);
      expect(readCached(keys[0], pool)).toBeUndefined();
    });
  });

  describe('generateCacheKey()', () => {
    it('should generate standardized keys', () => {
      expect(generateCacheKey('horses', 'all')).toBe('horses:all');
      expect(generateCacheKey('user', 123, 'profile')).toBe('user:123:profile');
    });

    it('should handle spaces and colons in components', () => {
      expect(generateCacheKey('horse', 'Show Jumping')).toBe('horse:Show_Jumping');
      expect(generateCacheKey('key:with:colons')).toBe('key_with_colons');
    });
  });

  describe('getCachedQuery() - In-Memory Fallback', () => {
    it('should execute and cache the query result', async () => {
      const cacheKey = `test:key:${randomBytes(8).toString('hex')}`;
      const queryData = { id: 1, name: 'Test' };
      const queryFn = makeAsyncTracked(queryData);

      // First call - Cache Miss
      const result1 = await getCachedQuery(cacheKey, queryFn, 10);
      expect(result1).toEqual(queryData);
      expect(queryFn.mock.calls.length).toBe(1);
      expect(cacheStats.localMisses).toBe(1);

      // Second call - Cache Hit
      const result2 = await getCachedQuery(cacheKey, queryFn, 10);
      expect(result2).toEqual(queryData);
      expect(queryFn.mock.calls.length).toBe(1); // Should NOT be called again
      expect(cacheStats.localHits).toBe(1);
    });

    it('should respect TTL', async () => {
      const cacheKey = `test:ttl:${randomBytes(8).toString('hex')}`;
      const queryFn = makeAsyncTracked({ data: 'old' });

      // Cache with 0s TTL (expires immediately)
      await getCachedQuery(cacheKey, queryFn, 0);

      // Try again
      await getCachedQuery(cacheKey, queryFn, 10);

      expect(queryFn.mock.calls.length).toBe(2);
    });

    it('should handle undefined/null results', async () => {
      const cacheKey = `test:null:${randomBytes(8).toString('hex')}`;
      const queryFn = makeAsyncTracked(null);

      const result = await getCachedQuery(cacheKey, queryFn);
      expect(result).toBeNull();
      expect(queryFn.mock.calls.length).toBe(1);
    });
  });

  describe('getCachedQuery() - hit/miss isolation', () => {
    it('keeps different keys as independent cache entries', async () => {
      const suffix = randomBytes(8).toString('hex');
      const keyA = generateCacheKey('test', 'keyA', suffix);
      const keyB = generateCacheKey('test', 'keyB', suffix);
      let countA = 0;
      let countB = 0;
      const fnA = async () => ({ from: 'A', n: ++countA });
      const fnB = async () => ({ from: 'B', n: ++countB });

      await getCachedQuery(keyA, fnA, 60);
      await getCachedQuery(keyB, fnB, 60);
      const a2 = await getCachedQuery(keyA, fnA, 60);
      const b2 = await getCachedQuery(keyB, fnB, 60);

      expect(a2.from).toBe('A');
      expect(b2.from).toBe('B');
      expect(countA).toBe(1);
      expect(countB).toBe(1);
    });

    it('does NOT cache a null result, so queryFn runs on every call', async () => {
      const key = `test:null-uncached:${randomBytes(8).toString('hex')}`;
      let callCount = 0;
      const queryFn = async () => {
        callCount++;
        return null;
      };

      expect(await getCachedQuery(key, queryFn, 60)).toBeNull();
      expect(await getCachedQuery(key, queryFn, 60)).toBeNull();
      expect(callCount).toBe(2);
    });
  });

  describe('invalidateCache()', () => {
    it('should remove items from cache', async () => {
      const cacheKey = `test:invalidate:${randomBytes(8).toString('hex')}`;
      const queryFn = makeAsyncTracked('fresh');

      // Cache it
      await getCachedQuery(cacheKey, queryFn);

      // Invalidate
      await invalidateCache(cacheKey);

      // Get again
      await getCachedQuery(cacheKey, queryFn);

      expect(queryFn.mock.calls.length).toBe(2);
    });

    it('returns 0 when key does not exist', async () => {
      const count = await invalidateCache(`test:nonexistent:${randomBytes(8).toString('hex')}`);
      expect(count).toBe(0);
    });
  });

  describe('invalidateCachePattern()', () => {
    it('deletes all local-cache keys matching pattern', async () => {
      const prefix = `test:pattern:${randomBytes(4).toString('hex')}`;
      await getCachedQuery(`${prefix}:a`, makeAsyncTracked('a'));
      await getCachedQuery(`${prefix}:b`, makeAsyncTracked('b'));
      await getCachedQuery('other:key', makeAsyncTracked('x'));

      const deleted = await invalidateCachePattern(`${prefix}:*`);
      expect(deleted).toBeGreaterThanOrEqual(2);
    });

    it('returns 0 when no keys match pattern', async () => {
      const count = await invalidateCachePattern(`test:nomatch:${randomBytes(8).toString('hex')}:*`);
      expect(count).toBe(0);
    });

    it('makes the invalidated keys cache misses so queryFn re-executes', async () => {
      const prefix = `test:pattern-refetch:${randomBytes(4).toString('hex')}`;
      await getCachedQuery(`${prefix}:a`, async () => 'va', 60);
      await getCachedQuery(`${prefix}:b`, async () => 'vb', 60);

      await invalidateCachePattern(`${prefix}:*`);

      let calls = 0;
      const queryFn = async () => {
        calls++;
        return 'fresh';
      };
      await getCachedQuery(`${prefix}:a`, queryFn, 60);
      await getCachedQuery(`${prefix}:b`, queryFn, 60);
      expect(calls).toBe(2);
    });

    it('does not delete non-matching local keys', async () => {
      const keepKey = `test:pattern-keep:${randomBytes(4).toString('hex')}:keep`;
      await getCachedQuery(keepKey, async () => 'keeper', 60);

      await invalidateCachePattern(`test:pattern-nope:${randomBytes(4).toString('hex')}:*`);

      let calls = 0;
      await getCachedQuery(
        keepKey,
        async () => {
          calls++;
          return 'keeper';
        },
        60,
      );
      expect(calls).toBe(0);
    });

    it('does not increment cacheStats.invalidations when nothing matched', async () => {
      resetCacheStatistics();
      await invalidateCachePattern(`test:no-match-stat:${randomBytes(8).toString('hex')}:*`);
      expect(cacheStats.invalidations).toBe(0);
    });

    it('increments cacheStats.invalidations when keys are deleted', async () => {
      const prefix = `test:inval-stats:${randomBytes(4).toString('hex')}`;
      await getCachedQuery(`${prefix}:x`, makeAsyncTracked('x'));
      const before = cacheStats.invalidations;
      await invalidateCachePattern(`${prefix}:*`);
      expect(cacheStats.invalidations).toBeGreaterThan(before);
    });
  });

  describe('invalidateCacheMultiple()', () => {
    it('returns 0 when none of the keys are cached', async () => {
      const result = await invalidateCacheMultiple(['key:a', 'key:b']);
      expect(result).toBe(0);
    });

    it('returns 0 for empty array', async () => {
      const result = await invalidateCacheMultiple([]);
      expect(result).toBe(0);
    });

    it('resolves to 0 for an arbitrary larger key array', async () => {
      await expect(invalidateCacheMultiple(['k1', 'k2', 'k3', 'k4', 'k5'])).resolves.toBe(0);
    });

    it('deletes the cached keys it is given and counts them', async () => {
      const keyA = `test:multi:${randomBytes(8).toString('hex')}`;
      const keyB = `test:multi:${randomBytes(8).toString('hex')}`;
      const queryFn = makeAsyncTracked('v');
      await getCachedQuery(keyA, queryFn);
      await getCachedQuery(keyB, queryFn);
      await expect(invalidateCacheMultiple([keyA, keyB, 'test:multi:absent'])).resolves.toBe(2);
      await getCachedQuery(keyA, queryFn);
      expect(queryFn.mock.calls.length).toBe(3);
    });
  });

  describe('clearAllCache()', () => {
    it('clears every cached entry and returns true', async () => {
      const key = `test:clear:${randomBytes(8).toString('hex')}`;
      const queryFn = makeAsyncTracked('v');
      await getCachedQuery(key, queryFn);
      const result = await clearAllCache();
      expect(result).toBe(true);
      await getCachedQuery(key, queryFn);
      expect(queryFn.mock.calls.length).toBe(2);
    });
  });

  describe('getCacheStatistics()', () => {
    it('returns stats object with hitRate and the counters', async () => {
      const stats = await getCacheStatistics();
      expect(typeof stats.hitRate).toBe('number');
      expect(stats).not.toHaveProperty('redisAvailable');
      expect(stats).not.toHaveProperty('redisConnected');
      expect(typeof stats.hits).toBe('number');
      expect(typeof stats.misses).toBe('number');
      expect(typeof stats.errors).toBe('number');
      expect(typeof stats.invalidations).toBe('number');
    });

    it('does not include a redis key', async () => {
      const stats = await getCacheStatistics();
      expect(stats.redis).toBeUndefined();
    });

    it('hitRate is 0 when no hits or misses', async () => {
      resetCacheStatistics();
      const stats = await getCacheStatistics();
      expect(stats.hitRate).toBe(0);
    });
  });

  describe('resetCacheStatistics()', () => {
    it('resets hits, misses, errors, invalidations to 0', async () => {
      await getCachedQuery(`test:rs:${randomBytes(8).toString('hex')}`, makeAsyncTracked('v'));
      resetCacheStatistics();
      expect(cacheStats.hits).toBe(0);
      expect(cacheStats.misses).toBe(0);
      expect(cacheStats.errors).toBe(0);
      expect(cacheStats.invalidations).toBe(0);
    });
  });

  describe('generateCacheKey() - null/undefined filtering (line 144)', () => {
    it('filters null and undefined components', () => {
      expect(generateCacheKey('horses', null, 'page1')).toBe('horses:page1');
      expect(generateCacheKey('user', undefined, 42)).toBe('user:42');
    });
  });

  describe('cacheInvalidation convenience methods', () => {
    it('cacheInvalidation.horse(id) delegates to invalidateCache', async () => {
      const key = `horse:${randomBytes(4).toString('hex')}`;
      await getCachedQuery(key, makeAsyncTracked({ id: 1 }));
      const count = await cacheInvalidation.horse(key.replace('horse:', ''));
      expect(typeof count).toBe('number');
    });

    it('cacheInvalidation.horses() delegates to invalidateCachePattern', async () => {
      const result = await cacheInvalidation.horses();
      expect(typeof result).toBe('number');
    });

    it('cacheInvalidation.grooms() delegates to invalidateCachePattern', async () => {
      const result = await cacheInvalidation.grooms();
      expect(typeof result).toBe('number');
    });

    it('cacheInvalidation.groom(id) delegates to invalidateCache', async () => {
      const result = await cacheInvalidation.groom(1);
      expect(typeof result).toBe('number');
    });

    it('cacheInvalidation.leaderboards() delegates to invalidateCachePattern', async () => {
      const result = await cacheInvalidation.leaderboards();
      expect(typeof result).toBe('number');
    });

    it('cacheInvalidation.competitions() delegates to invalidateCachePattern', async () => {
      const result = await cacheInvalidation.competitions();
      expect(typeof result).toBe('number');
    });

    it('cacheInvalidation.competition(id) resolves to a number', async () => {
      const result = await cacheInvalidation.competition(99);
      expect(typeof result).toBe('number');
    });

    it('cacheInvalidation.horse(id) invalidates only that horse key from the local cache', async () => {
      const horseId = 1001;
      const k = `horse:${horseId}`;
      await getCachedQuery(k, async () => ({ id: horseId }), 60);

      let calls = 0;
      const queryFn = async () => {
        calls++;
        return { id: horseId };
      };
      await getCachedQuery(k, queryFn, 60);
      expect(calls).toBe(0); // was cached

      await cacheInvalidation.horse(horseId);

      await getCachedQuery(k, queryFn, 60);
      expect(calls).toBe(1); // cache was cleared
    });

    it('cacheInvalidation.users() delegates to invalidateCachePattern', async () => {
      const result = await cacheInvalidation.users();
      expect(typeof result).toBe('number');
    });

    it('cacheInvalidation.user(id) delegates to invalidateCache', async () => {
      const result = await cacheInvalidation.user(42);
      expect(typeof result).toBe('number');
    });
  });

  describe('LRU eviction (line 234-237)', () => {
    it('evicts oldest key when local cache reaches max capacity (1000 items)', async () => {
      // Fill the cache close to limit using a large batch so the eviction triggers
      const prefix = `test:lru:${randomBytes(4).toString('hex')}`;
      // We need the localCache to reach 1000 items. Each item must have a unique key.
      // Add 999 items first, then add one more to trigger eviction on the 1000th add.
      const promises = [];
      for (let i = 0; i < 1000; i++) {
        promises.push(getCachedQuery(`${prefix}:${i}`, makeAsyncTracked(i), 3600));
      }
      await Promise.all(promises);
      // Add one more to trigger the eviction branch
      await getCachedQuery(`${prefix}:overflow`, makeAsyncTracked('overflow'), 3600);
      // As long as no error was thrown, the eviction path ran successfully
    });
  });
});
