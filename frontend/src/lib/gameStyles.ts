/**
 * Puts the built game's stylesheet on (Equoria-f0wo0).
 *
 * The build links to it for no medium (vite.config.ts), so that index.html can say that
 * the game is slow while the stylesheet is still out. The game must not be drawn before
 * this is done. While the stylesheet does not come this never ends: the card of index.html
 * comes by itself and offers Try Again. When it is known to be missing, as after a deploy,
 * the page reloads once, and if that has just been done the card comes at once
 * (Equoria-sne4j). The dev server has no such link.
 */
import { slowPageMs } from '@/components/ui/SlowPage';
import { reloadOnceForNewBuild } from './staleBuildReload';

function hasCome(link: HTMLLinkElement): boolean {
  try {
    return Boolean(link.sheet?.cssRules.length);
  } catch {
    // swallowed-catch: optimistic-rollback — Chromium and Safari's engine refuse a look at the rules when the connection broke off: it has not come, and the player is told.
    return false;
  }
}

/** True when the stylesheet is here, false when it will not come. */
function arrival(link: HTMLLinkElement): Promise<boolean> {
  return new Promise((resolve) => {
    const answer = () => resolve(hasCome(link));
    // It may have failed before this script ran, and then no event follows. Browsers leave
    // such a link a sheet without rules, and none at all while the stylesheet is still out.
    // Only a file that is not the one the page was built with leaves none in Chromium and
    // Safari's engine: there the card comes by itself.
    if (link.sheet) answer();
    link.addEventListener('load', answer);
    link.addEventListener('error', answer);
  });
}

/**
 * Not once the card is due: a reload would take it from under her hand, and a line that
 * stalls and breaks off each time would reload for ever. Nor without a connection: the
 * browser would put its own page there.
 */
function mayReload(): boolean {
  return performance.now() < slowPageMs && navigator.onLine;
}

/** The card of index.html without its 15 seconds. */
function showCardNow(): void {
  document.querySelector('.wait-screen--boot')?.classList.remove('wait-screen--boot');
}

export async function putOnGameStyles(): Promise<void> {
  const links = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"][media="not all"]'
  );
  await Promise.all(
    [...links].map(async (link) => {
      if (!(await arrival(link))) {
        if (!(mayReload() && reloadOnceForNewBuild())) showCardNow();
        await new Promise(() => {}); // the game never starts without its looks
      }
      // On the sheet and not the link: a link whose medium changes may load anew.
      link.sheet!.media.mediaText = 'all';
    })
  );
}
