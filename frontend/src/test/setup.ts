/**
 * Vitest Test Setup
 *
 * Global test configuration and matchers.
 */

import '@testing-library/jest-dom';
import 'jest-canvas-mock';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeAll, afterAll } from 'vitest';
import { noteSignedOut } from '@/lib/keptPage';
import { dropSignOut } from '@/lib/pendingSignOut';
import { server } from './msw/server';

// Equoria-t1isr: under full-suite parallel load (4 fork workers + a busy
// machine) testing-library's default 1000ms waitFor/findBy window starves —
// unrelated waitFor-heavy suites rotate red across identical-tree runs,
// failing at ~1010ms. 5000ms gives headroom under contention; an unloaded
// run is unaffected (polling resolves as soon as the condition holds).
// This changes patience, never assertions — a genuinely-broken condition
// still fails, just 4s later.
configure({ asyncUtilTimeout: 5000 });

// Cleanup after each test. A page lasts as long as its document (lib/keptPage.ts), and
// a test file has only one: the next test starts with nobody on the page, not hidden,
// and no log-out that waits (lib/pendingSignOut.ts).
afterEach(() => {
  cleanup();
  noteSignedOut();
  dropSignOut();
  delete document.documentElement.dataset.hidePage;
});

// Test Memory Budget (laptop-wide rule, 2026-12-02): on this 16 GB laptop a test
// process once grew to 14-22 GB and Windows killed the running sessions. The
// heap limit does not cover native memory, so after every test fail once the
// whole process's resident set passes 1.5 GB. Fix the leak; never raise the
// limit. GitHub's runners (CI set) are not this laptop and are not guarded.
const testRssLimitBytes = 1.5 * 1024 ** 3;
if (!process.env.CI) {
  afterEach((context) => {
    const rss = process.memoryUsage().rss;
    if (rss > testRssLimitBytes) {
      throw new Error(
        `Test memory guard: this process holds ${Math.round(rss / 1024 ** 2)} MB (limit 1536 MB) after ` +
          `${context.task.name}. Close what the test opened; do not raise the limit.`
      );
    }
  });
}

// Suppress console logs during tests
global.console.log = () => {};
global.console.debug = () => {};
global.console.info = () => {};

// MSW setup for API mocking in tests
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

// Mock ResizeObserver
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver = ResizeObserverMock;
