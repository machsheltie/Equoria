/**
 * StablePage — the player's stable (Equoria-7ho8q.6.13), from Stacey's approved
 * pictures (Q-DESK-1108 A): the name plate, the barn at night, and all of the horses
 * under it at once, in tabs, as cards or as a list, with Tonight's Care beside them on
 * a wide screen and in a sheet on a narrower one.
 *
 * It is the page at `/`; the old address /stable leads here (StableRedirect).
 */
import React from 'react';
import { Link } from 'react-router';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { rosterViewNames, rosterViewSpent } from '@/hooks/useRosterArrival';
import { rosterBarnWords } from '@/lib/rosterRefine';
import { RosterLedger } from '@/pages/stable-roster/RosterLedger';
import { RosterNoMatch } from '@/pages/stable-roster/RosterNoMatch';
import { CareSheet } from './CareSheet';
import { careFoldId, CareSide, careTitleId } from './CareSide';
import { FirstVisitCard } from './FirstVisitCard';
import { careSideMedia } from './stableArt';
import { StableBarns } from './StableBarns';
import { StableHorseCard } from './StableHorseCard';
import { StablePlate } from './StablePlate';
import { StableScene } from './StableScene';
import { StableTools } from './StableTools';
import { useCareFold } from './useCareFold';
import { useStablePage } from './useStablePage';
import './stablePage.css';

type Stable = ReturnType<typeof useStablePage>;

/** About a tall screen of cards: more would only make the page longer for a moment. */
const blankCount = 16;
/** How long after the view turns a second click belongs to the first. */
const doubleClickMs = 400;
/** How long a press on a link, where the player has just opened Tonight's Care, belongs to that. */
const samePlaceMs = 1000;
const samePlacePx = 8;

/**
 * The view switch moves as the view turns, and Refine, a sort list or a horse comes to
 * stand under the pointer, as it does when Tonight's Care folds away: the second half of
 * a double click must not press that, however slow the player's computer lets it be. Where
 * the folded strip was pressed, a care link comes to stand (Equoria-f0wo0): a second press
 * there is not for the link either. A key's press has no click count, and always counts.
 */
function useSecondClickGuard(look: string, isCareFolded: boolean) {
  const turned = React.useRef({ look, isCareFolded, at: -Infinity });
  /** The first press of the click, double or not, that is under way, held back or not. */
  const first = React.useRef({ at: -Infinity, x: 0, y: 0 });
  /** The press that last opened Tonight's Care. */
  const opening = React.useRef({ at: -Infinity, x: 0, y: 0 });
  React.useLayoutEffect(() => {
    const was = turned.current;
    if (was.look === look) return;
    const at = performance.now();
    turned.current = { look, isCareFolded, at };
    const hasOpened = was.isCareFolded && !isCareFolded;
    opening.current = { ...first.current, at: hasOpened ? at : -Infinity };
  }, [look, isCareFolded]);
  return (event: React.MouseEvent) => {
    if (event.detail === 0) return;
    const now = performance.now();
    if (event.type === 'mousedown' && event.detail === 1) {
      first.current = { at: now, x: event.clientX, y: event.clientY };
    }
    const { at } = turned.current;
    const { x, y, at: openedAt } = opening.current;
    const isSecondHalf = event.detail > 1 && at > first.current.at;
    const isSamePlace =
      now - openedAt < samePlaceMs &&
      Math.hypot(event.clientX - x, event.clientY - y) < samePlacePx &&
      (event.target as Element).closest('a') !== null;
    if (now - at >= doubleClickMs && !isSecondHalf && !isSamePlace) return;
    if ((event.target as Element).closest('.stable-switch')) return;
    event.preventDefault();
    event.stopPropagation();
  };
}

/**
 * Focus goes back to the horse the player opened, or to the horses when that one is
 * gone, once they are drawn again; not when the player has already put it elsewhere.
 */
