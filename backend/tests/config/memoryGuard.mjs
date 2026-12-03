/**
 * Test memory guard (laptop-wide "Test Memory Budget" rule, 2026-12-02).
 *
 * On 2026-12-02 a test process on this 16 GB laptop grew to 14-22 GB and Windows
 * killed the running sessions. `--max-old-space-size` and Jest's
 * workerIdleMemoryLimit only watch the V8 heap; native memory (the Prisma
 * query engine, Buffers) sits outside it. So after every test this guard reads
 * the whole process's resident set size and fails the test once it passes
 * 1.5 GB, naming the file and test. A leak then fails loudly at about 1.5 GB
 * instead of taking the machine down.
 *
 * Fix the leak (close what the test opened, share one instance per file);
 * never raise the limit to get a pass.
 *
 * Loaded by every Jest setup file (tests/setup.mjs, __tests__/setup.mjs,
 * tests/config/setupTests.mjs) and directly as a setup file by the root
 * config's unit project.
 */
import { afterEach, expect } from '@jest/globals';

export const testRssLimitBytes = 1.5 * 1024 ** 3;

const megabytes = bytes => Math.round(bytes / 1024 ** 2);

/**
 * The failure message when `rss` is over the limit, else null.
 *
 * @param {number} rss - bytes
 * @param {{ testPath?: string, currentTestName?: string }} [where]
 * @returns {string|null}
 */
export function memoryGuardFailure(rss, where = {}) {
  if (!(rss > testRssLimitBytes)) {
    return null;
  }
  const test = [where.testPath, where.currentTestName].filter(Boolean).join(' > ');
  return (
    `Test memory guard: this process holds ${megabytes(rss)} MB (limit ${megabytes(testRssLimitBytes)} MB)` +
    `${test ? ` after ${test}` : ''}. Close what the test opened; do not raise the limit.`
  );
}

let installed = false;

/**
 * Register the after-each check once per test file. The rule protects this
 * laptop; GitHub's runners (CI set) have their own memory and are not guarded.
 */
export function installMemoryGuard() {
  if (installed || process.env.CI) {
    return;
  }
  installed = true;
  afterEach(() => {
    const failure = memoryGuardFailure(process.memoryUsage().rss, expect.getState());
    if (failure) {
      throw new Error(failure);
    }
  });
}

installMemoryGuard();
