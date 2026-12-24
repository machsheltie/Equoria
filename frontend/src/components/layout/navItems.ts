/**
 * navItems — the one source of truth for Equoria's main menu.
 *
 * Owner ruling 2026-10-28 (decisions page q249, Equoria-m5ml8), with her same-day
 * addition that News and Guide belong under Community: the menu is five groups —
 * Home, World, Community, Marketplace and Compete. Grooms, Riders and Trainers
 * sit in the Marketplace because they are all for hire. A destination is listed
 * only once its page exists; Parades joined Compete once their tab could take a
 * real entry end to end (Equoria-6y89o). Seasonal Events (the weekly tasks) sits under Compete, owner ruling
 * Q-DESK-589. Breeding Specialist and Bridleway Clothiers have
 * live World pages per owner ruling 2026-12-07 (BF-02-WORLD-DESTINATIONS).
 *
 * Shared by BottomNav (persistent 5-realm bottom ribbon across desktop and
 * mobile, Equoria-rouwz / codex2.png), RealmSubmenu (attached submenu tray
 * including the painted WORLD location gallery), and NavPanel (mobile full menu).
 */

import {
  Home,
  Building2,
  Package,
  Trophy,
  Globe,
  ShoppingCart,
  BarChart3,
  MessageSquare,
  Search,
  Landmark,
  UsersRound,
  Users,
  User,
  Settings,
  Newspaper,
  BookOpen,
  Stethoscope,
  Hammer,
  Store,
  Wheat,
  Dumbbell,
  Gem,
  HeartHandshake,
  Scissors,
  Shirt,
  Flag,
  Crown,
  Sparkles,
  PersonStanding,
  UserRound,
  GraduationCap,
  Medal,
  Ribbon,
  CalendarDays,
  Flower2,
  type LucideIcon,
  Handshake,
} from 'lucide-react';
import { sortWorldPlaces } from '@/constants/worldPlaces';

export interface NavItem {
  name: string;
  /** A path, optionally with a query (e.g. a tab of a shared page). */
  href: string;
  Icon: LucideIcon;
  /** Mobile-first abbreviation used on bottom-tab labels */
  shortName?: string;
  /** Optional scene artwork used in the attached WORLD submenu gallery (codex2.png). */
  artwork?: string;
  /** Optional fallback painted gradient when a location has no dedicated artwork yet. */
  artworkGradient?: string;
}

export type NavRealmId = 'home' | 'world' | 'community' | 'marketplace' | 'compete';

export interface NavRealm {
  id: NavRealmId;
  name: string;
  /** Compact mobile label on narrow phone screens (e.g., "Market" per codex2.png §9). */
  shortName?: string;
  Icon: LucideIcon;
  /** The realm's own page, when it has one. Compete has none: it only opens its menu. */
  href?: string;
  /** Optional scene artwork for the realm's own entry card in the attached WORLD gallery. */
  overviewArtwork?: string;
  items: NavItem[];
}

