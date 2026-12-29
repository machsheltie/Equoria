/**
 * The Sale Catalog's paper book (Equoria-aqxv4.5, Q-DESK-1251 A): how many horses
 * match, their order, a page of thirty of them, and the pages.
 *
 * On a computer the list scrolls inside the book; on a phone the page scrolls. The
 * horses before stay in the book, dimmed, until the next ones are read. A new search
 * opens at the top of the list; only a page turn moves the page itself.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useReadCatalogAgain, type useSaleCatalog } from '@/hooks/api/useMarketplace';
import type { MarketplaceSearchFilters, MarketplaceSearchHorse } from '@/lib/api-client';
import { actionMessageFor } from '@/lib/http/actionMessage';
import { userMessageFor } from '@/lib/http/userMessage';
import { defaultMarketplaceFilters } from '@/lib/utils/marketplaceSearchParams';
import { catalogModeOf, searchOf, withPage } from '@/lib/utils/saleCatalogFilters';
import type { CatalogPartProps } from './CatalogModes';
import { CatalogPages } from './CatalogPages';
import { CatalogRow } from './CatalogRow';
import { CatalogSelect } from './CatalogSelect';
import './saleCatalog.css';

const orderOptions = [
  { value: 'newest', label: 'Newest first' },
  { value: 'priceAsc', label: 'Lowest first' },
  { value: 'priceDesc', label: 'Highest first' },
  { value: 'youngest', label: 'Youngest first' },
];

const blankRows = Array.from({ length: 8 }, (_, index) => index);

export interface CatalogBookProps extends CatalogPartProps {
  /** What `useSaleCatalog(filters)` answered. */
  catalog: ReturnType<typeof useSaleCatalog>;
  /** The horse in the ring. */
  chosenId: number | undefined;
  onChoose: (horse: MarketplaceSearchHorse) => void;
  starredIds: ReadonlySet<number>;
  onStar: (horse: MarketplaceSearchHorse, isStarred: boolean) => void;
  onOpenListings: () => void;
  onOpenSalesBook: () => void;
}

