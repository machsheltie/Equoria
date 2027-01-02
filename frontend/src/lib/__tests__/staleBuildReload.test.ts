/**
 * Stale-build recovery (Equoria-bvddn.32): one guarded reload, never a loop.
 * Real sessionStorage, real window events; only the page reload itself is a
 * recorded function because jsdom cannot navigate.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  installStaleBuildReload,
  isStaleBuildError,
  reloadOnceForNewBuild,
} from '../staleBuildReload';
import { startWait } from '@/components/ui/SlowPage';

beforeEach(() => window.sessionStorage.clear());
afterEach(() => window.sessionStorage.clear());

describe('isStaleBuildError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x/assets/HorsePage-abc.js',
    'error loading dynamically imported module: https://x/assets/a.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/a.css',
  ])('recognises %s', (message) => {
    expect(isStaleBuildError(new TypeError(message))).toBe(true);
  });

  it('recognises a ChunkLoadError by name', () => {
    const error = new Error('boom');
    error.name = 'ChunkLoadError';
    expect(isStaleBuildError(error)).toBe(true);
  });

  it('does not treat an ordinary render error as a stale build', () => {
    expect(isStaleBuildError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isStaleBuildError(null)).toBe(false);
    expect(isStaleBuildError('Failed to fetch dynamically imported module')).toBe(false);
  });
});

describe('reloadOnceForNewBuild', () => {
  it('reloads the first time', () => {
    const reload = vi.fn();
    expect(reloadOnceForNewBuild({ reload, now: 1_000_000 })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('refuses a second reload inside the guard window (no reload loop)', () => {
    const reload = vi.fn();
    reloadOnceForNewBuild({ reload, now: 1_000_000 });
    expect(reloadOnceForNewBuild({ reload, now: 1_010_000 })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('allows another reload once the window has passed (a later deploy)', () => {
    const reload = vi.fn();
    reloadOnceForNewBuild({ reload, now: 1_000_000 });
    expect(reloadOnceForNewBuild({ reload, now: 1_000_000 + 61_000 })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe('installStaleBuildReload', () => {
  it('reloads once when Vite reports a preload error, and stops listening when removed', () => {
    const reload = vi.fn();
    const remove = installStaleBuildReload({ reload });

    window.dispatchEvent(new Event('vite:preloadError'));
    window.dispatchEvent(new Event('vite:preloadError'));
    expect(reload).toHaveBeenCalledTimes(1);

    remove();
    window.sessionStorage.clear();
    window.dispatchEvent(new Event('vite:preloadError'));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('no reload without a connection (Equoria-zc6td)', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('a missing page file does not reload while offline, and does once she is back', () => {
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const reload = vi.fn();
    const remove = installStaleBuildReload({ reload });

    window.dispatchEvent(new Event('vite:preloadError'));
    expect(reload).not.toHaveBeenCalled();

    // The refusal spent nothing: the one reload is still there.
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('vite:preloadError'));
    expect(reload).toHaveBeenCalledTimes(1);
    remove();
  });
});

describe('no reload once the slow-page card is due (Equoria-zc6td)', () => {
  let endWait = () => {};
  const pass = (ms: number) => void vi.advanceTimersByTime(ms);

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    endWait();
    endWait = () => {};
    pass(1_000);
    vi.useRealTimers();
  });

  it('keeps the card when the page file breaks off after 15 seconds', () => {
    const reload = vi.fn();
    endWait = startWait(() => {}, { isNew: true });
    pass(15_000);
    expect(reloadOnceForNewBuild({ reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('still reloads in a tab left open across a deploy', () => {
    const reload = vi.fn();
    pass(3_600_000);
    endWait = startWait(() => {}, { isNew: true });
    pass(500);
    expect(reloadOnceForNewBuild({ reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('a game still starting (Equoria-zc6td)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  /** The module as it loads under index.html's card, before React has drawn. */
  async function asTheGameStarts() {
    const card = document.createElement('div');
    card.className = 'wait-screen wait-screen--boot';
    document.body.append(card);
    vi.resetModules();
    return import('../staleBuildReload');
  }

  it('does not reload for a page file once the card of index.html is up', async () => {
    const { reloadOnceForNewBuild: reloadOnce } = await asTheGameStarts();
    vi.spyOn(performance, 'now').mockReturnValue(15_000);
    const reload = vi.fn();
    expect(reloadOnce({ reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads for a page file that is missing before then', async () => {
    const { reloadOnceForNewBuild: reloadOnce } = await asTheGameStarts();
    vi.spyOn(performance, 'now').mockReturnValue(14_999);
    const reload = vi.fn();
    expect(reloadOnce({ reload })).toBe(true);
  });
});
