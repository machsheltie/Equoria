/**
 * Puts the built game's stylesheet on (Equoria-f0wo0).
 *
 * The build links to it for no medium (vite.config.ts), so that index.html can say that
 * the game is slow while the stylesheet is still out. The game must not be drawn before
 * this is done. While the stylesheet does not come, or if it is missing, this never ends:
 * the card of index.html stays and offers Try Again. The dev server has no such link.
 */

/** Chromium gives a stylesheet that failed to load an empty sheet; it has not come. */
const hasCome = (link: HTMLLinkElement) => Boolean(link.sheet?.cssRules.length);

export async function putOnGameStyles(): Promise<void> {
  const links = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"][media="not all"]'
  );
  await Promise.all(
    [...links].map(async (link) => {
      if (!hasCome(link)) await new Promise((resolve) => link.addEventListener('load', resolve));
      // On the sheet and not the link: a link whose medium changes may load anew.
      link.sheet!.media.mediaText = 'all';
    })
  );
}
