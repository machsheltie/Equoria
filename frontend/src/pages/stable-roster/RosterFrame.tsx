/**
 * RosterFrame — the barn the Horse Roster stands in (Equoria-1sx3d.4;
 * wireframes F2, F3 and F7).
 *
 * The title row, the pinned barn rail and utility row, and the timber the
 * horses stand in. It knows nothing about where horses come from: everything
 * arrives as props, and `children` is the collection (Portrait or Ledger).
 * Pieces and sizes are the HORSE ROSTER block in styles/tokens.css.
 *
 * No page uses it: the stable page has StableTools instead (Q-DESK-1108 A), and
 * Equoria-7ho8q.6.10 takes this away.
 */
import React from 'react';
import { Link } from 'react-router';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { LoadingRegion } from '@/components/ui/state';
import { BarnRail, isRosterBarn, type RosterCounts } from './BarnRail';
import { useRefineIsBoard } from './RefineRoster';
import { RosterUtilityRow, type RosterUtilityRowProps } from './RosterUtilityRow';
import '@/styles/horsePage.css';
import './roster.css';

export type RosterStatus = 'loading' | 'failed' | 'noHorses' | 'ready';

export interface RosterFrameProps extends Omit<RosterUtilityRowProps, 'scrolledTitle'> {
  status: RosterStatus;
  /** The open barn: one of the six, or one of the player's own. */
  barn: string;
  onBarnChange: (barn: string) => void;
  /** Horses in each barn. Null while unknown. */
  counts: RosterCounts | null;
  /** The name of the player's own barn when `barn` is one of theirs. */
  ownBarnName?: string;
  /** The row for the player's own barns, above the rail. */
  ownBarns?: React.ReactNode;
  /** The stable's crest banner, at the end of the title row. */
  banner?: React.ReactNode;
  /** Said politely to screen readers when it changes: "6 horses found". */
  announcement?: string;
  /** What went wrong and how to try again, for `failed`. */
  failure?: { message: string; onRetry: () => void };
  /**
   * The Refine Roster, always given: it draws itself while `refine.open`. It
   * stands beside the horses, or covers the roster, by the size of the screen.
   */
  refineRoster?: React.ReactNode;
  children?: React.ReactNode;
}

const noHorseCounts: RosterCounts = {
  all: 0,
  mares: 0,
  stallions: 0,
  colts: 0,
  fillies: 0,
  retired: 0,
};

/** True once the title has gone under the top bar. */
function useTitleScrolledAway(
  titleRef: React.RefObject<HTMLElement | null>,
  pinTopRef: React.RefObject<HTMLElement | null>
): boolean {
  const [away, setAway] = React.useState(false);

  React.useEffect(() => {
    const title = titleRef.current;
    const pinTop = pinTopRef.current;
    if (!title || !pinTop || typeof IntersectionObserver === 'undefined') return;
    let observer: IntersectionObserver | undefined;
    let watched: number | undefined;
    // The probe is as tall as --roster-pin-top, the top bar's height, which can
    // change while the page is open. An observer's margin cannot: make another.
    const watch = () => {
      const topBar = Math.ceil(pinTop.getBoundingClientRect().height);
      if (topBar === watched) return;
      watched = topBar;
      observer?.disconnect();
      observer = new IntersectionObserver(
        (entries) => setAway(!entries[entries.length - 1].isIntersecting),
        { rootMargin: `-${topBar}px 0px 0px 0px` }
      );
      observer.observe(title);
    };
    watch();
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(watch);
    sizes?.observe(pinTop);
    return () => {
      sizes?.disconnect();
      observer?.disconnect();
    };
  }, [titleRef, pinTopRef]);

  return away;
}

/**
 * Keeps two measured heights on the frame: the pinned rows, which grow with the
 * order in words and with larger text, and what stands above them. The CSS uses
 * them so a focused horse is never under the rail (Equoria-1sx3d.7).
 */
function useMeasuredHeights(
  frameRef: React.RefObject<HTMLElement | null>,
  pinnedRef: React.RefObject<HTMLElement | null>,
  aboveRef: React.RefObject<HTMLElement | null>
) {
  React.useLayoutEffect(() => {
    const frame = frameRef.current;
    const pinned = pinnedRef.current;
    const above = aboveRef.current;
    if (!frame || !pinned || !above || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      for (const [name, element] of [
        ['--roster-pinned-height', pinned],
        ['--roster-above-height', above],
      ] as const) {
        frame.style.setProperty(name, `${Math.ceil(element.getBoundingClientRect().height)}px`);
      }
    });
    observer.observe(pinned);
    observer.observe(above);
    return () => observer.disconnect();
  }, [frameRef, pinnedRef, aboveRef]);
}

/** The rows of bays. Two to six across, set by the width of the screen. */
export function RosterBays({
  oneRow = false,
  children,
  ...props
}: { oneRow?: boolean } & Omit<React.HTMLAttributes<HTMLUListElement>, 'className'>) {
  return (
    <ul className={oneRow ? 'roster-bays roster-bays--one-row' : 'roster-bays'} {...props}>
      {children}
    </ul>
  );
}

/**
 * One bay: its length of canopy, a post at each side, and whatever stands in
 * it. Neighbors join into one barn. Inside, use `roster-bay__opening` for the
 * picture and `roster-bay__sill` for the words; with no children it is an empty,
 * unlit bay of the same size.
 */
