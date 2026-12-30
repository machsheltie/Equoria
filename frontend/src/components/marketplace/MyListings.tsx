/** My listings: the player's horses for sale and at stud, 30 a page (Equoria-aqxv4.6). */
import { useEffect, useRef, useState } from 'react';
import { useReadListingsAgain, useSaleListings } from '@/hooks/api/useSaleListings';
import type { SaleListing } from '@/lib/api-client';
import { inEq } from '@/lib/utils/saleCatalogFilters';
import { CatalogPages } from './CatalogPages';
import { EditListing } from './EditListing';
import { isKeyboardLost, RecordsTrouble, SaleRecord } from './SaleRecord';

const factsOf = ({ breed, age, sex }: SaleListing) =>
  `${breed} · ${age === null ? 'Age unknown' : `${age} yr`} · ${sex}`;

export function MyListings() {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<SaleListing>();
  /** Refused after Edit listing was shut: said here until the next horse is edited. */
  const [leftRefusal, setLeftRefusal] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  const none = useRef<HTMLParagraphElement>(null);
  const { data, isError, error, failureReason, isPlaceholderData } = useSaleListings(page);
  const readAgain = useReadListingsAgain(page);
  const lastPage = Math.max(1, data?.pagination.totalPages ?? 1);
  const hasOwnPage = data !== undefined && !isPlaceholderData;
  const isPastEnd = hasOwnPage && page > lastPage;

  // The last horse of the last page was taken off.
  useEffect(() => {
    if (isPastEnd) setPage(lastPage);
  }, [isPastEnd, lastPage]);

  // A line leaves with its listing, and the keyboard's place with it.
  useEffect(() => {
    if (data && isKeyboardLost()) (list.current ?? none.current)?.focus();
  }, [data]);

  const trouble = isError ? error : hasOwnPage ? null : failureReason;
  const troubleWords = trouble ? (
    <RecordsTrouble error={trouble} onRetry={() => void readAgain()} />
  ) : null;
  if (trouble && !hasOwnPage) return troubleWords;
  if (!data || isPastEnd) return <p role="status">Reading your listings…</p>;
  return (
    <>
      {troubleWords}
      {leftRefusal && (
        <p className="catalog-book__trouble" role="alert">
          {leftRefusal}
        </p>
      )}
      {data.data.length === 0 ? (
        <p ref={none} className="sale-records__none" tabIndex={-1}>
          You have no active listings.
        </p>
      ) : (
        <ul
          ref={list}
          className="sale-records__list"
          aria-label="My listings"
          aria-busy={isPlaceholderData}
          tabIndex={-1}
        >
          {data.data.map((listing) => (
            <SaleRecord
              key={listing.id}
              horse={listing}
              name={listing.name}
              words={factsOf(listing)}
            >
              <span className="catalog-row__terms">
                {listing.sale && (
                  <span className="catalog-row__price">Sale {inEq(listing.sale.price)}</span>
                )}{' '}
                {listing.stud && (
                  <span className="catalog-row__small">Stud {inEq(listing.stud.fee)}</span>
                )}
              </span>
              <button
                type="button"
                className="sale-record__edit"
                aria-label={`Edit ${listing.name}`}
                onClick={() => {
                  setLeftRefusal(undefined);
                  setEditing(listing);
                }}
              >
                Edit
              </button>
            </SaleRecord>
          ))}
        </ul>
      )}
      {lastPage > 1 && (
        <CatalogPages
          page={page}
          lastPage={lastPage}
          search="my-listings"
          isWaiting={false}
          onPage={setPage}
        />
      )}
      {editing && (
        <EditListing
          key={editing.id}
          listing={editing}
          onClose={() => setEditing(undefined)}
          onLeftRefusal={setLeftRefusal}
        />
      )}
    </>
  );
}
