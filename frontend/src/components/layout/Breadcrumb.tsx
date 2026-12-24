/**
 * Breadcrumb — route-aware trail in the current legacy hub-spoke shell.
 *
 * The former Section 07 is retired; these rules describe current behavior and
 * do not authorize the hub-spoke model for future UX work.
 * Rules:
 * - Hub (/): no breadcrumb shown
 * - Spoke pages: "Home > Training"
 * - Detail pages: "Home > Stable > HorseName", "Horse" until the name is read
 * - Mobile (<768px): collapsed to "< Back" link; none on the horse page, whose own
 *   "Back to Horse List" returns to the list as she left it (Equoria-ooh8s)
 */

import type { ReactNode } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
import { useNameOfHorse } from '@/hooks/api/useNameOfHorse';
import { isUnnamed } from '@/lib/horseNamePolicy';

/** Override href for segments that don't have their own route */
const routeHrefOverride: Record<string, string> = {
  horses: '/stable',
};

/** Full-path label overrides — checked before segment lookup to resolve ambiguous segments */
const pathLabelOverrides: Record<string, string> = {
  '/marketplace/horses': 'Horse Marketplace',
  '/marketplace/horse-trader': 'Horse Trader',
};

/** Map route segments to display names */
const routeLabels: Record<string, string> = {
  // D-27 (DECISIONS.md §10): /stable → "Stable"; /hall-of-fame → "Hall of Fame" (Equoria-vb1n0)
  stable: 'Stable',
  training: 'Training',
  competitions: 'Competitions',
  breeding: 'Breeding',
  world: 'World',
  marketplace: 'Marketplace',
  community: 'Community',
  players: 'Player Search',
  messages: 'Messages',
  riders: 'Riders',
  staff: 'Staff',
  leaderboards: 'Leaderboards',
  settings: 'Settings',
  profile: 'Profile',
  bank: 'Bank',
  inventory: 'Inventory',
  horses: 'Stable',
  grooms: 'Grooms',
  trainers: 'Trainers',
  'message-board': 'Message Board',
  clubs: 'Clubs',
  'hall-of-fame': 'Hall of Fame',
  'feed-shop': 'Feed Shop',
  'tack-shop': 'Tack Shop',
  'premium-shop': 'Premium Shop',
  farrier: 'Farrier',
  veterinarian: 'Veterinarian',
  'competition-browser': 'Competitions',
  'forgot-password': 'Forgot Password',
  'reset-password': 'Reset Password',
  'verify-email': 'Verify Email',
  steward: "The Steward's Office",
  legal: 'Legal',
  terms: 'Terms of Service',
  privacy: 'Privacy Policy',
  support: 'Support',
  equip: 'Equip',
  'allocate-stats': 'Allocate Stats',
};

interface Crumb {
  label: ReactNode;
  href: string;
}

/** The horse's name; a plain word while it is loading or the horse has none. */
function HorseCrumbName({ id }: { id: number }) {
  const name = useNameOfHorse(id);
  return <>{name && !isUnnamed(name) ? name : 'Horse'}</>;
}

export function Breadcrumb() {
  const location = useLocation();
  const isHorsePage = useMatch('/horses/:id') !== null;
  const segments = location.pathname.split('/').filter(Boolean);

  // Hub — no breadcrumb
  if (segments.length === 0) return null;

  const crumbs: Crumb[] = [];
  let path = '';

  for (const segment of segments) {
    path += `/${segment}`;
    const horseId = /^\/horses\/(\d+)$/.exec(path)?.[1];
    const label = horseId ? (
      <HorseCrumbName id={Number(horseId)} />
    ) : (
      pathLabelOverrides[path] || routeLabels[segment] || decodeURIComponent(segment)
    );
    const href = routeHrefOverride[segment] || path;
    crumbs.push({ label, href });
  }

  // Parent for mobile back link
  const parentCrumb = crumbs.length > 1 ? crumbs[crumbs.length - 2] : { label: 'Home', href: '/' };

  return (
    <>
      {/* Mobile: "< Back" link */}
      {!isHorsePage && (
        <nav aria-label="Back navigation" className="md:hidden">
          <Link
            to={parentCrumb.href}
            className="flex items-center gap-1 text-[0.8rem] text-[var(--text-secondary)] hover:text-[var(--gold-primary)] transition-colors"
          >
            <span>&lsaquo;</span>
            {/* A horse's name may be one long word. */}
            <span className="min-w-0 [overflow-wrap:anywhere]">{parentCrumb.label}</span>
          </Link>
        </nav>
      )}

      {/* Desktop: full breadcrumb trail */}
      <nav aria-label="Breadcrumb" className="hidden md:block">
        <ol className="flex items-center gap-0 text-[0.8rem] list-none p-0 m-0">
          <li>
            <Link
              to="/"
              className="text-[var(--text-secondary)] hover:text-[var(--gold-primary)] transition-colors"
            >
              Home
            </Link>
          </li>
          {crumbs.map((crumb, i) => {
            const isLast = i === crumbs.length - 1;
            return (
              <li key={crumb.href} className="flex items-center">
                <span className="mx-2 text-[var(--text-muted)] opacity-50">&rsaquo;</span>
                {isLast ? (
                  <span className="text-[var(--text-primary)]">{crumb.label}</span>
                ) : (
                  <Link
                    to={crumb.href}
                    className="text-[var(--text-secondary)] hover:text-[var(--gold-primary)] transition-colors"
                  >
                    {crumb.label}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
