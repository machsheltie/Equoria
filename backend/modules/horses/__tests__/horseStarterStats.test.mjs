/**
 * horseStarterStats service tests — Equoria-h1xz, rewritten for the ten-stat
 * starting profiles (Equoria-10u77.1).
 *
 * Pure-algorithmic unit + data-contract tests for the canonical
 * starter-stats generator. No DB, no network, no mocks: this service is
 * deterministic-given-randomness and reads a static JSON at import time.
 *
 * Old contract (owner ruling 2026-10-16, Equoria-7wqbs): twelve stats, each
 * 1-20, total exactly 200. New contract (owner rulings Q-DESK-639/640/641/642
 * 2026-12-14 and Q-DESK-948 2026-12-18): ten stats, each a whole number 1-20,
 * a natural total around 160 (usually 150-170, drawn per horse), a swing about
 * 22% wider, and the same generator for signup, the free starter and the Horse
 * Trader. Boldness and endurance are not rolled.
 *
 * What we prove:
 *   - the ten canonical keys, the 1-20 range and the 160 total bell curve
 *   - input validation (500 on missing breed or profile)
 *   - every breed profile is complete, ten keys, no legacy keys
 *   - every breed produces valid horses; seeded runs are reproducible
 *   - aggregate behaviour: totals, share at the ceiling, within-breed swing,
 *     breeds keep their signature, no same-vector collapse
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  statKeys,
  starterStatMinimum,
  starterStatMaximum,
  starterTotalMean,
  starterTotalSd,
  starterTotalFloor,
  starterTotalCeiling,
  sampleNormal,
  generateStoreStats,
} from '../services/horseStarterStats.mjs';

// Read the breed JSON the same way the service does, so the data-contract
// test exercises the actual file the runtime reads — not a fixture that
// could drift from production data.
const breedStarterStatsPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'data',
  'breedStarterStats.json',
);
const breedData = JSON.parse(readFileSync(breedStarterStatsPath, 'utf8'));
const breedNames = Object.keys(breedData);

// Pick a deterministic breed for individual case tests. Sorted to insulate
// against arbitrary JSON-key ordering changes.
const knownBreed = [...breedNames].sort()[0];

const sum = values => values.reduce((s, v) => s + v, 0);
const total = stats => sum(Object.values(stats));

describe('horseStarterStats — exported constants', () => {
  it('statKeys is exactly the ten canonical stats (no boldness, no endurance)', () => {
    expect(statKeys).toEqual([
      'precision',
      'strength',
      'speed',
      'agility',
      'intelligence',
      'stamina',
      'balance',
      'flexibility',
      'obedience',
      'focus',
    ]);
    expect(statKeys).not.toContain('boldness');
    expect(statKeys).not.toContain('endurance');
  });

  it('carries the approved rule: stats 1-20, total bell curve 160 ± 6 kept within 140-180', () => {
    expect([starterStatMinimum, starterStatMaximum]).toEqual([1, 20]);
    expect([starterTotalMean, starterTotalSd]).toEqual([160, 6]);
    expect([starterTotalFloor, starterTotalCeiling]).toEqual([140, 180]);
  });
});

describe('horseStarterStats — sampleNormal (Box-Muller)', () => {
  it('never returns NaN even when the random source returns 0 (the EPSILON guard)', () => {
    let calls = 0;
    const random = () => (calls++ === 0 ? 0 : 0.5);
    const z = sampleNormal(random);
    expect(Number.isFinite(z)).toBe(true);
  });

  it('SENTINEL (Equoria-tseq): distribution shape is normal, not triangular', () => {
    // Equoria-tseq guard: data-fix scripts previously used a triangular
    // approximation `(r1+r2-1)*1.41` which under-disperses. True Box-Muller has
    // unit variance; the triangular approximation has about 0.33.
    const random = seededRng(20261218);
    const N = 10000;
    const zs = Array.from({ length: N }, () => sampleNormal(random));
    const mean = sum(zs) / N;
    const variance = sum(zs.map(z => (z - mean) ** 2)) / (N - 1);
    expect(Math.abs(mean)).toBeLessThan(0.05);
    expect(variance).toBeGreaterThan(0.9);
    expect(variance).toBeLessThan(1.1);
  });
});

describe('horseStarterStats — generateStoreStats input validation', () => {
  it('throws statusCode=500 when breedName is null', () => {
    expect.assertions(2);
    try {
      generateStoreStats(null);
    } catch (err) {
      expect(err.statusCode).toBe(500);
      expect(err.message).toMatch(/Breed name is required/i);
    }
  });

  it('throws statusCode=500 when breedName is undefined', () => {
    expect.assertions(2);
    try {
      generateStoreStats(undefined);
    } catch (err) {
      expect(err.statusCode).toBe(500);
      expect(err.message).toMatch(/Breed name is required/i);
    }
  });

  it('throws statusCode=500 when breedName is empty string', () => {
    expect.assertions(2);
    try {
      generateStoreStats('');
    } catch (err) {
      expect(err.statusCode).toBe(500);
      expect(err.message).toMatch(/Breed name is required/i);
    }
  });

  it('throws statusCode=500 with explicit message when breed is unknown', () => {
    expect.assertions(2);
    try {
      generateStoreStats('NotARealBreed-z9z9z9');
    } catch (err) {
      expect(err.statusCode).toBe(500);
      expect(err.message).toMatch(/No starter-stats profile found/i);
    }
  });
});

describe('horseStarterStats — generateStoreStats output for a known breed', () => {
  it('returns an object with exactly the ten statKeys', () => {
    const stats = generateStoreStats(knownBreed);
    expect(Object.keys(stats).sort()).toEqual([...statKeys].sort());
  });

  it('every stat is a whole number in [1, 20]', () => {
    for (let i = 0; i < 200; i++) {
      const stats = generateStoreStats(knownBreed);
      for (const [key, value] of Object.entries(stats)) {
        expect(statKeys).toContain(key);
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(20);
      }
    }
  });

  it('every total is within 140-180 and the typical total is about 160 across 3000 horses', () => {
    const random = seededRng(7);
    const totals = Array.from({ length: 3000 }, () => total(generateStoreStats(knownBreed, { random })));
    for (const t of totals) {
      expect(t).toBeGreaterThanOrEqual(starterTotalFloor);
      expect(t).toBeLessThanOrEqual(starterTotalCeiling);
    }
    const sorted = [...totals].sort((a, b) => a - b);
    // Owner ruling: usually 150-170.
    expect(sorted[Math.floor(0.05 * sorted.length)]).toBeGreaterThanOrEqual(148);
    expect(sorted[Math.floor(0.5 * sorted.length)]).toBeGreaterThanOrEqual(159);
    expect(sorted[Math.floor(0.5 * sorted.length)]).toBeLessThanOrEqual(161);
    expect(sorted[Math.floor(0.95 * sorted.length)]).toBeLessThanOrEqual(172);
    // Totals vary from horse to horse (not one fixed total).
    expect(new Set(totals).size).toBeGreaterThan(15);
  });
});

describe('horseStarterStats — data contract (every breed in the JSON)', () => {
  it('JSON has at least 400 breeds (sanity: catches truncated/empty file)', () => {
    expect(breedNames.length).toBeGreaterThanOrEqual(400);
  });

  it('every breed has exactly the ten stats, each with a mean from 1 to 20.5 and a positive std', () => {
    // The approved profiles (Q-DESK-948) re-centre every breed on a total of 160, so a few
    // means sit up to 0.1 above 20; the whole-horse redraw keeps every rolled stat in 1-20.
    const problems = [];
    for (const breedName of breedNames) {
      const profile = breedData[breedName];
      const keys = Object.keys(profile).sort();
      if (JSON.stringify(keys) !== JSON.stringify([...statKeys].sort())) {
        problems.push(`${breedName}: keys ${keys.join(',')}`);
        continue;
      }
      for (const k of statKeys) {
        const { mean, std } = profile[k];
        if (typeof mean !== 'number' || mean < 1 || mean > 20.5) {
          problems.push(`${breedName}: ${k} mean ${mean}`);
        }
        if (typeof std !== 'number' || std <= 0) {
          problems.push(`${breedName}: ${k} std ${std}`);
        }
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('each breed profile centres on a total near 160 (the draw sets the horse total)', () => {
    const off = breedNames.filter(name => Math.abs(sum(statKeys.map(k => breedData[name][k].mean)) - 160) > 3);
    expect(off).toEqual([]);
  });

  it('generateStoreStats produces valid output for every breed across 20 seeds each', () => {
    const failures = [];
    for (const breedName of breedNames) {
      for (let seed = 1; seed <= 20; seed++) {
        try {
          const stats = generateStoreStats(breedName, { random: seededRng(seed) });
          const t = total(stats);
          if (t < starterTotalFloor || t > starterTotalCeiling) {
            failures.push(`${breedName} seed ${seed}: total ${t}`);
          }
          if (Object.keys(stats).sort().join() !== [...statKeys].sort().join()) {
            failures.push(`${breedName} seed ${seed}: keys ${Object.keys(stats).join(',')}`);
          }
          for (const [k, v] of Object.entries(stats)) {
            if (!Number.isInteger(v) || v < 1 || v > 20) {
              failures.push(`${breedName} seed ${seed}: ${k}=${v} out of [1,20]`);
            }
          }
        } catch (err) {
          failures.push(`${breedName} seed ${seed}: threw ${err.message}`);
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });
});

describe('horseStarterStats — rule behaviour (owner ruling Q-DESK-948)', () => {
  it('the same seed reproduces the same horse; different seeds vary', () => {
    const a = generateStoreStats(knownBreed, { random: seededRng(42) });
    const b = generateStoreStats(knownBreed, { random: seededRng(42) });
    expect(b).toEqual(a);
    const distinct = new Set(
      Array.from({ length: 30 }, (_, i) =>
        JSON.stringify(generateStoreStats(knownBreed, { random: seededRng(1000 + i) })),
      ),
    );
    expect(distinct.size).toBeGreaterThan(25);
  });

  it('follows the breed profile: a breed stat with a higher mean averages higher', () => {
    const breedName = breedNames.find(name => {
      const means = statKeys.map(k => breedData[name][k].mean);
      return Math.max(...means) - Math.min(...means) >= 4;
    });
    expect(breedName).toBeDefined();
    const profile = breedData[breedName];
    const byMean = [...statKeys].sort((x, y) => profile[x].mean - profile[y].mean);
    const low = byMean[0];
    const high = byMean[byMean.length - 1];
    let lowSum = 0;
    let highSum = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const stats = generateStoreStats(breedName, { random: seededRng(seed) });
      lowSum += stats[low];
      highSum += stats[high];
    }
    expect(highSum).toBeGreaterThan(lowSum);
  });

  it('no pile-up at the ceiling: stats at exactly 20 stay under 15% of all stats (the old rule gave 17.6%)', () => {
    const random = seededRng(20261218);
    let at20 = 0;
    let at1 = 0;
    let count = 0;
    for (const breedName of breedNames) {
      for (let i = 0; i < 20; i++) {
        for (const v of Object.values(generateStoreStats(breedName, { random }))) {
          count += 1;
          at20 += v === 20 ? 1 : 0;
          at1 += v === 1 ? 1 : 0;
        }
      }
    }
    expect(at20 / count).toBeLessThan(0.15);
    expect(at20 / count).toBeGreaterThan(0.08); // a 160 total makes some 20s unavoidable
    expect(at1 / count).toBeLessThan(0.002);
  });

  it('within-breed swing is about 22% wider than the old 2.4: average stat sd is at least 2.8', () => {
    const random = seededRng(99);
    const sds = [];
    for (const breedName of breedNames.filter((_, i) => i % 10 === 0)) {
      const horses = Array.from({ length: 300 }, () => generateStoreStats(breedName, { random }));
      for (const k of statKeys) {
        const values = horses.map(h => h[k]);
        const mean = sum(values) / values.length;
        sds.push(Math.sqrt(sum(values.map(v => (v - mean) ** 2)) / (values.length - 1)));
      }
    }
    const average = sum(sds) / sds.length;
    expect(average).toBeGreaterThan(2.8);
    expect(average).toBeLessThan(3.4);
  });

  it('breeds keep their signature: Thoroughbred is faster than a Belgian Draft, which is stronger', () => {
    const random = seededRng(5);
    const mean = (breedName, key) =>
      sum(Array.from({ length: 400 }, () => generateStoreStats(breedName, { random })[key])) / 400;
    expect(mean('Thoroughbred', 'speed')).toBeGreaterThan(mean('American Belgian Draft', 'speed') + 2);
    expect(mean('American Belgian Draft', 'strength')).toBeGreaterThan(mean('Thoroughbred', 'strength') + 2);
  });
});
