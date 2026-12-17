/**
 * The ten places of the World menu, in the one fixed order the owner ruled
 * (Q-DESK-842 A, 2026-12-17). Equoria Town is the World realm's own page, so it
 * is first by definition; the nine below are the World places in order.
 *
 * Every World list (desktop and phone World menus, the Town page) sorts through
 * this one list, so the order lives in exactly one place.
 */
export const WORLD_PLACE_HREFS: readonly string[] = [
  '/vet',
  '/feed-shop',
  '/tack-shop',
  '/bridleway-clothiers',
  '/training',
  '/breeding-specialist',
  '/farrier',
  '/crafting',
  '/premium-shop',
];

/** Returns the places in WORLD_PLACE_HREFS order; any place not listed goes last, in its given order. */
export function sortWorldPlaces<T extends { href: string }>(places: readonly T[]): T[] {
  const rank = (href: string) => {
    const index = WORLD_PLACE_HREFS.indexOf(href);
    return index === -1 ? WORLD_PLACE_HREFS.length : index;
  };
  return places
    .map((place, position) => ({ place, position }))
    .sort((a, b) => rank(a.place.href) - rank(b.place.href) || a.position - b.position)
    .map(({ place }) => place);
}
