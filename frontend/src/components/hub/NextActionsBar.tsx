/**
 * NextActionsBar (Task 23-1): the horses that need the vet, for the first visits to
 * the stable page (Equoria-iua97). They are names in a wrapping group, never a row
 * that scrolls sideways: nobody swipes through horses (Stacey, 2026-12-23). The
 * server suggests more than this (`NextAction`); only `visit-vet` is shown.
 *
 * API: GET /api/v1/next-actions  → NextAction[]
 * Hook: useNextActions()
 */

import { Link } from 'react-router';
import { Stethoscope } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNextActions } from '@/hooks/api/useNextActions';
import { ErrorState } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import type { NextAction } from '@/hooks/api/useNextActions';

// Owner ruling 2026-10-23 (q28): the line names the bad health, and adds
// "and fed" when the horse is hungry (the server sets needsFeeding).
const isHungry = (action: NextAction) => action.metadata?.needsFeeding === true;
const sentenceOf = (action: NextAction) =>
  action.horseName
    ? `${action.horseName} is in bad health and needs to be vetted${isHungry(action) ? ' and fed' : ''}`
    : 'A horse needs care';

/**
 * Every horse that needs the vet, by name. The owner's sentence (q28) is said once
 * above the names it is true of, so a large stable stays short; each link still
 * speaks the whole of it.
 */
function VetLines({ actions }: { actions: NextAction[] }) {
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
                  to={action.horseId ? `/vet?horseId=${action.horseId}` : '/vet'}
                  aria-label={sentenceOf(action)}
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

/** Nothing while loading, or when no horse needs the vet. */
export function NextActionsBar() {
  const { data, isLoading, error, refetch } = useNextActions();
  const actions = data?.filter((action) => action.type === 'visit-vet');

  if (isLoading) return null;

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

  if (!actions?.length) return null;

  return (
    <section aria-label="Suggested next actions">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)] mb-3 font-[var(--font-body)]">
        Next Actions
      </h2>
      <VetLines actions={actions} />
    </section>
  );
}