export function CatalogBook({
  filters,
  onChange,
  catalog,
  chosenId,
  onChoose,
  starredIds,
  onStar,
  onOpenListings,
  onOpenSalesBook,
}: CatalogBookProps) {
  const { data, isError, error, failureReason, isPlaceholderData } = catalog;
  const readAgain = useReadCatalogAgain(filters);
  const count = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  /** The search a page was turned in, until that page is read. */
  const turnedIn = useRef<string>(undefined);
  const holdsKeyboard = useRef(false);
  const page = filters.page ?? 1;
  const total = data?.pagination.total ?? 0;
  const lastPage = Math.max(1, data?.pagination.totalPages ?? 1);
  // Horses were sold since, or the address asks for a page there never was.
  const isPastEnd = data !== undefined && !isPlaceholderData && total > 0 && page > lastPage;
  // The pages wait while the horses in the book are another search's: a page pressed then
  // would skip the start of the new one. Pages of one search turn without waiting.
  const search = searchOf(filters);
  const [arrived, setArrived] = useState<string>();
  if (data && !isPlaceholderData && arrived !== search) setArrived(search);
  const isWaiting = isPlaceholderData && arrived !== search;

  useEffect(() => {
    if (isPastEnd) {
      onChange((before) => withPage(before, filters, lastPage), { keepsTyping: true });
    }
  }, [isPastEnd, filters, lastPage, onChange]);

  // A new search starts at the top of the list, once its horses are there. The list
  // stays in the book while they are read, and would keep the old place.
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [arrived]);

  // A page the player turned to starts at its top, and the book comes back into sight.
  // A turn left for another search is forgotten: the page must not move for that one.
  useEffect(() => {
    if (turnedIn.current !== search) turnedIn.current = undefined;
    if (turnedIn.current === undefined || !data || isPlaceholderData) return;
    turnedIn.current = undefined;
    if (list.current) list.current.scrollTop = 0;
    const heading = count.current;
    if (heading && heading.getBoundingClientRect().top < 0) heading.scrollIntoView();
  }, [search, data, isPlaceholderData]);

  // What was under the keyboard can go: Next when its page fails, Try again when it is
  // pressed. The keyboard then waits at the count, and at Try again when there is one.
  useLayoutEffect(() => {
    const active = document.activeElement;
    const isLost = holdsKeyboard.current && (active === null || active === document.body);
    if (isLost || (active !== null && active === count.current)) {
      (again.current ?? count.current)?.focus();
    }
  });

  // A search with no page of its own says what is wrong at the first failure. It is tried
  // again a few times, and the horses of another page must not stand under it meanwhile.
  const hasOwnPage = data !== undefined && !isPlaceholderData;
  const trouble = isError ? error : hasOwnPage ? null : failureReason;
  // An empty page says nothing about the search that is being read now.
  const isStale = total === 0 && !hasOwnPage;
  const isRead =
    data !== undefined &&
    !isPastEnd &&
    !isStale &&
    !(trouble && (isPlaceholderData || total === 0));
  const countWords = `${total.toLocaleString('en-US')} ${total === 1 ? 'horse' : 'horses'}`;
  const spoken = trouble
    ? ''
    : !isRead || isPlaceholderData
      ? 'Looking for horses…'
      : total === 0
        ? countWords
        : `${countWords}, page ${data.pagination.page.toLocaleString('en-US')} of ${lastPage.toLocaleString('en-US')}`;

  return (
    <section
      className="catalog-book"
      aria-label="Sale catalog"
      onFocus={() => {
        holdsKeyboard.current = true;
      }}
      onBlur={() => {
        holdsKeyboard.current = false;
      }}
    >
      <div className="catalog-book__paper">
        <div className="catalog-book__top">
          <h2
            ref={count}
            className="catalog-book__count"
            tabIndex={-1}
            aria-busy={isRead && isPlaceholderData}
          >
            {isRead ? countWords : 'Horses'}
          </h2>
          <p className="catalog-spoken" role="status">
            {spoken}
          </p>
          <div className="catalog-book__records">
            <button type="button" className="catalog-book__record" onClick={onOpenListings}>
              My listings
            </button>
            <button type="button" className="catalog-book__record" onClick={onOpenSalesBook}>
              Sales book
            </button>
          </div>
          <div className="catalog-book__order">
            <CatalogSelect
              aria-label="Order"
              value={filters.sort ?? 'newest'}
              options={orderOptions}
              onChange={(value) =>
                onChange((before) => ({
                  ...before,
                  sort: value as MarketplaceSearchFilters['sort'],
                  page: 1,
                }))
              }
            />
            <button
              type="button"
              className="catalog-book__clear"
              onClick={() => onChange(() => defaultMarketplaceFilters)}
            >
              Clear
            </button>
          </div>
        </div>

        {trouble && <BookTrouble error={trouble} again={again} onRetry={() => void readAgain()} />}
        {!isRead ? (
          !trouble && (
            <div className="catalog-book__blank" aria-hidden="true">
              {blankRows.map((each) => (
                <span key={each} className="catalog-book__blank-row" />
              ))}
            </div>
          )
        ) : total === 0 ? (
          <p className="catalog-book__none">
            No horses match. Change a filter or clear the search.
          </p>
        ) : (
          <>
            <ul
              ref={list}
              className="catalog-book__list"
              aria-label="Horses"
              aria-busy={isPlaceholderData}
            >
              {data.horses.map((horse) => (
                <CatalogRow
                  key={horse.id}
                  horse={horse}
                  mode={catalogModeOf(filters)}
                  isChosen={horse.id === chosenId}
                  onChoose={onChoose}
                  isStarred={starredIds.has(horse.id)}
                  onStar={onStar}
                />
              ))}
            </ul>
            <CatalogPages
              page={page}
              lastPage={lastPage}
              search={arrived}
              isWaiting={isWaiting}
              onPage={(next) => {
                turnedIn.current = search;
                onChange((before) => withPage(before, filters, next));
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}

/** An address can hold a filter the server does not take, such as an age of 99,999. */
const refusedSearch = 'The catalog cannot look for that. Change a filter or clear the search.';

/** A search that failed is never shown as an empty book. */
function BookTrouble({
  error,
  again,
  onRetry,
}: {
  error: unknown;
  again: RefObject<HTMLButtonElement | null>;
  onRetry: () => void;
}) {
  const { title: usualTitle, retryable } = userMessageFor(error);
  const message = actionMessageFor(error, { 400: refusedSearch });
  const title = message === refusedSearch ? 'This search does not work' : usualTitle;
  return (
    <div className="catalog-book__trouble" role="alert">
      {title && <h3 className="catalog-book__trouble-title">{title}</h3>}
      <p>{message}</p>
      {retryable && (
        <button ref={again} type="button" className="catalog-pages__button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
