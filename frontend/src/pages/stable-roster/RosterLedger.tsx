/**
 * RosterLedger — the stable page's list view (Q-DESK-1108 A; Equoria-7ho8q.6.8):
 * every horse a line, every fact a column. A real table at every size, never cards.
 *
 * It scrolls inside its own space, from wherever it stands down to the bottom menu.
 * The headings stay at the top and the horse at the left. Rows are drawn a hundred
 * at a time as they come near; sorting always covers all of them.
 *
 * Give it the horses of the open tab, after filters and search, in any order, and
 * `place` from useRosterView. With no horses it draws nothing: the page says why.
 * No live page uses it yet; Equoria-7ho8q.6.9 does.
 */
import React from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { ListPlaceKeeper } from '@/hooks/useRosterView';
import type { HorseCardData } from '@/lib/api-client';
import {
  ledgerColumnNames,
  ledgerColumns,
  nextLedgerOrder,
  sortLedger,
  type LedgerColumn,
  type LedgerOrder,
} from '@/lib/rosterOrder';
import type { RosterListPlace } from '@/lib/rosterPlace';
import type { RosterStateRanks, RosterStates } from '@/lib/rosterStates';
import { ledgerColumnLooks, ledgerPhoneColumns } from './ledgerColumnLooks';
import { LedgerRow } from './LedgerRow';
import '../stable/stableScene.css';
import './ledger.css';

const rowsPerStep = 100;

export interface RosterLedgerProps<Horse extends HorseCardData> {
  horses: Horse[];
  /** The three words for a horse. */
  statesOf: (horse: Horse) => RosterStates;
  /** Where those three answers come in the order (rosterStateRanks). */
  ranksOf: (horse: Horse) => RosterStateRanks;
  order: LedgerOrder;
  onOrderChange: (order: LedgerOrder) => void;
  /**
   * Where it was left, for a return to it, and what the player asked to see.
   * Without this it starts at the top, and again only for a new order.
   */
  place?: ListPlaceKeeper;
}

/** How many rows to draw: a step at first, and one more each time the end comes near. */
function useDrawnRows(
  total: number,
  listKey: string,
  scrollRef: React.RefObject<HTMLElement | null>,
  endRef: React.RefObject<HTMLElement | null>
): [number, (rows: number) => void] {
  const [drawn, setDrawn] = React.useState({ listKey, rows: rowsPerStep });
  const rows = drawn.listKey === listKey ? drawn.rows : rowsPerStep;
  const hasMore = rows < total;

  React.useEffect(() => {
    if (!hasMore || !endRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setDrawn({ listKey, rows: rows + rowsPerStep });
        }
      },
      // Only how far down counts. The mark at the end is one screen wide, so the
      // sides reach far enough to find it however far the columns are pushed.
      { root: scrollRef.current, rootMargin: '0px 100000px 800px' }
    );
    observer.observe(endRef.current);
    return () => observer.disconnect();
  }, [hasMore, listKey, rows, scrollRef, endRef]);

  const drawAtLeast = (least: number) => {
    if (least > rows) setDrawn({ listKey, rows: least });
  };
  return [Math.min(rows, total), drawAtLeast];
}

/**
 * Keeps where the list is scrolled to, and puts it back on a return. What the
 * player asks for anew (`listKey`) starts at the top; a horse that joins or leaves
 * by itself, as one just fed leaves Needs Care, does not. Another player starts at
 * the first column too.
 */
