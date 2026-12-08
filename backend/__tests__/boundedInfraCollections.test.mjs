/**
 * Infrastructure collections stay bounded (Equoria-cmw85.30, Equoria-hikk1,
 * Equoria-ckfi5).
 *
 *  - SerializationService recorded one serializationTime entry per JSON
 *    response in a Map with no cap or eviction: slow growth for the life of the
 *    process.
 *  - The memory-management service capped memoryUsage and gcEvents but let its
 *    own alerts array grow without bound while memory was under pressure.
 *  - eventBus called setMaxListeners(0), silencing Node's MaxListeners warning,
 *    the early signal for a leaked SSE subscription.
 *
 * Real modules, no mocks. Date.now is stepped for the metrics test only because
 * the metric was keyed by millisecond timestamp (Equoria-tt62f.6 keys it by
 * sample number; the second metrics test holds the clock still to prove it).
 */

import { describe, it, expect, afterEach, jest } from '@jest/globals';
import { SerializationService, getPerformanceMetrics } from '../services/apiResponseOptimizationService.mjs';
import { getMemoryManager, shutdownMemoryManagement } from '../services/memoryResourceManagementService.mjs';
import { getListenerCeiling } from '../services/eventBus.mjs';

describe('serializationTime metric (Equoria-cmw85.30)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps a bounded window of recent samples however many responses are serialised', () => {
    let clock = 1_800_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => clock++);

    for (let i = 0; i < 2500; i++) {
      SerializationService.optimizeResponse({ n: i }, { compress: false });
    }

    const samples = Object.keys(getPerformanceMetrics().serializationTime);
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.length).toBeLessThanOrEqual(1000);
  });

  // Equoria-tt62f.6: samples were keyed by the millisecond, so answers packed in the
  // same millisecond overwrote one another and the health panel's average counted
  // only one of them. Holds whether or not the window above is already full.
  it('keeps every sample, even when several answers are packed in the same millisecond', () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000);
    const before = Object.keys(getPerformanceMetrics().serializationTime).length;

    for (let i = 0; i < 3; i++) {
      SerializationService.optimizeResponse({ n: i }, { compress: false });
    }

    const after = Object.keys(getPerformanceMetrics().serializationTime).length;
    expect(after).toBe(Math.min(before + 3, 1000));
  });
});

describe('memory manager alerts (Equoria-hikk1)', () => {
  afterEach(() => {
    shutdownMemoryManagement();
  });

  it('caps the alerts array and keeps the most recent alerts', () => {
    shutdownMemoryManagement();
    // A 1-byte threshold puts every sample over it: one alert per check.
    const manager = getMemoryManager({ memoryThreshold: 1 });
    manager.collectMemoryMetrics();

    for (let i = 0; i < 250; i++) {
      manager.checkMemoryThresholds();
    }
    const last = manager.metrics.alerts[manager.metrics.alerts.length - 1];
    manager.checkMemoryThresholds();

    expect(manager.metrics.alerts.length).toBeLessThanOrEqual(100);
    expect(manager.metrics.alerts.length).toBeGreaterThanOrEqual(10);
    expect(manager.metrics.alerts[manager.metrics.alerts.length - 2]).toBe(last);
  });
});

describe('eventBus listener ceiling (Equoria-ckfi5)', () => {
  it('keeps a finite ceiling so Node still warns about a runaway subscription count', () => {
    const ceiling = getListenerCeiling();
    // 0 means unlimited, which silences MaxListenersExceededWarning.
    expect(Number.isFinite(ceiling)).toBe(true);
    expect(ceiling).toBeGreaterThan(0);
    expect(ceiling).toBeLessThanOrEqual(1000);
  });
});
