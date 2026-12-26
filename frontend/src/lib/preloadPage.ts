/**
 * Starts a page's code on its way while the sign-in check is still out (Equoria-h7c4n).
 *
 * The routes load their pages lazily, and ProtectedRoute shows a page only once the
 * sign-in answer is in, so the page's code used to be asked for one round trip late. This
 * only fetches code. ProtectedRoute alone decides who sees a page, and a signed-out
 * visitor has at most downloaded a file that is public anyway.
 */
interface EarlyPage {
  name: string;
  address: RegExp;
  load: () => Promise<unknown>;
}

/** The pages players mostly open or refresh the game on. The files are the routes' own. */
export const earlyPages: readonly EarlyPage[] = [
  {
    name: 'StablePage',
    address: /^\/(stable\/?)?$/, // `/stable` only leads on to `/`
    load: () => import('@/pages/stable/StablePage'),
  },
  {
    name: 'HorseDetailPage',
    address: /^\/horses\/\d+\/?$/,
    load: () => import('@/pages/HorseDetailPage'),
  },
  {
    name: 'CompetitionBrowserPage',
    address: /^\/competitions\/?$/,
    load: () => import('@/pages/CompetitionBrowserPage'),
  },
];

/** Asks for the code of the page at the browser's address, if it is one of these. */
export async function preloadPage(pages: readonly EarlyPage[] = earlyPages): Promise<void> {
  const page = pages.find(({ address }) => address.test(window.location.pathname));
  try {
    await page?.load();
  } catch {
    // swallowed-catch: optimistic-rollback — nothing was shown yet; the route asks for the same file and shows its own failure.
  }
}
