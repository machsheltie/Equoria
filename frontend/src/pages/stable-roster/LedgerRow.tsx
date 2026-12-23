/**
 * LedgerRow — one horse's line in the Ledger (Equoria-1sx3d.7; wireframe F3).
 *
 * The name is the link; pressing anywhere on the line follows it too.
 */
import React from 'react';
import { Link } from 'react-router';
import { badHealthSentence } from '@/components/horse/BadHealthLine';
import type { HorseCardData } from '@/lib/api-client';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { ledgerFact, type LedgerColumn } from '@/lib/rosterOrder';
import type { RosterStates } from '@/lib/rosterStates';
import { ledgerColumnLooks } from './ledgerColumnLooks';
import { crestInitial, useStallPicture } from './stallPicture';

function RowPicture({ horse }: { horse: HorseCardData }) {
  const { src, isCutOut, handleError } = useStallPicture(horse);
  return (
    <span className="roster-ledger__picture" aria-hidden="true">
      {isCutOut && src ? (
        <img
          key={src}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={handleError}
        />
      ) : (
        <span className="roster-ledger__crest">{crestInitial(horse.name)}</span>
      )}
    </span>
  );
}

function cellWords(horse: HorseCardData, states: RosterStates, column: LedgerColumn) {
  if (column === 'care' || column === 'training' || column === 'breeding') return states[column];
  const fact = ledgerFact(horse, column);
  return typeof fact === 'number' ? fact.toLocaleString() : fact;
}

/** Follows the row's link, keeping Ctrl, Shift and the rest for a new tab. */
function handleRowClick(event: React.MouseEvent<HTMLTableRowElement>) {
  if ((event.target as Element).closest('a')) return;
  // The player was marking text to copy, not opening the horse.
  if (window.getSelection()?.isCollapsed === false) return;
  const { ctrlKey, metaKey, shiftKey, altKey } = event;
  event.currentTarget.querySelector('a')?.dispatchEvent(
    new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      ctrlKey,
      metaKey,
      shiftKey,
      altKey,
    })
  );
}

/** Holds the foot of a cell clear for the sentence in the horse's cell. */
function WarningRoom({ sentence }: { sentence: string }) {
  return (
    <span className="roster-ledger__warning-room" aria-hidden="true" data-sentence={sentence} />
  );
}

export interface LedgerRowProps {
  horse: HorseCardData;
  states: RosterStates;
  /** Every column but the horse's own, in the order drawn. */
  columns: readonly LedgerColumn[];
  sortedColumn: LedgerColumn;
  /** Its place in the whole table, counting the heading row as 1. */
  rowIndex: number;
}

export const LedgerRow = React.memo(function LedgerRow({
  horse,
  states,
  columns,
  sortedColumn,
  rowIndex,
}: LedgerRowProps) {
  const badHealth = badHealthSentence(horse);
  const badHealthId = React.useId();

  return (
    <tr className="roster-ledger__row" aria-rowindex={rowIndex} onClick={handleRowClick}>
      <th
        scope="row"
        className="roster-ledger__horse"
        data-sorted={sortedColumn === 'horse' || undefined}
      >
        <Link
          to={`/horses/${horse.id}`}
          className="roster-ledger__link"
          aria-describedby={badHealth ? badHealthId : undefined}
        >
          <span className="roster-ledger__identity">
            <RowPicture horse={horse} />
            <span
              className={
                isUnnamed(horse.name)
                  ? 'roster-ledger__name roster-ledger__name--unnamed'
                  : 'roster-ledger__name'
              }
            >
              {horse.name}
            </span>
          </span>
          {badHealth && (
            <>
              <WarningRoom sentence={badHealth} />
              {/* Hidden here because it is read in the Care column, and with the link. */}
              <span className="roster-ledger__bad-health" aria-hidden="true">
                {badHealth}
              </span>
            </>
          )}
        </Link>
      </th>
      {columns.map((column) => {
        const words = cellWords(horse, states, column);
        return (
          <td
            key={column}
            className={`roster-ledger__cell roster-ledger__cell--${ledgerColumnLooks[column].kind}`}
            data-sorted={sortedColumn === column || undefined}
          >
            <div className="roster-ledger__words">
              {words ?? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="roster-spoken">not known yet</span>
                </>
              )}
            </div>
            {badHealth && <WarningRoom sentence={badHealth} />}
            {column === 'care' && badHealth && (
              <span id={badHealthId} className="roster-spoken">
                {badHealth}
              </span>
            )}
          </td>
        );
      })}
    </tr>
  );
});