function useFocusOpenedHorse(
  { visit, openedHorse }: Stable['view'],
  panel: React.RefObject<HTMLElement | null>,
  isDrawn: boolean
) {
  const doneFor = React.useRef<number>(undefined);
  React.useEffect(() => {
    if (!isDrawn || openedHorse === undefined || doneFor.current === visit) return undefined;
    // After the frame that puts the page's scroll back (useRosterView).
    const frame = window.requestAnimationFrame(() => {
      doneFor.current = visit;
      if (document.activeElement !== document.body) return;
      const horse = panel.current?.querySelector<HTMLElement>(`a[href="/horses/${openedHorse}"]`);
      (horse ?? panel.current)?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isDrawn, openedHorse, visit, panel]);
}

/**
 * Leaves with its message, also when coming back to the tab reads again by itself: the
 * horses take its focus. `onPress` finds focus a place of its own first.
 */
function TryAgain({ onPress }: { onPress: () => void }) {
  const button = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    const own = button.current;
    const panel = own?.closest<HTMLElement>('.stable-panel');
    return () => {
      if (own && document.activeElement === own) panel?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <button ref={button} type="button" className="stable-pill stable-pill--press" onClick={onPress}>
      Try Again
    </button>
  );
}

function Message({
  title,
  children,
  onRetry,
}: {
  title: string;
  children?: React.ReactNode;
  /** Only for something that failed: it is read out at once. */
  onRetry?: () => void;
}) {
  return (
    <div className="stable-message" role={onRetry && 'alert'}>
      <h2 className="stable-message__title">{title}</h2>
      {children}
      {onRetry && <TryAgain onPress={onRetry} />}
    </div>
  );
}

function Blanks({ isList }: { isList: boolean }) {
  return (
    <>
      <p className="stable-spoken" role="status">
        Loading your horses
      </p>
      {isList ? (
        <div className="stable-blank-list" aria-hidden="true" />
      ) : (
        <ul className="stable-cards" aria-hidden="true">
          {Array.from({ length: blankCount }, (_, i) => (
            <li key={i} className="stable-blank">
              <span className="stable-blank__arch" />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** What an open tab, barn or link says when it holds no horse at all. */
function NobodyHere({ view }: { view: Stable['view'] }) {
  const { arrival, ownBarn, barn } = view;
  const words = rosterBarnWords(barn, ownBarn?.name);
  if (arrival.view) {
    const onList = arrival.horses?.length ?? 0;
    if (onList === 0) {
      return (
        <Message title="No horses on this list">
          <p>{rosterViewSpent[arrival.view]}</p>
        </Message>
      );
    }
    return (
      <Message title={`No ${words.many}${words.place} on this list`}>
        <p>
          {onList === 1
            ? 'The one horse on this list is waiting under All.'
            : `All ${onList.toLocaleString()} horses on this list are waiting under All.`}
        </p>
      </Message>
    );
  }
  return (
    <Message title={`No ${words.many}${words.place} yet`}>
      <p>
        {ownBarn
          ? 'Choose Move a Horse to bring one in.'
          : 'You have no horses in this category yet.'}
      </p>
    </Message>
  );
}

function NoHorses() {
  return (
    <Message title="Your stalls are ready">
      <p>Buy your first horse to get started.</p>
      <div className="stable-message__links">
        <Link to="/marketplace/horse-trader" className="stable-pill stable-pill--press">
          Horse Trader
        </Link>
        <Link to="/marketplace/horses" className="stable-pill stable-pill--press">
          Horse Marketplace
        </Link>
      </div>
    </Message>
  );
}

/** The horses, or why there are none. `onRetry` first finds focus another place. */
function Horses({
  stable,
  onRetry,
}: {
  stable: Stable;
  onRetry: (read: () => void) => () => void;
}) {
  const { view, inBarn, shown, isList } = stable;
  const { arrival, filters, search, portraitOrder: order, riderAssignments } = view;
  if (stable.horsesFailed) {
    return (
      <Message title="Your horses could not be loaded" onRetry={onRetry(stable.retryHorses)} />
    );
  }
  if (stable.isWaiting) return <Blanks isList={isList} />;
  if (arrival.view && arrival.error) {
    return <Message title="This list could not be loaded" onRetry={onRetry(arrival.retry)} />;
  }
  if (!inBarn?.length) return <NobodyHere view={view} />;
  if (shown.length === 0) {
    return (
      <RosterNoMatch
        barn={rosterBarnWords(view.barn, view.ownBarn?.name)}
        horses={inBarn}
        choices={{ filters, search, order }}
        onChange={view.setChoices}
        assignments={riderAssignments}
        now={stable.now}
      />
    );
  }
  if (isList) {
    return (
      <RosterLedger
        horses={shown}
        statesOf={stable.statesOf}
        ranksOf={stable.ranksOf}
        order={view.ledgerOrder}
        onOrderChange={view.setLedgerOrder}
        place={view.listPlace}
      />
    );
  }
  return (
    <ul className="stable-cards" aria-label="Horses">
      {shown.map((horse) => (
        <li key={horse.id}>
          <StableHorseCard
            horse={horse}
            trainable={stable.trainableOf.get(horse.id)}
            now={stable.now}
          />
        </li>
      ))}
    </ul>
  );
}

const StablePage = () => {
  const stable = useStablePage();
  const { view, horses, horsesFailed, user, isList } = stable;
  const hasCareRoom = useMediaQuery(careSideMedia);
  const panel = React.useRef<HTMLDivElement>(null);
  // Whose sheet it is: another player signing in finds it closed.
  const { player } = view.listPlace;
  const [sheetOf, setSheetOf] = React.useState<number | null>(null);
  const openSheet = () => setSheetOf(player);
  const closeSheet = React.useCallback(() => setSheetOf(null), []);

  const hasNoHorses = horses?.length === 0;
  const hasCare = !horsesFailed && !hasNoHorses;
  const isCareBeside = hasCare && hasCareRoom && !isList;
  const [isCareFolded, foldCare] = useCareFold(user?.id);
  // On a wide screen the list has the whole width, and the sheet does not open.
  const hasSkip = hasCare && !view.refineOpen && (isCareBeside || !hasCareRoom);
  const barnName = view.ownBarn?.name;
  const hasHorsesInPanel = !stable.isWaiting && !view.arrival.error && stable.shown.length > 0;

  const guard = useSecondClickGuard(`${view.mode} ${isCareFolded}`, isCareFolded);
  useFocusOpenedHorse(view, panel, !!horses && !stable.isWaiting);
  // The pressed button leaves with its message: the horses take focus.
  const onRetry = (read: () => void) => () => {
    panel.current?.focus({ preventScroll: true });
    read();
  };
  const focusFirstTab = () =>
    document.querySelector<HTMLElement>('.stable-tabs [role="tab"]')?.focus();
  // One of the player's own barns has no tab, and a player with no horses has none.
  const focusHorses = () =>
    (
      document.querySelector<HTMLElement>('.stable-tabs [aria-selected="true"]') ??
      panel.current ??
      document.querySelector<HTMLElement>('.stable-message a')
    )?.focus();

  const care = {
    horses,
    horsesFailed,
    shows: stable.shows,
    showsFailed: stable.showsFailed,
    onRetryShows: stable.retryShows,
    onSeeAll: stable.showNeedsCare,
    now: stable.now,
  };

  return (
    <div
      className="stable-page"
      data-care-beside={isCareBeside || undefined}
      // Refine is as wide as the open side: while it is open, the horses make room.
      data-care-folded={(isCareBeside && isCareFolded && !view.refineOpen) || undefined}
      onMouseDownCapture={guard}
      onClickCapture={guard}
    >
      {hasSkip &&
        (isCareBeside ? (
          <a
            href={`#${careTitleId}`}
            className="stable-skip"
            onClick={(event) => {
              // The address holds the page's choices: it stays as it is.
              event.preventDefault();
              document.getElementById(isCareFolded ? careFoldId : careTitleId)?.focus();
            }}
          >
            Skip to Tonight&apos;s Care
          </a>
        ) : (
          <button type="button" className="stable-skip" aria-haspopup="dialog" onClick={openSheet}>
            Skip to Tonight&apos;s Care
          </button>
        ))}

      <StablePlate
        stableName={user?.stableName}
        level={user?.level}
        avatarUrl={user?.avatarUrl}
        horseCount={horses?.length}
        fed={stable.fed}
        onOpenCare={openSheet}
      />
      {(!isList || hasNoHorses) && <StableScene />}
      {user && (
        <FirstVisitCard
          key={player}
          isNewPlayer={user.completedOnboarding === false}
          firstHorse={horses?.reduce(
            (first, horse) => (first && first.id < horse.id ? first : horse),
            horses[0]
          )}
          onDismissed={focusHorses}
        />
      )}

      <Tabs value={view.barn} onValueChange={view.setBarn}>
        {/* Beside the tabs, and drawn while the page waits: its Try Again keeps focus. */}
        <StableBarns view={view} />
        {hasNoHorses ? (
          <NoHorses />
        ) : (
          <>
            <StableTools
              view={view}
              stable={horses}
              horses={stable.inBarn}
              barnName={barnName}
              ridersFailed={stable.ridersFailed}
              onRetryRiders={stable.retryRiders}
              now={stable.now}
            />
            {view.arrival.view && (
              <div className="stable-summary" data-testid="roster-arrival">
                <p>
                  {rosterViewNames[view.arrival.view]}:{' '}
                  <b>{view.arrival.horses?.length.toLocaleString() ?? '–'}</b> of{' '}
                  {horses?.length.toLocaleString() ?? '–'}
                </p>
                <button
                  type="button"
                  className="stable-summary__clear"
                  onClick={() => {
                    // This button leaves with the line.
                    focusFirstTab();
                    view.showAll();
                  }}
                >
                  Show All Horses
                </button>
              </div>
            )}
            {stable.mayBeOutOfDate && (
              <div className="stable-summary" role="status">
                <p>This list may be out of date.</p>
              </div>
            )}
            <TabsContent
              ref={panel}
              value={view.barn}
              className="stable-panel"
              // Taller than the room between the bars, it cannot be seen whole: the
              // keyboard goes to the horses themselves, and stops here for words alone.
              tabIndex={hasHorsesInPanel ? -1 : 0}
              // One of the player's own barns has no tab to be named by.
              {...(barnName ? { 'aria-label': barnName, 'aria-labelledby': undefined } : {})}
              onClick={(event) => {
                // Followed in the game, that is: a new tab leaves this page as it is.
                if (!event.defaultPrevented) return;
                const link = (event.target as Element).closest('a[href^="/horses/"]');
                const id = /^\/horses\/(\d+)$/.exec(link?.getAttribute('href') ?? '')?.[1];
                if (id) view.noteOpenedHorse(Number(id));
              }}
            >
              <Horses stable={stable} onRetry={onRetry} />
            </TabsContent>
          </>
        )}
      </Tabs>

      {isCareBeside && (
        <CareSide {...care} inert={view.refineOpen} isFolded={isCareFolded} onFold={foldCare} />
      )}
      <CareSheet {...care} open={sheetOf === player} onClose={closeSheet} />
    </div>
  );
};

export default StablePage;
