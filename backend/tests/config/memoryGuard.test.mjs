/**
 * The test memory guard (laptop-wide "Test Memory Budget" rule, 2026-12-02):
 * a test fails once its process passes 1.5 GB resident, naming the test.
 */
import { describe, it, expect } from '@jest/globals';
import { memoryGuardFailure, testRssLimitBytes } from './memoryGuard.mjs';

describe('test memory guard', () => {
  it('the limit is 1.5 GB', () => {
    expect(testRssLimitBytes).toBe(1536 * 1024 * 1024);
  });

  it('passes at and under the limit', () => {
    expect(memoryGuardFailure(0)).toBeNull();
    expect(memoryGuardFailure(testRssLimitBytes)).toBeNull();
  });

  it('fails over the limit, naming the file and the test', () => {
    const message = memoryGuardFailure(testRssLimitBytes + 1, {
      testPath: 'backend/x.test.mjs',
      currentTestName: 'leaks',
    });
    expect(message).toContain('1536 MB');
    expect(message).toContain('backend/x.test.mjs > leaks');
    expect(memoryGuardFailure(20 * 1024 ** 3)).toContain('20480 MB');
  });

  it('this process is under the limit right now', () => {
    expect(process.memoryUsage().rss).toBeLessThan(testRssLimitBytes);
  });
});