export function RosterBay({ children }: { children?: React.ReactNode }) {
  return (
    <li className="roster-bay">
      <span className="roster-bay__canopy" aria-hidden="true" />
      {children ?? (
        <>
          <div className="roster-bay__opening roster-bay__opening--unlit" />
          <div className="roster-bay__sill" />
        </>
      )}
    </li>
  );
}

function EmptyBays({ count, oneRow }: { count: number; oneRow?: boolean }) {
  return (
    <RosterBays oneRow={oneRow} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <RosterBay key={index} />
      ))}
    </RosterBays>
  );
}

/** A slate board hung from the canopy, with the unlit bays behind it. */
export function HungBoard({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="roster-board-wall">
        <div className="roster-board">{children}</div>
      </div>
      <EmptyBays count={6} oneRow />
    </>
  );
}

export function RosterFrame({
  status,
  barn,
  onBarnChange,
  counts,
  ownBarnName,
  ownBarns,
  banner,
  announcement,
  failure,
  refineRoster,
  children,
  search,
  ...utility
}: RosterFrameProps) {
  const frameRef = React.useRef<HTMLDivElement>(null);
  const aboveRef = React.useRef<HTMLDivElement>(null);
  const titleRef = React.useRef<HTMLDivElement>(null);
  const pinnedRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const pinTopRef = React.useRef<HTMLSpanElement>(null);
  const scrolledAway = useTitleScrolledAway(titleRef, pinTopRef);
  useMeasuredHeights(frameRef, pinnedRef, aboveRef);

  const isBoard = useRefineIsBoard();
  const isRefining = status === 'ready' && !!refineRoster && !!utility.refine?.open;
  // Under the phone's view nothing can be pressed, reached or read.
  const isCovered = isRefining && !isBoard;

  const shownCounts = status === 'ready' ? counts : status === 'noHorses' ? noHorseCounts : null;
  const total = shownCounts?.all;

  const handleRetry = () => {
    // Try Again disappears while loading; keep the player's place in the page.
    panelRef.current?.focus({ preventScroll: true });
    failure?.onRetry();
  };

  const collection = (
    <>
      {status === 'loading' && (
        <LoadingRegion label="Loading horses" announceText={false}>
          <span className="roster-spoken">Loading horses</span>
          <EmptyBays count={12} />
        </LoadingRegion>
      )}
      {status === 'failed' && (
        <HungBoard>
          <div role="alert">
            <h2 className="roster-board__title">Unable to Load Horses</h2>
            {failure && <p className="horse-page-text">{failure.message}</p>}
          </div>
          {failure && (
            <div className="horse-page-actions">
              <button type="button" className="horse-page-button" onClick={handleRetry}>
                Try Again
              </button>
            </div>
          )}
        </HungBoard>
      )}
      {status === 'noHorses' && (
        <HungBoard>
          <h2 className="roster-board__title">Your stalls are ready</h2>
          <p className="horse-page-text">Bring home your first horse.</p>
          <div className="horse-page-actions">
            <Link
              to="/marketplace/horse-trader"
              className="horse-page-button horse-page-button--primary"
            >
              Horse Trader
            </Link>
            <Link to="/marketplace/horses" className="horse-page-button">
              Horse Marketplace
            </Link>
          </div>
        </HungBoard>
      )}
      {status === 'ready' && children}
    </>
  );

  return (
    <Tabs ref={frameRef} value={barn} onValueChange={onBarnChange} className="roster-frame">
      <span ref={pinTopRef} className="roster-pin-probe" aria-hidden="true" />
      <div ref={aboveRef} inert={isCovered}>
        <div className="roster-title" ref={titleRef}>
          <h1 className="roster-title__name">
            <span className="roster-spoken">Stable:</span> Horse Roster
          </h1>
          <p className="roster-title__count">
            {total === undefined
              ? '—'
              : `${total.toLocaleString()} ${total === 1 ? 'horse' : 'horses'}`}
          </p>
          {banner && <div className="roster-title__banner">{banner}</div>}
        </div>

        {ownBarns && <div className="roster-own-barns">{ownBarns}</div>}
      </div>

      <div
        ref={pinnedRef}
        className="roster-pinned"
        inert={isCovered}
        data-scrolled={scrolledAway || undefined}
        data-no-horses={status === 'noHorses' || undefined}
      >
        <BarnRail barn={barn} counts={shownCounts} />
        {/* With nothing to act on, controls are left out rather than disabled. */}
        {(status === 'ready' || status === 'loading') && (
          <RosterUtilityRow
            {...utility}
            search={status === 'ready' ? search : undefined}
            scrolledTitle={
              scrolledAway
                ? `Horse Roster · ${total === undefined ? '—' : total.toLocaleString()}`
                : undefined
            }
          />
        )}
      </div>

      <p className="roster-spoken" role="status">
        {status === 'ready' ? announcement : ''}
      </p>

      <div className="roster-barn" data-board={(isRefining && isBoard) || undefined}>
        {status === 'ready' && refineRoster}
        {isRosterBarn(barn) ? (
          <TabsContent ref={panelRef} value={barn} className="roster-panel" inert={isCovered}>
            {collection}
          </TabsContent>
        ) : (
          <div
            ref={panelRef}
            className="roster-panel"
            role="region"
            aria-label={ownBarnName ?? 'Your barn'}
            tabIndex={-1}
            inert={isCovered}
          >
            {collection}
          </div>
        )}
      </div>
    </Tabs>
  );
}
