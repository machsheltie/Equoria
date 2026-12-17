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
 *   3) Byte-level distribution (Equoria-zyj4r): a 256-bin chi-square on the
 *      first byte of 16,000 live tokens, and a second 256-bin chi-square pooled
 *      over all 16 bytes of the same tokens. Each fails only above a bound whose
 *      chance of failing a correct generator is about 1e-10 (derivation below).
 *      Seeded synthetic sources show the same checker rejecting top-bit-cleared,
 *      modulo-250, repeated-nibble, skewed-half, constant-prefix and all-byte
 *      modulo-255 defects, and accepting a uniform source.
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
  // chi-square < 343, so a correct generator failed it about one run in several
  // thousand by construction (CI run 50153407665: chi = 351.36).
  //
  // generateRefreshToken reads node:crypto directly (no injectable source), so
  // the live check keeps real crypto, keeps the 256-bin byte-level chi-square,
  // and raises the failure bound until chance cannot trip it:
  //   * Pearson chi-square, 256 bins, df = 255. Upper tail of chi-square(255),
  //     computed from the regularized upper incomplete gamma Q(127.5, x/2):
  //       P(chi >= 425) = 1.2e-10      (P(chi >= 343) = 1.9e-4, the old bound)
  //   * Two checks per run (first byte; all 16 bytes pooled), so by the union
  //     bound P(false failure) <= 2 * 1.2e-10 = 2.4e-10 < 1e-9. This uses the
  //     chi-square approximation to the multinomial statistic, which is the
  //     standard one at these sizes (62.5 and 1,000 expected per bin); the bound
  //     sits 4x under 1e-9 to leave room for that approximation.
  //   * Sample size restores the sensitivity the higher bound costs. At
  //     N = 16,000 first bytes a Monte Carlo of 300 trials per defect against
  //     real crypto bytes caught modulo-250, repeated-nibble, top-bit-cleared,
  //     skew P(<128) = 0.58 and a constant prefix 100% of the time, and a correct
  //     source 0%. The pooled check also caught every all-byte defect, including
  //     modulo-255 and a 0.55 skew, that the first-byte check alone catches rarely.
  // The checker is run below on seeded synthetic sources, so each defect's
  // rejection is deterministic and checked on every run.
  const N = 16000;
  const chiMax = 425;

  const chiSquare = bytes => {
    const counts = new Array(256).fill(0);
    for (const b of bytes) {
      counts[b] += 1;
    }
    const expected = bytes.length / 256;
    return counts.reduce((sum, c) => sum + (c - expected) ** 2 / expected, 0);
  };

  // randoms: array of 32-char hex `random` fields, exactly as the live token carries them.
  const uniformityStats = randoms => {
    const firstBytes = randoms.map(r => parseInt(r.slice(0, 2), 16));
    const allBytes = randoms.flatMap(r => Array.from(Buffer.from(r, 'hex')));
    return { firstByte: chiSquare(firstBytes), pooled: chiSquare(allBytes) };
  };
  const passes = randoms => {
    const stats = uniformityStats(randoms);
    return stats.firstByte < chiMax && stats.pooled < chiMax;
  };

  // A seeded source of N tokens; `mapByte(byte, position, rng)` is the defect.
  const seededRandoms = (seed, mapByte = b => b) => {
    const rng = seededRng(seed);
    return Array.from({ length: N }, () =>
      Buffer.from(Array.from({ length: 16 }, (_, i) => mapByte(Math.floor(rng() * 256), i, rng))).toString('hex'),
    );
  };

  it('byte distribution (first byte and all 16 bytes pooled) is uniform, false-failure ~1e-10', () => {
    const randoms = [];
    for (let i = 0; i < N; i++) {
      const token = generateRefreshToken({ userId: 'abc' });
      randoms.push(jwt.verify(token, testJwtSecret, { algorithms: ['HS256'] }).random);
    }
    const stats = uniformityStats(randoms);
    expect(stats.firstByte).toBeLessThan(chiMax);
    expect(stats.pooled).toBeLessThan(chiMax);
  });

  it('the uniformity check accepts a uniform source', () => {
    expect(passes(seededRandoms(0x5eed))).toBe(true);
    expect(passes(seededRandoms(0xbeef))).toBe(true);
  });

  it.each([
    ['top bit of the first byte cleared', (b, i) => (i === 0 ? b & 0x7f : b)],
    ['first byte modulo 250 (classic modulo bias)', (b, i) => (i === 0 ? b % 250 : b)],
    ['first byte modulo 200', (b, i) => (i === 0 ? b % 200 : b)],
    ['first byte is one nibble repeated (digits uniform, jointly structured)', (b, i) => (i === 0 ? (b & 15) * 17 : b)],
    ['first byte skewed, P(< 128) = 0.58', (b, i, rng) => (i === 0 ? (rng() < 0.58 ? b & 127 : b | 128) : b)],
    ['constant first byte (fixed prefix)', (b, i) => (i === 0 ? 0xab : b)],
    ['one later byte (position 9) top bit cleared', (b, i) => (i === 9 ? b & 0x7f : b)],
    ['every byte modulo 255', b => b % 255],
    ['every byte skewed, P(< 128) = 0.55', (b, i, rng) => (rng() < 0.55 ? b & 127 : b | 128)],
    ['legacy base36 style: every byte a single char code 0-35', b => b % 36],
  ])('the uniformity check rejects: %s', (_name, mapByte) => {
    expect(passes(seededRandoms(0x5eed, mapByte))).toBe(false);
  });
});
