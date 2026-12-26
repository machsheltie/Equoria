/**
 * Starts a page's code on its way while the sign-in check is still out (Equoria-h7c4n).
 *
 * The routes load their pages lazily, and ProtectedRoute shows a page only once the
 * sign-in answer is in, so the page's code used to be asked for one round trip late. This
 * only fetches code. ProtectedRoute alone decides who sees a page, and a signed-out
 * visitor has at most downloaded a file that is public anyway.
 */

/**
 * One download per page, shared by the early call and the route.
 *
 * The routes of these pages must use the loaders below, not an `import()` of their own. In
 * the built game only the first `import()` of a page waits for its stylesheets and hears
 * that one is missing; a second one would show the page without them. For the same reason
 * a failed download is kept: the card's Reload starts afresh.
 */
export function sharedLoad<T>(load: () => Promise<T>): () => Promise<T> {
  let started: Promise<T> | undefined;
  return () => (started ??= load());
}

export const loadStablePage = sharedLoad(() => import('@/pages/stable/StablePage'));
export const loadHorseDetailPage = sharedLoad(() => import('@/pages/HorseDetailPage'));
export const loadCompetitionBrowserPage = sharedLoad(
  () => import('@/pages/CompetitionBrowserPage')
);

interface EarlyPage {
  name: string;
  address: RegExp;
  load: () => Promise<unknown>;
}

/** The pages players mostly open or refresh the game on. */
export const earlyPages: readonly EarlyPage[] = [
  {
    name: 'StablePage',
    address: /^\/(stable\/?)?$/, // `/stable` only leads on to `/`
    load: loadStablePage,
  },
  {
    name: 'HorseDetailPage',
    address: /^\/horses\/\d+\/?$/,
    load: loadHorseDetailPage,
  },
  {
    name: 'CompetitionBrowserPage',
    address: /^\/competitions\/?$/,
    load: loadCompetitionBrowserPage,
  },
];

/** Asks for the code of the page at the browser's address, if it is one of these. */
export async function preloadPage(pages: readonly EarlyPage[] = earlyPages): Promise<void> {
  const page = pages.find(({ address }) => address.test(window.location.pathname));
  try {
    await page?.load();
  } catch {
    // swallowed-catch: optimistic-rollback — nothing is shown yet; the route waits on this same download, so its failure reaches the "stable has been updated" card.
  }
}
