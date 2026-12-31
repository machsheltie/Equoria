/** What the Sale Catalog's book and the shortlist's book both draw (Equoria-aqxv4.7). */
import type { RefObject } from 'react';
import { actionMessageFor } from '@/lib/http/actionMessage';
import { userMessageFor } from '@/lib/http/userMessage';

const blankRows = Array.from({ length: 8 }, (_, index) => index);

/** The lines of a page that is still being read. */
export function BookBlank() {
  return (
    <div className="catalog-book__blank" aria-hidden="true">
      {blankRows.map((each) => (
        <span key={each} className="catalog-book__blank-row" />
      ))}
    </div>
  );
}

interface BookRecordsProps {
  onOpenListings: () => void;
  onOpenSalesBook: () => void;
}

export function BookRecords({ onOpenListings, onOpenSalesBook }: BookRecordsProps) {
  return (
    <div className="catalog-book__records">
      <button type="button" className="catalog-book__record" onClick={onOpenListings}>
        My listings
      </button>
      <button type="button" className="catalog-book__record" onClick={onOpenSalesBook}>
        Sales book
      </button>
    </div>
  );
}

interface BookTroubleProps {
  error: unknown;
  /** What to say when the server does not take what the address asks for. */
  refused: { title: string; message: string };
  again: RefObject<HTMLButtonElement | null>;
  onRetry: () => void;
}

/** A read that failed is never shown as an empty book. */
export function BookTrouble({ error, refused, again, onRetry }: BookTroubleProps) {
  const { title: usualTitle, retryable } = userMessageFor(error);
  const message = actionMessageFor(error, { 400: refused.message });
  const title = message === refused.message ? refused.title : usualTitle;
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
