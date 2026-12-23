/**
 * RefineRoster — the steward's board (Equoria-1sx3d.8; wireframe F4).
 *
 * One set of filters, shown two ways. On a computer a board hangs from the barn
 * wall beside the horses and each choice works at once. On a phone or tablet it
 * is a view of its own: nothing changes until "Show 6 of 22 horses", and Cancel,
 * "← Roster" and Back leave the roster as it was, down to the scroll place.
 *
 * Give it to RosterFrame as `refineRoster`; the frame places it and keeps what a
 * phone view covers out of reach. The page keeps `open` in its link, so Back
 * closes it. Not used by the live page yet; Equoria-1sx3d.9 puts it on /stable.
 */
import React from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { lockBodyScroll } from '@/components/ui/dialogPresence';
import type { HorseCardData } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';
import type { RosterChoices, RosterMode } from '@/lib/rosterOrder';
import {
  clearRosterChoices,
  narrowRoster,
  refineOptions,
  type RosterBarnWords,
} from '@/lib/rosterRefine';
import { RefineControls, type RefineControlsProps } from './RefineControls';
import '@/styles/horsePage.css';
import './refine.css';

/**
 * Wide enough for the board beside three bays. In em, so that a player with very
 * large text gets the full view instead of a board of broken words.
 */
export function useRefineIsBoard(): boolean {
  return useMediaQuery('(min-width: 64em)');
}

export interface RefineRosterProps {
  /** For `controlsId` on the Refine control. */
  id: string;
  open: boolean;
  onClose: () => void;
  /** The Refine control: focus goes back to it. */
  refineButton: React.RefObject<HTMLButtonElement | null>;
  /** The open barn, in words, and all the horses in it. */
  barn: RosterBarnWords;
  horses: HorseCardData[];
  /** Every horse the player has: the choices come from these. */
  stable: HorseCardData[];
  mode: RosterMode;
  /** The page sorts from its own control, so no Order is offered here. */
  sortsElsewhere?: boolean;
  choices: RosterChoices;
  onChange: (choices: RosterChoices) => void;
  /** Undefined until the riders have been read. */
  assignments: RiderAssignment[] | undefined;
  ridersFailed?: boolean;
  onRetryRiders?: () => void;
}

export function RefineRoster({ open, ...props }: RefineRosterProps) {
  const isBoard = useRefineIsBoard();
  const title = React.useRef<HTMLHeadingElement>(null);
  // The phone's choices before they are applied. Kept here, so that turning a
  // tablet round and back does not lose them, until something is chosen beside
  // the board: that is newer, and applying these would undo it.
  const [draft, setDraft] = React.useState<RosterChoices | null>(null);
  if (!open && draft) setDraft(null);
  const dropDraft = React.useCallback(() => setDraft(null), []);

  const { refineButton } = props;
  const shown = open ? (isBoard ? 'board' : 'view') : null;
  const lastShown = React.useRef(shown);
  React.useLayoutEffect(() => {
    const before = lastShown.current;
    lastShown.current = shown;
    if (before === shown) return;
    // Focus is on nothing when what held it has just gone.
    const isLost = !document.activeElement || document.activeElement === document.body;
    if (shown) {
      if (!before || isLost) title.current?.focus();
    } else if (isLost) {
      // Never scrolls: closing gives the roster back exactly where it was.
      refineButton.current?.focus({ preventScroll: true });
    }
  }, [shown, refineButton]);

  if (!shown) return null;
  return isBoard ? (
    <RefineBoard {...props} title={title} onChanged={dropDraft} />
  ) : (
    <RefineView {...props} title={title} draft={draft ?? props.choices} onDraft={setDraft} />
  );
}

type PresentationProps = Omit<RefineRosterProps, 'open'> & {
  title: React.RefObject<HTMLHeadingElement | null>;
};

