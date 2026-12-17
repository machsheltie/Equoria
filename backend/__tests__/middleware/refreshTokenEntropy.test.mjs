/**
 * Sentinel-positive coverage for refresh-token entropy padding
 * (Equoria-hmp59). The legacy `Math.random().toString(36).substring(2)`
 * produces a base36 string of length 0-11 with uneven length distribution
 * and predictable bit-level structure (V8 Xorshift128+). The fix is
 * `crypto.randomBytes(16).toString('hex')` — a CSPRNG-derived, fixed-
 * length, uniformly distributed 32-character hex string.
 *
 * These tests fail before the fix and pass after it. They lock in:
 *   1) `random` field is a fixed-length hex string (length === 32, only
 *      [0-9a-f]). This alone catches a regression to Math.random().toString(36),
 *      which produces variable length and includes letters g-z.
 *   2) No collisions across 10,000 tokens.
 *   3) Byte-level distribution: the first byte's high and low hex digits
 *      fill all 32 bins within exact-binomial bounds whose false-failure
 *      probability is below 1e-9 (Equoria-zyj4r). This catches a regression
 *      to a weak or biased generator.
 *
 * Per the Equoria Testing Philosophy: no mocks, no skips, no bypasses.
 *
 * @module __tests__/middleware/refreshTokenEntropy
 */

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing-only-32chars';
const testJwtSecret = process.env.JWT_SECRET;

import { describe, it, expect } from '@jest/globals';
import jwt from 'jsonwebtoken';
import { generateRefreshToken } from '../../middleware/auth.mjs';
import { seededRng } from '../helpers/seededRng.mjs';

describe('generateRefreshToken — entropy padding (Equoria-hmp59)', () => {
  it('emits a fixed-length 32-character lowercase hex `random` field', () => {
    const token = generateRefreshToken({ userId: 'abc' });
    const decoded = jwt.verify(token, testJwtSecret, { algorithms: ['HS256'] });
    expect(typeof decoded.random).toBe('string');
    // 16 bytes → 32 hex chars. Math.random().toString(36).substring(2) is
    // typically length 11 and uses [0-9a-z].
    expect(decoded.random).toMatch(/^[0-9a-f]{32}$/);
  });

  it('produces no collisions across 10,000 generated tokens', () => {
    const seen = new Set();
    for (let i = 0; i < 10_000; i++) {
      const token = generateRefreshToken({ userId: 'abc' });
      const decoded = jwt.verify(token, testJwtSecret, { algorithms: ['HS256'] });
      seen.add(decoded.random);
    }
    expect(seen.size).toBe(10_000);
  });

  // Equoria-zyj4r. The previous check drew 4,000 live bytes and asserted
  // chi-square < 343 (p = 0.001), so a correct generator failed it about one run
  // in a thousand by construction (CI run 50153407665: chi = 351.36).
  //
  // generateRefreshToken reads node:crypto directly (no injectable source), so
  // the live check keeps real crypto and instead bounds its own false-failure
  // probability. The first byte is cut into its high and low hex digit: 32 bins
  // (16 + 16) of N = 4,000 samples. Under a uniform source each bin count is
  // exactly Binomial(4000, 1/16), mean 250. The exact tails of that binomial
  // (summed pmf, no normal approximation):
  //   P(X >= 360) = 7.5e-12      P(X <= 153) = 7.3e-12
  // A run fails if any of the 32 bins falls outside [154, 359]. That is 64
  // one-sided events, and by the union bound (no independence needed)
  //   P(false failure) <= 64 * 7.5e-12 = 4.8e-10 < 1e-9
  // for a correct generator. A source that cannot produce some digits (top bit
  // cleared, modulo bias, base36 collapse) leaves a bin at ~0 and fails.
  // The same checker is run below on deliberately biased synthetic sources so
  // the bound is shown to catch bias, and the checker's own cases are seeded.
  const N = 4000;
  const binMin = 154;
  const binMax = 359;

  const binsOutOfRange = firstBytes => {
    const high = new Array(16).fill(0);
    const low = new Array(16).fill(0);
    for (const b of firstBytes) {
      high[b >> 4] += 1;
      low[b & 15] += 1;
    }
    return [...high, ...low].filter(c => c < binMin || c > binMax).length;
  };

  const seededBytes = (seed, toByte) => {
    const rng = seededRng(seed);
    return Array.from({ length: N }, () => toByte(rng));
  };

  it('first byte distribution is uniform across all 32 hex-digit bins (false-failure < 1e-9)', () => {
    const firstBytes = [];
    for (let i = 0; i < N; i++) {
      const token = generateRefreshToken({ userId: 'abc' });
      const decoded = jwt.verify(token, testJwtSecret, { algorithms: ['HS256'] });
      firstBytes.push(parseInt(decoded.random.slice(0, 2), 16));
    }
    expect(binsOutOfRange(firstBytes)).toBe(0);
  });

  it('the uniformity check accepts a uniform source and rejects biased first bytes', () => {
    const uniform = seededBytes(0x5eed, rng => Math.floor(rng() * 256));
    expect(binsOutOfRange(uniform)).toBe(0);
    // Top bit always cleared: high digits 8-15 never appear.
    expect(binsOutOfRange(seededBytes(0x5eed, rng => Math.floor(rng() * 256) & 0x7f))).toBeGreaterThan(0);
    // Modulo bias: values 200-255 never appear.
    expect(binsOutOfRange(seededBytes(0x5eed, rng => Math.floor(rng() * 256) % 200))).toBeGreaterThan(0);
    // Legacy Math.random().toString(36) style: a single base36 char (0-35) as the byte.
    expect(binsOutOfRange(seededBytes(0x5eed, rng => Math.floor(rng() * 36)))).toBeGreaterThan(0);
  });
});
