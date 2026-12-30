/**
 * The Sales book: the player's own sales and purchases, newest first (Equoria-aqxv4.6).
 * Q-3H-1: it is nobody else's price history.
 */
import { useEffect, useRef } from 'react';
import { useSaleHistory } from '@/hooks/api/useMarketplace';
import type { SaleHistoryEntry } from '@/lib/api-client';
import { formatDate } from '@/lib/formatDate';
import { noAnswer } from '@/lib/http/answerInTime';
import { userMessageFor } from '@/lib/http/userMessage';
import { inEq } from '@/lib/utils/saleCatalogFilters';
import { isKeyboardLost, RecordsTrouble, SaleRecord } from './SaleRecord';

/** "Dec 28", and "Dec 28, 2025" for another year. */
function dayOf(soldAt: string): string {
  const day = formatDate(soldAt);
  const thisYear = `, ${formatDate(new Date(), { year: 'numeric' })}`;
  return day.endsWith(thisYear) ? day.slice(0, -thisYear.length) : day;
}

const wordsOf = ({ type, counterparty, soldAt }: SaleHistoryEntry) =>
  `${type === 'sold' ? 'Sold to' : 'Bought from'} ${counterparty} · ${dayOf(soldAt)}`;

/** The horse as it is now, or null when it is gone. */
const horseOf = ({ horseId, imageUrl, breedName }: SaleHistoryEntry) =>
  horseId ? { id: horseId, imageUrl: imageUrl ?? null, breed: breedName ?? '' } : null;

export function SalesBook() {
  const history = useSaleHistory();
  const { data: sales, error, isFetchingNextPage: isReadingOlder } = history;
  const list = useRef<HTMLUListElement>(null);
  const none = useRef<HTMLParagraphElement>(null);
  const older = useRef<HTMLButtonElement>(null);
  /** Where the first sale the button brings will stand. */
  const newAt = useRef<number>(undefined);
  const shown = sales?.length ?? 0;

  // The button leaves with the last page, and the keyboard's place with it, so the first
  // sale it brought takes the keyboard (Equoria-r8uzh).
  useEffect(() => {
    const at = newAt.current;
    if (at === undefined || shown <= at) return;
    newAt.current = undefined;
    // Not if the player went somewhere else while the page was read.
    const held = document.activeElement;
    if (held !== document.body && held !== older.current) return;
    list.current?.querySelectorAll<HTMLElement>('.sale-record')[at]?.focus();
  }, [shown]);

  // Try again leaves when the sales are read, and the keyboard's place with it.
  const isRead = sales !== undefined;
  useEffect(() => {
    if (isRead && isKeyboardLost()) (list.current ?? none.current)?.focus();
  }, [isRead]);

  const showOlder = () => {
    if (isReadingOlder) return;
    newAt.current = shown;
    void history.fetchNextPage().then((result) => {
      if (result.isError) newAt.current = undefined;
    });
  };

  if (!sales) {
    // With no connection the read waits and does not fail.
    const trouble = error ?? (history.fetchStatus === 'paused' ? noAnswer : null);
    return trouble ? (
      <RecordsTrouble error={trouble} onRetry={() => void history.refetch()} />
    ) : (
      <p role="status">Reading the Sales Book…</p>
    );
  }
  if (sales.length === 0) {
    return (
      <p ref={none} className="sale-records__none" tabIndex={-1}>
        You have not bought or sold a horse yet.
      </p>
    );
  }
  return (
    <>
      <ul ref={list} className="sale-records__list" aria-label="Sales and purchases" tabIndex={-1}>
        {sales.map((sale) => (
          <SaleRecord
            key={sale.id}
            horse={horseOf(sale)}
            name={sale.horseName}
            words={wordsOf(sale)}
          >
            <span className="catalog-row__terms">{inEq(sale.salePrice)}</span>
          </SaleRecord>
        ))}
      </ul>
      {history.hasNextPage && (
        <div className="sale-records__older">
          <button
            ref={older}
            type="button"
            className="catalog-pages__button"
            aria-disabled={isReadingOlder || undefined}
            aria-busy={isReadingOlder || undefined}
            onClick={showOlder}
          >
            Show older sales
          </button>
          {history.isFetchNextPageError && (
            <p role="alert">We couldn’t load older sales. {userMessageFor(error).message}</p>
          )}
        </div>
      )}
    </>
  );
}
