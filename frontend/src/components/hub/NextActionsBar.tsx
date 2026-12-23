/**
 * NextActionsBar (Task 23-1)
 *
 * Constellation-model suggestion bar at the top of the Hub dashboard.
 * Server seeds action types + priority; client provides narrative copy.
 * Horizontal scroll on mobile, grid on desktop (1024px+). The horses that need
 * the vet are names in a wrapping group below, never in that scroller: nobody
 * swipes through horses (Stacey, 2026-12-23).
 * Gold accent on highest-priority (priority === 1) action.
 *
 * API: GET /api/v1/next-actions  → NextAction[]
 * Hook: useNextActions()
 */

import { Link } from 'react-router';
import {
  Dumbbell,
  Trophy,
  Heart,
  Star,
  Medal,
  Stethoscope,
  Wheat,
  ChevronRight,
  Gift,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNextActions } from '@/hooks/api/useNextActions';
import { ErrorState } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import type { NextAction } from '@/hooks/api/useNextActions';

/* ─── Narrative copy for each action type ───────────────────────────────── */
const NARRATIVES: Record<NextAction['type'], (_a: NextAction) => string> = {
  train: (a) => (a.horseName ? `${a.horseName} is ready to train!` : 'A horse is ready to train'),
  compete: (a) => (a.horseName ? `Enter ${a.horseName} in a show` : 'Browse open competitions'),
  breed: (a) => (a.horseName ? `${a.horseName} is ready to breed` : 'Check breeding pairs'),
  // Equoria-j765w.3: never "needs enrichment" (grooms do it when the player presses
  // Groom). The hub's GroomingReminder owns grooming; this copy is a fallback only.
  'groom-foal': (a) =>
    a.horseName ? `${a.horseName} is waiting to be groomed` : 'A foal is waiting to be groomed',
  'claim-prize': () => 'You have unclaimed prizes!',
  // Equoria-oey96.28: the server sends how many results are still unread, so
  // the card can name what is actually waiting instead of announcing a flat fact.
  'check-results': (a) => {
    const count = typeof a.metadata?.count === 'number' ? a.metadata.count : 0;
    return count > 1 ? `${count} competition results are waiting` : 'Your results are in';
  },
  // Owner ruling 2026-10-23 (q28): the hub line names the bad health, and adds
  // "and fed" when the horse is hungry (the server sets needsFeeding).
  'visit-vet': (a) =>
    a.horseName
      ? `${a.horseName} is in bad health and needs to be vetted${a.metadata?.needsFeeding === true ? ' and fed' : ''}`
      : 'A horse needs care',
  // Equoria-cn6kt: a horse in critical health also needs feeding.
  feed: (a) => (a.horseName ? `${a.horseName} needs feeding` : 'A horse needs feeding'),
};

const ICONS: Record<NextAction['type'], React.ReactNode> = {
  train: <Dumbbell className="w-5 h-5" />,
  compete: <Trophy className="w-5 h-5" />,
  breed: <Heart className="w-5 h-5" />,
  'groom-foal': <Star className="w-5 h-5" />,
  'claim-prize': <Gift className="w-5 h-5" />,
  // A ribbon, not the trophy that compete already wears — the two cards can sit
  // side by side and must not read as the same errand.
  'check-results': <Medal className="w-5 h-5" />,
  'visit-vet': <Stethoscope className="w-5 h-5" />,
  feed: <Wheat className="w-5 h-5" />,
};

const actionLinks: Record<NextAction['type'], string> = {
  train: '/training',
  compete: '/competitions',
  // Breeding starts from a stallion's page (owner ruling q89); the stable lists them.
  breed: '/stable',
  // The horse's own Care area (owner ruling q67), never Groom Quarters.
  'groom-foal': '/horses',
  'claim-prize': '/competitions',
  // Equoria-oey96.28: the results surface, not the browse-competitions list.
  'check-results': '/competition-results',
  'visit-vet': '/vet',
  // Feeding happens on the horse's own page (its action bar).
  feed: '/horses',
};

function hrefOf(action: NextAction): string {
  if (!action.horseId) return actionLinks[action.type];
  if (action.type === 'feed') return `/horses/${action.horseId}`;
  if (action.type === 'groom-foal') return `/horses/${action.horseId}#care`;
  return `${actionLinks[action.type]}?horseId=${action.horseId}`;
}

/* ─── ActionCard ────────────────────────────────────────────────────────── */
interface ActionCardProps {
  action: NextAction;
  isTopPriority: boolean;
}

function ActionCard({ action, isTopPriority }: ActionCardProps) {
  const narrative = NARRATIVES[action.type]?.(action) ?? action.type;
  const icon = ICONS[action.type];

  return (
    <Link
      to={hrefOf(action)}
      className={cn(
        'flex-shrink-0 w-48 lg:w-auto',
        'flex flex-col items-start gap-2 p-4 rounded-xl',
        'transition-all duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-info)]',
        isTopPriority
          ? [
              'border border-[var(--gold-primary)] bg-[var(--alpha-gold-primary-10)]',
              'hover:bg-[var(--alpha-gold-ember-18)] hover:shadow-[0_0_16px_var(--alpha-gold-ember-30)]',
            ].join(' ')
          : [
              'glass-panel-subtle',
              'hover:border-[var(--alpha-gold-ember-40)] hover:bg-[rgba(10,22,40,0.6)]',
            ].join(' ')
      )}
      aria-label={narrative}
    >
      <span
        className={cn(
          'rounded-lg p-2',
          isTopPriority
            ? 'text-[var(--gold-primary)] bg-[var(--alpha-gold-ember-15)]'
            : 'text-[var(--status-info)] bg-[rgba(58,111,221,0.12)]'
        )}
      >
        {icon}
      </span>

      <p
        className={cn(
          'text-sm leading-snug',
          isTopPriority ? 'text-[var(--gold-light)] font-medium' : 'text-[var(--text-primary)]'
        )}
      >
        {narrative}
      </p>

      <ChevronRight
        className={cn(
          'w-4 h-4 self-end',
          isTopPriority ? 'text-[var(--gold-primary)]' : 'text-[var(--text-muted)]'
        )}
      />
    </Link>
  );
}