function useListPlace(
  place: ListPlaceKeeper | undefined,
  listKey: string,
  scrollRef: React.RefObject<HTMLElement | null>,
  drawn: number,
  total: number,
  drawAtLeast: (rows: number) => void
) {
  const seen = React.useRef<{ listKey: string; visit?: number; player?: number }>(null);
  const wanted = React.useRef<RosterListPlace>(undefined);
  const visit = place?.visit;
  const player = place?.player;

  React.useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { listKey, visit, player };
    if (!before || before.visit !== visit) wanted.current = place?.read();
    else if (before.listKey !== listKey) {
      wanted.current = undefined;
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    }
    if (before && before.player !== player && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      scrollRef.current.scrollLeft = 0;
    }
    if (!wanted.current || !scrollRef.current) return;
    // The rows it was scrolled down to come first; this runs again once they are drawn.
    const { top, left, rows } = wanted.current;
    if (drawn < Math.min(rows, total)) {
      drawAtLeast(rows);
      return;
    }
    wanted.current = undefined;
    scrollRef.current.scrollTop = top;
    scrollRef.current.scrollLeft = left;
  });

  React.useEffect(() => {
    const scroll = scrollRef.current;
    if (!place || !scroll) return undefined;
    const keep = () => place.keep({ top: scroll.scrollTop, left: scroll.scrollLeft, rows: drawn });
    scroll.addEventListener('scroll', keep, { passive: true });
    return () => scroll.removeEventListener('scroll', keep);
  }, [place, scrollRef, drawn]);
}

/**
 * Tells ledger.css how far down the page the list starts, so that it can end above
 * the bottom menu whatever stands over it and however large the player's text is.
 */
