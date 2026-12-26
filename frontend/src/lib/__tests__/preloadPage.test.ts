/**
 * Which page's code the game starts to download beside the sign-in check
 * (Equoria-h7c4n). The real loaders and the real pages; only the failing loader
 * is made up, because a real page file cannot be made to go missing here.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  earlyPages,
  loadCompetitionBrowserPage,
  loadHorseDetailPage,
  loadStablePage,
  preloadPage,
  sharedLoad,
} from '../preloadPage';

afterEach(() => window.history.replaceState(null, '', '/'));

/** The names of the pages asked for at an address, without loading any. */
async function askedForAt(address: string): Promise<string[]> {
  const asked: string[] = [];
  window.history.replaceState(null, '', address);
  await preloadPage(
    earlyPages.map(({ name, address: matches }) => ({
      name,
      address: matches,
      load: async () => asked.push(name),
    }))
  );
  return asked;
}

describe('preloadPage', () => {
  it.each([
    ['/', 'StablePage'],
    ['/?barn=mares&search=meadow', 'StablePage'],
    ['/stable', 'StablePage'],
    ['/stable/', 'StablePage'],
    ['/stable?barn=stallions', 'StablePage'],
    ['/horses/7', 'HorseDetailPage'],
    ['/horses/1234?tab=genetics', 'HorseDetailPage'],
    ['/horses/7/', 'HorseDetailPage'],
    ['/competitions', 'CompetitionBrowserPage'],
    ['/competitions?tab=conformation', 'CompetitionBrowserPage'],
  ])('at %s asks for %s and nothing else', async (address, name) => {
    expect(await askedForAt(address)).toEqual([name]);
  });

  it.each([
    '/login',
    '/register',
    '/onboarding',
    '/steward',
    '/bank',
    '/stables',
    '/horses',
    '/horses/new',
    '/horses/7/equip',
    '/horses/7/allocate-stats',
    '/foals/7',
    '/competitions/7',
    '/no-such-place',
  ])('at %s asks for nothing', async (address) => {
    expect(await askedForAt(address)).toEqual([]);
  });

  it('loads the very pages the routes show', async () => {
    const [stable, horse, shows] = await Promise.all([
      import('@/pages/stable/StablePage'),
      import('@/pages/HorseDetailPage'),
      import('@/pages/CompetitionBrowserPage'),
    ]);
    const loaded = await Promise.all(earlyPages.map(({ load }) => load()));
    expect(loaded).toEqual([stable, horse, shows]);
  }, 60_000);

  it('stays quiet when a page file does not arrive, and leaves the failure to the route', async () => {
    const failure = new TypeError('Failed to fetch dynamically imported module');
    let started = 0;
    const load = sharedLoad(() => {
      started += 1;
      return Promise.reject(failure);
    });
    await expect(
      preloadPage([{ name: 'StablePage', address: /^\/$/, load }])
    ).resolves.toBeUndefined();
    await expect(load()).rejects.toBe(failure);
    expect(started).toBe(1);
  });

  it('gives the route the very download the early call started', async () => {
    for (const { load } of earlyPages) expect(load()).toBe(load());
    expect(earlyPages.map(({ load }) => load)).toEqual([
      loadStablePage,
      loadHorseDetailPage,
      loadCompetitionBrowserPage,
    ]);
    await Promise.all(earlyPages.map(({ load }) => load()));
  }, 60_000);
});