/* ─── Horses that need the vet ──────────────────────────────────────────── */
/**
 * Every horse that needs the vet, by name (Equoria-iua97). The owner's sentence
 * (q28) is said once above the names it is true of, so a large stable stays
 * short; each link still speaks the whole of it.
 */
function VetLines({ actions }: { actions: NextAction[] }) {
  const isHungry = (action: NextAction) => action.metadata?.needsFeeding === true;
  const groups = [
    { need: 'to be vetted', horses: actions.filter((action) => !isHungry(action)) },
    { need: 'to be vetted and fed', horses: actions.filter(isHungry) },
  ].filter((group) => group.horses.length > 0);

  return (
    <div className="space-y-3">
      {groups.map(({ need, horses }) => (
        <div key={need}>
          <p className="flex items-center gap-2 mb-2 text-sm text-[var(--text-primary)]">
            <Stethoscope
              className="w-4 h-4 flex-shrink-0 text-[var(--status-info)]"
              aria-hidden="true"
            />
            In bad health and {horses.length === 1 ? 'needs' : 'need'} {need}
          </p>
          <ul className="flex flex-wrap gap-2">
            {horses.map((action) => (
              <li key={action.horseId ?? 'global'} className="max-w-full">
                <Link
                  to={hrefOf(action)}
                  aria-label={NARRATIVES['visit-vet'](action)}
                  className={cn(
                    'inline-flex items-center justify-center min-h-11 min-w-11 max-w-full px-3 py-1',
                    'rounded-lg text-sm transition-all duration-150',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-info)]',
                    action.priority === 1
                      ? 'border border-[var(--gold-primary)] bg-[var(--alpha-gold-primary-10)] text-[var(--gold-light)] hover:bg-[var(--alpha-gold-ember-18)]'
                      : 'glass-panel-subtle text-[var(--text-primary)] hover:border-[var(--alpha-gold-ember-40)]'
                  )}
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {action.horseName ?? 'A horse'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// Grooming reminders come from GroomingReminder (every horse with a groom not yet
// groomed today, foals first; Equoria-akwyn), shown beside this bar, so the
// server's foal-only groom-foal suggestions are not repeated here as cards.
const shownOnBar = (action: NextAction) => action.type !== 'groom-foal';

interface NextActionsBarProps {
  /**
   * Only the horses that need the vet, for Home's welcome states
   * (Equoria-iua97): nothing while loading or when there are none.
   */
  vetOnly?: boolean;
}

export function NextActionsBar({ vetOnly = false }: NextActionsBarProps) {
  const { data: allActions, isLoading, error, refetch } = useNextActions();
  const actions = allActions?.filter(
    vetOnly ? (action) => action.type === 'visit-vet' : shownOnBar
  );

  if (isLoading) {
    if (vetOnly) return null;
    return (
      <div
        className="flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-4 lg:overflow-visible"
        role="status"
        aria-busy="true"
        aria-label="Loading next actions"
      >
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="flex-shrink-0 w-48 lg:w-auto h-28 glass-panel-subtle rounded-xl animate-pulse"
          />
        ))}
      </div>
    );
  }

  // ERROR before EMPTY (doctrine §1): a failed read is not "nothing to suggest".
  // A failed 60s refresh keeps the last good list on screen rather than blanking it.
  if (error && !actions) {
    const { title, message, retryable } = userMessageFor(error);
    return (
      <section aria-label="Suggested next actions">
        <ErrorState
          title={title}
          message={message}
          retry={retryable ? { label: 'Try Again', onClick: () => void refetch() } : undefined}
          className="py-2"
          focusOnMount={false}
        />
      </section>
    );
  }

  // Genuine zero-action success: the resting line (Story 23.1 AC, literal copy).
  if (!actions?.length) {
    if (vetOnly) return null;
    return (
      <section aria-label="Suggested next actions">
        <p className="glass-panel-subtle rounded-xl px-4 py-3 text-sm text-[var(--text-secondary)]">
          Your stable is resting — check back soon.
        </p>
      </section>
    );
  }

  const vetLines = actions.filter((action) => action.type === 'visit-vet');
  const cards = actions.filter((action) => action.type !== 'visit-vet');

  return (
    <section aria-label="Suggested next actions">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)] mb-3 font-[var(--font-body)]">
        Next Actions
      </h2>
      <div className="space-y-4">
        {cards.length > 0 && (
          <div className="flex gap-3 overflow-x-auto pb-2 scroll-area-celestial lg:grid lg:grid-cols-4 lg:overflow-visible">
            {cards.map((action) => (
              <ActionCard
                key={`${action.type}-${action.horseId ?? 'global'}`}
                action={action}
                isTopPriority={action.priority === 1}
              />
            ))}
          </div>
        )}
        {vetLines.length > 0 && <VetLines actions={vetLines} />}
      </div>
    </section>
  );
}