function useStart(ledgerRef: React.RefObject<HTMLElement | null>) {
  // After every drawing: the page may have put another line above the list.
  React.useLayoutEffect(() => {
    const ledger = ledgerRef.current;
    if (!ledger) return undefined;
    const measure = () => {
      const start = ledger.getBoundingClientRect().top + window.scrollY;
      ledger.style.setProperty('--roster-ledger-start', `${Math.ceil(start)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    let part: Element | null = ledger;
    while (part && part !== document.body) {
      let above = part.previousElementSibling;
      for (; above; above = above.previousElementSibling) observer.observe(above);
      part = part.parentElement;
    }
    return () => observer.disconnect();
  });
}

/** Marks which sides have columns out of sight, for the soft edges in ledger.css. */
function useSoftEdges(
  ledgerRef: React.RefObject<HTMLElement | null>,
  scrollRef: React.RefObject<HTMLElement | null>
) {
  React.useLayoutEffect(() => {
    const ledger = ledgerRef.current;
    const scroll = scrollRef.current;
    if (!ledger || !scroll) return;
    const update = () => {
      // The bar's width first: the Bad-health line gives way to it (ledger.css).
      const bar = scroll.offsetWidth - scroll.clientWidth;
      ledger.style.setProperty('--roster-ledger-bar', `${bar}px`);
      const { scrollLeft, clientWidth, scrollWidth } = scroll;
      ledger.toggleAttribute('data-more-left', scrollLeft > 1);
      ledger.toggleAttribute('data-more-right', scrollLeft + clientWidth < scrollWidth - 1);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scroll);
    scroll.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      scroll.removeEventListener('scroll', update);
    };
  }, [ledgerRef, scrollRef]);
}

function LedgerHeading({
  column,
  order,
  onOrderChange,
}: { column: LedgerColumn } & Pick<RosterLedgerProps<HorseCardData>, 'order' | 'onOrderChange'>) {
  const { heading, kind } = ledgerColumnLooks[column];
  const name = ledgerColumnNames[column];
  const direction = order.column === column ? order.direction : undefined;
  return (
    <th
      scope="col"
      aria-sort={direction}
      className={
        column === 'horse'
          ? 'roster-ledger__heading roster-ledger__heading--horse'
          : `roster-ledger__heading roster-ledger__heading--${kind}`
      }
    >
      <button
        type="button"
        className="roster-ledger__sort"
        onClick={() => onOrderChange(nextLedgerOrder(order, column))}
      >
        {heading === name ? (
          heading
        ) : (
          <>
            <span aria-hidden="true" title={name}>
              {heading}
            </span>
            <span className="roster-spoken">{name}</span>
          </>
        )}
        <span className="roster-ledger__mark" data-direction={direction} aria-hidden="true" />
      </button>
    </th>
  );
}

function LedgerTable<Horse extends HorseCardData>({
  horses,
  statesOf,
  ranksOf,
  order,
  onOrderChange,
  place,
}: RosterLedgerProps<Horse>) {
  const ledgerRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const endRef = React.useRef<HTMLDivElement>(null);
  const captionId = React.useId();
  const isComputer = useMediaQuery('(min-width: 1024px)');

  const { column: sortedColumn, direction } = order;
  const rows = React.useMemo(
    () =>
      sortLedger(horses, { column: sortedColumn, direction }, ranksOf).map((horse) => ({
        horse,
        states: statesOf(horse),
      })),
    [horses, statesOf, ranksOf, sortedColumn, direction]
  );

  const listKey = `${sortedColumn} ${direction} ${place?.choice ?? ''}`;
  const [drawn, drawAtLeast] = useDrawnRows(rows.length, listKey, scrollRef, endRef);
  useStart(ledgerRef);
  useListPlace(place, listKey, scrollRef, drawn, rows.length, drawAtLeast);
  useSoftEdges(ledgerRef, scrollRef);

  const columns = isComputer ? ledgerColumns : ledgerPhoneColumns;
  const factColumns = React.useMemo(() => columns.slice(1), [columns]);
  const widthOf = (column: LedgerColumn) => {
    const { width, phoneWidth } = ledgerColumnLooks[column];
    const drawnWidth = `${isComputer ? width : (phoneWidth ?? width)}rem`;
    // Wide enough for a finger where there is one (ledger.css). With very large text
    // no column is wider than the space beside the horse.
    return `min(max(${drawnWidth}, var(--roster-ledger-least)), 50cqi)`;
  };
  const factsWidth = factColumns.map(widthOf).join(' + ');

  // Left to itself the browser leaves a heading half behind the horse column. So:
  // first the line or heading clear inside the Ledger, then the Ledger itself
  // clear of the pinned row and the bottom menu.
  const handleFocus = ({ target }: React.FocusEvent<HTMLDivElement>) => {
    if (!target.matches(':focus-visible')) return;
    const nearest: ScrollIntoViewOptions = { block: 'nearest', inline: 'nearest' };
    // The whole line: another column's words can make it taller than its link.
    const part = target.closest('tbody tr') ?? target;
    if (part !== scrollRef.current) part.scrollIntoView(nearest);
    ledgerRef.current?.scrollIntoView(nearest);
  };

  return (
    <div
      ref={ledgerRef}
      className="roster-ledger"
      style={{ '--roster-ledger-facts': factsWidth } as React.CSSProperties}
      onFocus={handleFocus}
    >
      <div
        ref={scrollRef}
        className="roster-ledger__scroll"
        role="region"
        aria-labelledby={captionId}
        // Scrolls both ways, so the arrow keys must be able to reach it.
        tabIndex={0}
      >
        <table className="roster-ledger__table" aria-rowcount={rows.length + 1}>
          <caption id={captionId} className="roster-spoken">
            Horse ledger
          </caption>
          <colgroup>
            <col className="roster-ledger__horse-column" />
            {factColumns.map((column) => (
              <col key={column} style={{ width: widthOf(column) }} />
            ))}
          </colgroup>
          <thead>
            <tr aria-rowindex={1}>
              {columns.map((column) => (
                <LedgerHeading
                  key={column}
                  column={column}
                  order={order}
                  onOrderChange={onOrderChange}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, drawn).map(({ horse, states }, index) => (
              <LedgerRow
                key={horse.id}
                horse={horse}
                states={states}
                columns={factColumns}
                sortedColumn={sortedColumn}
                rowIndex={index + 2}
              />
            ))}
          </tbody>
        </table>
        {drawn < rows.length && (
          <div ref={endRef} className="roster-ledger__end" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

export function RosterLedger<Horse extends HorseCardData>(props: RosterLedgerProps<Horse>) {
  return props.horses.length > 0 ? <LedgerTable {...props} /> : null;
}
