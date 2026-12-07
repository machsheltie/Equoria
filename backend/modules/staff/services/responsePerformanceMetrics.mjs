/**
 * The response packing metrics the Steward's server health panel reads
 * (Equoria-tt62f.5).
 *
 * The store and its reader moved here from
 * backend/services/apiResponseOptimizationService.mjs so the staff health path no
 * longer imports that file (and with it the generic relation loader). The response
 * serializer there still writes every sample, through recordSerializationTime, and
 * re-exports getPerformanceMetrics for its existing callers: one store, one writer,
 * the same numbers as before.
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

/** Record how long one response took to package, keeping the newest samples only. */
export function recordSerializationTime(serializationTime) {
  const samples = performanceMetrics.serializationTime;
  if (samples.size >= maxSerializationSamples) {
    samples.delete(samples.keys().next().value); // oldest first: Maps keep insertion order
  }
  samples.set(Date.now(), serializationTime);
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