export const navRealms: NavRealm[] = [
  {
    id: 'home',
    name: 'Home',
    // Home stays a page (owner ruling q96): the stable (Q-DESK-1108 A), listed by its name.
    href: '/',
    Icon: Home,
    items: [
      { name: 'Stable', href: '/', Icon: Building2, shortName: 'Stable' },
      { name: 'Staff', href: '/staff', Icon: UsersRound },
      { name: 'Inventory', href: '/inventory', Icon: Package },
      { name: 'Bank', href: '/bank', Icon: Landmark },
      { name: 'Settings', href: '/settings', Icon: Settings },
      { name: 'Profile', href: '/profile', Icon: User },
    ],
  },
  {
    id: 'world',
    name: 'World',
    href: '/world',
    Icon: Globe,
    overviewArtwork: '/images/equoriavisitorscenter.webp',
    items: sortWorldPlaces([
      {
        name: 'Vet Clinic',
        href: '/vet',
        Icon: Stethoscope,
        artwork: '/images/veterinarian.webp',
      },
      {
        name: 'Farrier',
        href: '/farrier',
        Icon: Hammer,
        artwork: '/images/farriershop.webp',
      },
      {
        name: 'Tack Shop',
        href: '/tack-shop',
        Icon: Store,
        artwork: '/images/tackstoreclerk.webp',
      },
      {
        name: 'Feed Shop',
        href: '/feed-shop',
        Icon: Wheat,
        artwork: '/images/feedstore.webp',
      },
      {
        name: 'Bridleway Clothiers',
        href: '/bridleway-clothiers',
        Icon: Shirt,
        artwork: '/images/bridlewayclothiers.webp',
      },
      {
        name: 'Training Center',
        href: '/training',
        Icon: Dumbbell,
        artwork: '/images/bg-stable.webp',
      },
      {
        name: 'Breeding Specialist',
        href: '/breeding-specialist',
        Icon: HeartHandshake,
        artwork: '/images/breedingspecialist.webp',
      },
      {
        name: 'Premium Shop',
        href: '/premium-shop',
        Icon: Gem,
        artworkGradient: 'var(--world-gradient-premium)',
      },
      {
        name: 'Leathersmith',
        href: '/crafting',
        Icon: Scissors,
        artwork: '/assets/art/farrier.webp',
      },
    ]),
  },
  {
    id: 'community',
    name: 'Community',
    href: '/community',
    Icon: Users,
    items: [
      { name: 'Message Boards', href: '/message-board', Icon: MessageSquare },
      { name: 'Clubs', href: '/clubs', Icon: Flag },
      // Owner ruling 2026-12-04 (Equoria-h3b6u / BF-02): Messages stays in the
      // top HUD bar; Community lists Player Search in its place.
      { name: 'Player Search', href: '/players', Icon: Search },
      { name: 'Leaderboards', href: '/leaderboards', Icon: BarChart3 },
      // Its own page; /my-stable redirects there (stable agent, Equoria-631wc).
      { name: 'Hall of Fame', href: '/hall-of-fame', Icon: Crown },
      // Equoria-wbt8l: News, where While You Were Away's "Okay" leads.
      { name: 'News', href: '/news', Icon: Newspaper },
      // Equoria-kd2dd: the new player guide, right after News (owner ruling q20).
      { name: 'Guide', href: '/guide', Icon: BookOpen },
    ],
  },
  {
    id: 'marketplace',
    name: 'Marketplace',
    shortName: 'Market',
    href: '/marketplace',
    Icon: ShoppingCart,
    items: [
      { name: 'Horse Trader', href: '/marketplace/horse-trader', Icon: Handshake },
      { name: 'Horse Marketplace', href: '/marketplace/horses', Icon: ShoppingCart },
      { name: 'Grooms', href: '/grooms', Icon: Sparkles },
      { name: 'Riders', href: '/riders', Icon: PersonStanding },
      { name: 'Trainers', href: '/trainers', Icon: GraduationCap },
    ],
  },
  {
    id: 'compete',
    name: 'Compete',
    Icon: Medal,
    items: [
      { name: 'Ridden Shows', href: '/competitions', Icon: Trophy },
      { name: 'Conformation Shows', href: '/competitions?tab=conformation', Icon: Ribbon },
      { name: 'Parades', href: '/competitions?tab=parades', Icon: Flower2 },
      // Equoria-m1wpx (owner ruling Q-DESK-589): the month's theme and weekly tasks.
      { name: 'Seasonal Events', href: '/seasonal-events', Icon: CalendarDays },
    ],
  },
];

/** Every destination in menu order — the list a flat reading of the menu walks. */
export const navDestinations: NavItem[] = navRealms.flatMap((realm) => realm.items);

/**
 * Helpers used by active-state indicators.
 */
export function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href.startsWith('#')) return false;
  return pathname.startsWith(href.split('?')[0]);
}

/**
 * The one menu link that marks where the player is. A link with a query (a tab
 * of a shared page) matches only when the address carries the same values, and
 * the most specific match wins — so /marketplace/horses lights Horse Marketplace,
 * not Marketplace as well, and ?tab=conformation lights Conformation Shows, not
 * Ridden Shows.
 */
export function currentMenuHref(
  pathname: string,
  search: string,
  hrefs: readonly string[]
): string | undefined {
  const params = new URLSearchParams(search);
  let best: { href: string; score: number } | undefined;
  for (const href of hrefs) {
    const [path, query = ''] = href.split('?');
    if (!isRouteActive(pathname, path)) continue;
    const wanted = [...new URLSearchParams(query)];
    if (wanted.some(([key, value]) => params.get(key) !== value)) continue;
    const score = path.length * 10 + wanted.length;
    if (!best || score > best.score) best = { href, score };
  }
  return best?.href;
}

/**
 * The dressing room (Equoria-e31ko.1, Q-DESK-607): HOME > Avatar. It is not in the fixed
 * list above because it only appears once the dressing room is open; a closed room never
 * shows as a dead menu entry.
 */
export const avatarNavItem: NavItem = { name: 'Avatar', href: '/avatar', Icon: UserRound };

/** A realm's places as the menu shows them: Home gains Avatar once the dressing room is open. */
export function realmPlaces(realm: NavRealm, avatarOpen: boolean): NavItem[] {
  return realm.id === 'home' && avatarOpen ? [...realm.items, avatarNavItem] : realm.items;
}

/** The realm's own page, unless one of its places leads there and is listed already. */
export function overviewHref({ href, items }: NavRealm): string | undefined {
  return items.some((item) => item.href === href) ? undefined : href;
}

/** The links the menu matches the current address against. */
export function menuHrefs(avatarOpen: boolean): string[] {
  return avatarOpen ? [...navMenuHrefs, avatarNavItem.href] : navMenuHrefs;
}

/** Every link the main menu shows: each realm's own page, then its places. */
export const navMenuHrefs: string[] = navRealms.flatMap((realm) => {
  const own = overviewHref(realm);
  return [...(own ? [own] : []), ...realm.items.map((item) => item.href)];
});

/** The realm the player is in: the one whose page or places holds the current link. */
export function currentRealmId(pathname: string, search: string): NavRealmId | undefined {
  const href = currentMenuHref(pathname, search, navMenuHrefs);
  if (!href) return undefined;
  return navRealms.find(
    (realm) => realm.href === href || realm.items.some((item) => item.href === href)
  )?.id;
}
