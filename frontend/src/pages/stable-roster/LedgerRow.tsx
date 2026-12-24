/**
 * LedgerRow — one horse's line in the list view (Equoria-1sx3d.7; drawn look
 * Equoria-7ho8q.6.8).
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
import { archCrop } from '../stable/archCrop';
import { crestInitial, useStallPicture } from './stallPicture';

/**
 * The horse's head and neck in a small gold arch, as on the cards. Not decoded in the
 * background: Chrome then leaves the arch empty until something in the list moves.
 */
function RowPicture({ horse }: { horse: HorseCardData }) {
  const { src, isCutOut, handleError } = useStallPicture(horse);
  return (
    <span className="roster-ledger__picture" aria-hidden="true">
      <span className="roster-ledger__night">
        {isCutOut && src ? (
          <img
            key={src}
            data-faces={archCrop(src).faces}
            src={src}
            alt=""
            loading="lazy"
            draggable={false}
            onError={handleError}
          />
        ) : (
          <span className="roster-ledger__crest">{crestInitial(horse.name)}</span>
        )}
      </span>
    </span>
  );
}

function cellWords(horse: HorseCardData, states: RosterStates, column: LedgerColumn) {
  if (column === 'care' || column === 'training' || column === 'breeding') return states[column];
  const fact = ledgerFact(horse, column);
  return typeof fact === 'number' ? fact.toLocaleString() : fact;
}

/** The three answers drawn in a color of their own. */
function toneOf(words: string | null, column: LedgerColumn) {
  if (column === 'care' && words === 'Needs Care') return 'care';
  if (column === 'training' && words === 'Ready') return 'ready';
  if (column === 'breeding' && words?.startsWith('In Foal')) return 'foal';
  return undefined;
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
              {/* Read as the link's description, and kept out of its name and the row's. */}
              <span id={badHealthId} className="roster-ledger__bad-health" aria-hidden="true">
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
            <div className="roster-ledger__words" data-tone={toneOf(words, column)}>
              {words ?? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="roster-spoken">not known yet</span>
                </>
              )}
            </div>
            {badHealth && <WarningRoom sentence={badHealth} />}
          </td>
        );
      })}
    </tr>
  );
});