function useControls(
  {
    stable,
    horses,
    assignments,
    mode,
    sortsElsewhere,
    ridersFailed,
    onRetryRiders,
  }: PresentationProps,
  choices: RosterChoices
): Pick<RefineControlsProps, 'choices' | 'options' | 'hasOrder' | 'riders'> {
  const options = React.useMemo(
    () => refineOptions(stable, horses, choices, assignments),
    [stable, horses, choices, assignments]
  );
  return {
    choices,
    options,
    hasOrder: mode === 'portrait' && !sortsElsewhere,
    riders: {
      status: assignments ? 'ready' : ridersFailed ? 'failed' : 'loading',
      onRetry: onRetryRiders,
    },
  };
}

/** The computer's board. `onChanged` hears of every new choice, made here or beside it. */
function RefineBoard({ onChanged, ...props }: PresentationProps & { onChanged: () => void }) {
  const { id, title, onClose, choices, onChange } = props;
  const titleId = React.useId();
  const controls = useControls(props, choices);

  // By their words: the page makes the object anew each time it draws.
  const chosen = JSON.stringify([choices.filters, choices.search, choices.order]);
  const chosenAtFirst = React.useRef(chosen);
  React.useEffect(() => {
    if (chosen !== chosenAtFirst.current) onChanged();
  }, [chosen, onChanged]);

  // Escape closes it from anywhere on the roster: the horses beside it are in use.
  React.useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const { target } = event;
      if (target instanceof Element && target.closest('[role="dialog"], [role="menu"]')) return;
      // The first Escape empties a search field, as the browser does.
      if (target instanceof HTMLInputElement && target.type === 'search' && target.value) return;
      onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <section id={id} className="refine-board" aria-labelledby={titleId}>
      <div className="refine-board__beam">
        <h2 ref={title} id={titleId} className="refine-title" tabIndex={-1}>
          Refine Roster
        </h2>
        <button type="button" className="roster-control" onClick={onClose}>
          Close Board
        </button>
      </div>
      <RefineControls {...controls} onChange={onChange} hasSearch={false}>
        <button
          type="button"
          className="roster-control refine-clear"
          onClick={() => onChange(clearRosterChoices(choices))}
        >
          Clear All
        </button>
      </RefineControls>
    </section>
  );
}

/** The phone's and tablet's view. */
function RefineView({
  draft,
  onDraft,
  ...props
}: PresentationProps & { draft: RosterChoices; onDraft: (choices: RosterChoices) => void }) {
  const { id, title, onClose, onChange, barn, horses, assignments } = props;
  const titleId = React.useId();
  const controls = useControls(props, draft);
  const left = React.useMemo(
    () => narrowRoster(horses, draft, assignments).length,
    [horses, draft, assignments]
  );
  const total = horses.length;

  // The roster stays where it is under this view, for Cancel to come back to.
  React.useLayoutEffect(() => lockBodyScroll(), []);

  return (
    <section id={id} className="refine-view" aria-labelledby={titleId}>
      <div className="refine-view__top">
        <button type="button" className="roster-control" onClick={onClose}>
          <span aria-hidden="true">←</span> <span className="roster-spoken">Back to</span> Roster
        </button>
        <h2 ref={title} id={titleId} className="refine-title" tabIndex={-1}>
          Refine Roster
        </h2>
        <button
          type="button"
          className="roster-control"
          onClick={() => onDraft(clearRosterChoices(draft))}
        >
          Clear <span className="roster-spoken">all filters and search</span>
        </button>
      </div>

      <div className="refine-view__wall">
        <p className="refine-view__barn">
          <strong>{barn.title}</strong> · {total.toLocaleString()}{' '}
          {total === 1 ? 'horse' : 'horses'}
        </p>
        <RefineControls {...controls} onChange={onDraft} hasSearch />
      </div>

      <div className="refine-view__foot">
        <p className="roster-spoken" role="status">
          {left.toLocaleString()} of {total.toLocaleString()} horses
        </p>
        <button
          type="button"
          className="horse-page-button horse-page-button--primary horse-page-button--wide"
          onClick={() => {
            onChange(draft);
            onClose();
          }}
        >
          {left === total && total > 1
            ? `Show all ${total.toLocaleString()} horses`
            : `Show ${left.toLocaleString()} of ${total.toLocaleString()} ${total === 1 ? 'horse' : 'horses'}`}
        </button>
        <button
          type="button"
          className="horse-page-button horse-page-button--quiet horse-page-button--wide"
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
