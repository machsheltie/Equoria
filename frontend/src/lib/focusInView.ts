/**
 * Give an element the keyboard's place and scroll only as far as it takes to show it, so
 * what the player was looking at stays put when there is room for both. (A plain focus()
 * centers the element instead.) The page's scroll padding (navigation.css) keeps it clear of
 * the bars.
 */
export function focusInView(element: HTMLElement | null) {
  if (!element) return;
  element.focus({ preventScroll: true });
  // jsdom has no scrollIntoView.
  element.scrollIntoView?.({ block: 'nearest' });
}
