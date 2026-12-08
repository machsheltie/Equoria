/**
 * The response packing metrics the Steward's server health panel reads
 * (Equoria-tt62f.5).
 *
 * The store and its reader moved here from
 * backend/services/apiResponseOptimizationService.mjs so the staff health path no
 * longer imports that file (and with it the generic relation loader).
 *
 * Narrow entry (Equoria-tt62f.6). This file is not on the staff barrel: the two
 * writers are response-layer files that import it by path, so importing them does
 * not load the whole staff module (config, database, email), and no other module
 * can write fake numbers into the owner's panel (a cross-module deep import fails
 * the barrel lint and the module-dependency doctrine check, R2). The writers:
 *  - services/apiResponseOptimizationService.mjs records each packing time, and
 *    re-exports getPerformanceMetrics for its existing callers;
 *  - middleware/responseOptimization.mjs (performanceMonitoring) records, once per
 *    finished request, whether the answer came from the cache.
 * The staff health panel (serverHealthService.mjs) reads it from inside the module.
 *
 * This file imports nothing, so reading it can never pull the optimization service
 * back into the staff module's import closure.
 */

// serializationTime keeps only the most recent samples: one entry per JSON
// response, forever, was a slow leak (Equoria-cmw85.30).
const maxSerializationSamples = 1000;
const performanceMetrics = {
  compressionRatio: new Map(),
  responseSize: new Map(),
  serializationTime: new Map(),
  cacheHits: 0,
  cacheMisses: 0,
};
// Samples are keyed by a running number, not the millisecond: two answers packed
// in the same millisecond each keep their own sample (Equoria-tt62f.6).
let nextSampleNumber = 1;

/** Record how long one response took to package, keeping the newest samples only. */
export function recordSerializationTime(serializationTime) {
  const samples = performanceMetrics.serializationTime;
  if (samples.size >= maxSerializationSamples) {
    samples.delete(samples.keys().next().value); // oldest first: Maps keep insertion order
  }
  samples.set(nextSampleNumber, serializationTime);
  nextSampleNumber += 1;
}

/**
 * Count one finished answer (Equoria-tt62f.6). It came from the cache when the
 * player's browser already held it (304 Not Modified); every other answer did not.
 * @param {boolean} fromCache
 */
export function recordCacheAnswer(fromCache) {
  if (fromCache) {
    performanceMetrics.cacheHits += 1;
  } else {
    performanceMetrics.cacheMisses += 1;
  }
}

/**
 * Get performance metrics
 */
export function getPerformanceMetrics() {
  return {
    compressionRatio: Object.fromEntries(performanceMetrics.compressionRatio),
    responseSize: Object.fromEntries(performanceMetrics.responseSize),
    serializationTime: Object.fromEntries(performanceMetrics.serializationTime),
    cacheHitRate:
      performanceMetrics.cacheHits /
        (performanceMetrics.cacheHits + performanceMetrics.cacheMisses) || 0,
    totalRequests: performanceMetrics.cacheHits + performanceMetrics.cacheMisses,
  };
}
