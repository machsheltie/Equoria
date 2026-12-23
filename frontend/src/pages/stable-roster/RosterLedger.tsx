/**
 * RosterLedger — the barn's record book: every horse a line, every fact a column
 * (Equoria-1sx3d.7; wireframe F3). A real table at every size, never cards.
 *
 * It scrolls inside its own space, between the pinned rail and the ribbon. The
 * headings stay at the top and the horse at the left. Rows are drawn a hundred at
 * a time as they come near; sorting always covers all of them.
 *
 * Give it the horses of the open barn, inside RosterFrame, with `ledgerSortWords`
 * as the frame's `sortWords`. With no horses it draws nothing: the page says why.
 * Not used by the live page yet; Equoria-1sx3d.9 puts it on /stable.
 */
import React from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { HorseCardData } from '@/lib/api-client';
import {
  ledgerColumnNames,
  ledgerColumns,
  nextLedgerOrder,
  sortLedger,
  type LedgerColumn,
  type LedgerOrder,
} from '@/lib/rosterOrder';
import type { RosterStateRanks, RosterStates } from '@/lib/rosterStates';
import { ledgerColumnLooks, ledgerPhoneColumns } from './ledgerColumnLooks';
import { LedgerRow } from './LedgerRow';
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
}

/** How many rows to draw: a step at first, and one more each time the end comes near. */
function useDrawnRows(
  total: number,
  listKey: string,
  scrollRef: React.RefObject<HTMLElement | null>,
  endRef: React.RefObject<HTMLElement | null>
): number {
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

  return Math.min(rows, total);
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
      const { scrollLeft, clientWidth, scrollWidth, offsetWidth } = scroll;
      ledger.toggleAttribute('data-more-left', scrollLeft > 1);
      ledger.toggleAttribute('data-more-right', scrollLeft + clientWidth < scrollWidth - 1);
      ledger.style.setProperty('--roster-ledger-bar', `${offsetWidth - clientWidth}px`);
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

  // A new order, or other horses, starts at the top. A refresh of the same ones does not.
  const listKey = `${sortedColumn} ${direction} ${horses.map(({ id }) => id).join()}`;
  const drawn = useDrawnRows(rows.length, listKey, scrollRef, endRef);
  const topKey = React.useRef(listKey);
  React.useLayoutEffect(() => {
    if (topKey.current === listKey) return;
    topKey.current = listKey;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [listKey]);

  useSoftEdges(ledgerRef, scrollRef);

  const columns = isComputer ? ledgerColumns : ledgerPhoneColumns;
  const factColumns = React.useMemo(() => columns.slice(1), [columns]);
  const widthOf = (column: LedgerColumn) => {
    const { width, phoneWidth } = ledgerColumnLooks[column];
    // With very large text no column is wider than the space beside the horse.
    return `min(${isComputer ? width : (phoneWidth ?? width)}rem, 50cqi)`;
  };
  const factsWidth = factColumns.map(widthOf).join(' + ');

  // Left to itself the browser leaves a heading half behind the horse column. So:
  // first the line or heading clear inside the Ledger, then the Ledger itself
  // clear of the rail and the ribbon.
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
      <div className="roster-ledger__beam" aria-hidden="true" />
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
