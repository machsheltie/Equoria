/**
 * The player's shortlist in the Sale Catalog's paper book (Equoria-aqxv4.7): the same lines
 * and pages, starred horses only, newest star first. It opens over the results; closing it
 * returns to them. A horse is shown with both its terms, whatever the search asks for.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useReadShortlistAgain, type useHorseShortlist } from '@/hooks/api/useHorseShortlist';
import { useBookKeyboard, useBookPlace, useTurnedPage } from '@/hooks/useCatalogBook';
import type { OpenShortlist } from '@/hooks/useCatalogSearch';
import { BookBlank, BookRecords, BookTrouble } from './BookParts';
import type { BookProps } from './CatalogBook';
import { CatalogPages } from './CatalogPages';
import { CatalogRow } from './CatalogRow';
import './saleCatalog.css';

const noSuchPage = {
  title: 'There is no such page',
  message: 'Your shortlist does not have that page. Close it and open it again.',
};

export interface ShortlistBookProps extends BookProps {
  page: number;
  onShortlist: OpenShortlist;
  /** What `useHorseShortlist(page)` answered. */
  shortlist: ReturnType<typeof useHorseShortlist>;
}

export function ShortlistBook({
  page,
  onShortlist,
  shortlist: { data, isError, error, failureReason, isPlaceholderData },
  chosenId,
  onChoose,
  starredIds,
  onStar,
  onOpenListings,
  onOpenSalesBook,
  startAt,
  onPlace,
}: ShortlistBookProps) {
  const readAgain = useReadShortlistAgain(page);
  const count = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const total = data?.pagination.total ?? 0;
  const lastPage = Math.max(1, data?.pagination.totalPages ?? 1);
  const hasOwnPage = data !== undefined && !isPlaceholderData;
  // The last horse of the last page lost its star, or the address asks for too much.
  const isPastEnd = hasOwnPage && page > lastPage;
  useEffect(() => {
    if (isPastEnd) onShortlist(lastPage, { keepsTyping: true });
  }, [isPastEnd, lastPage, onShortlist]);

  // As in the catalog's book: a page with no horses of its own says at the first failure
  // what is wrong, and never looks empty.
  const trouble = isError ? error : hasOwnPage ? null : failureReason;
  const isRead =
    data !== undefined &&
    !isPastEnd &&
    !(total === 0 && !hasOwnPage) &&
    !(trouble && (isPlaceholderData || total === 0));

  const keyboard = useBookKeyboard(count, again);
  const isDrawn = isRead && hasOwnPage && total > 0;
  const noteTurn = useTurnedPage(list, count, isDrawn, page);
  useBookPlace(list, isDrawn, { startAt, onPlace });

  // Closed from inside, the book takes the keyboard with it. It goes to the button that opens
  // the shortlist, or where a page has none, to the count of the results that come back.
  const wantsCount = useRef(false);
  useLayoutEffect(
    () => () => {
      if (!wantsCount.current) return;
      // Once the results' book is drawn.
      queueMicrotask(() => document.querySelector<HTMLElement>('.catalog-book__count')?.focus());
    },
    []
  );
  const close = () => {
    const opener = document.querySelector<HTMLElement>('.catalog-modes__shortlist');
    // It can be out of sight, and the page stays where the player has it.
    if (opener) opener.focus({ preventScroll: true });
    else wantsCount.current = true;
    onShortlist(undefined);
  };

  const countWords = `${total.toLocaleString('en-US')} ${total === 1 ? 'horse' : 'horses'}`;
  const spoken = trouble
    ? ''
    : !isRead || isPlaceholderData
      ? 'Looking for your shortlist…'
      : total === 0
        ? `Your shortlist: ${countWords}`
        : `Your shortlist: ${countWords}, page ${page.toLocaleString('en-US')} of ${lastPage.toLocaleString('en-US')}`;

  return (
    <section className="catalog-book" aria-label="Your shortlist" {...keyboard}>
      <div className="catalog-book__paper">
        <div className="catalog-book__top">
          <h2
            ref={count}
            className="catalog-book__count"
            tabIndex={-1}
            aria-busy={isRead && isPlaceholderData}
          >
            {isRead ? countWords : 'Shortlist'}
          </h2>
          <p className="catalog-spoken" role="status">
            {spoken}
          </p>
          <BookRecords onOpenListings={onOpenListings} onOpenSalesBook={onOpenSalesBook} />
          <div className="catalog-book__order">
            <button type="button" className="catalog-book__clear" onClick={close}>
              Close shortlist
            </button>
          </div>
        </div>

        {trouble && (
          <BookTrouble
            error={trouble}
            refused={noSuchPage}
            again={again}
            onRetry={() => void readAgain()}
          />
        )}
        {!isRead ? (
          !trouble && <BookBlank />
        ) : total === 0 ? (
          <p className="catalog-book__none">
            No horses yet. Press the star beside a horse to keep it here.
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
                  mode="allHorses"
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
              search="shortlist"
              label="Pages of your shortlist"
              isWaiting={false}
              onPage={(next) => {
                noteTurn();
                onShortlist(next);
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}
