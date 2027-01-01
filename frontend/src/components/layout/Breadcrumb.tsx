/**
 * Breadcrumb — route-aware trail in the current legacy hub-spoke shell.
 *
 * The former Section 07 is retired; these rules describe current behavior and
 * do not authorize the hub-spoke model for future UX work.
 * Rules:
 * - Hub (/): no breadcrumb shown
 * - Spoke pages: "Home > Training"
 * - Detail pages: "Home > HorseName" ("Home" is the stable, so there is no second link to it,
 *   Equoria-kxevw) and "Home > Trainers > TrainerName"; "Horse" or "Trainer" until the name is read
 * - Only names and authored words: an address segment with no label here is left out, so an id or
 *   route word never shows (owner ruling 2026-10-23)
 * - Mobile (<768px): collapsed to "< Back" link; none on the horse page, whose own
 *   "Back to Horse List" returns to the list as she left it (Equoria-ooh8s)
 */

import { useState, type ReactNode } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
import { useAuth } from '@/contexts/AuthContext';
import { useNameOfHorse } from '@/hooks/api/useNameOfHorse';
import { useTrainerMarketplace, useUserTrainers } from '@/hooks/api/useTrainers';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { decodeAddressText } from '@/lib/utils/decodeAddressText';

/** Full-path label overrides — checked before segment lookup to resolve ambiguous segments */
const pathLabelOverrides: Record<string, string> = {
  '/marketplace/horses': 'Horse Marketplace',
  '/marketplace/horse-trader': 'Horse Trader',
  '/profile/crest': 'Crest Workshop',
  '/news/desk': 'The News Desk',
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
  grooms: 'Grooms',
  trainers: 'Trainers',
  'message-board': 'Message Board',
  clubs: 'Clubs',
  'hall-of-fame': 'Hall of Fame',
  'feed-shop': 'Feed Shop',
  'tack-shop': 'Tack Shop',
  'premium-shop': 'Premium Shop',
  farrier: 'Farrier',
  vet: 'Vet Clinic',
  avatar: 'Avatar',
  'bridleway-clothiers': 'Bridleway Clothiers',
  'breeding-specialist': 'Breeding Specialist',
  crafting: 'Leathersmith Workshop',
  'seasonal-events': 'Seasonal Events',
  'competition-results': 'Competition Results',
  'conformation-shows': 'Conformation Shows',
  prizes: 'Prize History',
  news: 'News',
  guide: 'Guide',
  help: 'Need Help?',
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

/**
 * The trainer's name, from the reads their own page makes; "Trainer" until one answers. A name once
 * read is kept, because a candidate leaves the marketplace list the moment they are hired.
 */
function TrainerCrumbName({
  trainerId,
  marketplaceId,
}: {
  trainerId?: string;
  marketplaceId?: string;
}) {
  const { user } = useAuth();
  const hired = useUserTrainers(trainerId ? (user?.id ?? '') : '');
  const offers = useTrainerMarketplace({ enabled: Boolean(marketplaceId) });
  const trainer = marketplaceId
    ? offers.data?.trainers?.find((t) => t.marketplaceId === marketplaceId)
    : hired.data?.find((t) => String(t.id) === trainerId);
  const found = trainer
    ? ('name' in trainer && trainer.name) || `${trainer.firstName} ${trainer.lastName}`
    : '';
  const [name, setName] = useState('');
  if (found && found !== name) setName(found);
  return <>{found || name || 'Trainer'}</>;
}

/** What one step of the address is called; nothing for a step that has no name of its own. */
function crumbLabel(path: string, segment: string): ReactNode {
  const horseId = /^\/horses\/(\d+)$/.exec(path)?.[1];
  if (horseId) return <HorseCrumbName id={Number(horseId)} />;
  const trainerId = /^\/trainers\/(\d+)$/.exec(path)?.[1];
  if (trainerId) return <TrainerCrumbName key={path} trainerId={trainerId} />;
  const marketplaceId = /^\/trainers\/offers\/([^/]+)$/.exec(path)?.[1];
  if (marketplaceId) return <TrainerCrumbName key={path} marketplaceId={marketplaceId} />;
  if (/^\/competition-results\/[^/]+$/.test(path)) return 'Results';
  if (/^\/message-board\/[^/]+$/.test(path)) return 'Thread';
  // A player's address ends in the name they chose.
  if (/^\/players\/[^/]+$/.test(path)) return decodeAddressText(segment);
  return pathLabelOverrides[path] || routeLabels[segment];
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
    const label = crumbLabel(path, segment);
    if (!label) continue;
    // A trainer's page reached from a horse leads back to Trainers for that horse.
    const toTrainers = path === '/trainers' && location.pathname !== path;
    const horse = toTrainers ? new URLSearchParams(location.search).get('horseId') : null;
    const href = horse && /^[1-9]\d*$/.test(horse) ? `${path}?horseId=${horse}` : path;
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
            <span aria-hidden="true">&lsaquo;</span>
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
                <span aria-hidden="true" className="mx-2 text-[var(--text-muted)] opacity-50">
                  &rsaquo;
                </span>
                {isLast ? (
                  <span aria-current="page" className="text-[var(--text-primary)]">
                    {crumb.label}
                  </span>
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
