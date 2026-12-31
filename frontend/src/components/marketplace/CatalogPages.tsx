/**
 * The foot of the Sale Catalog's book: Prev, "Page 12 of 6,180", Go and Next
 * (Equoria-aqxv4.5). A button with nothing past it stays under the keyboard, so
 * turning to the last page does not lose the player's place. So do all three while
 * the horses of a new search are on their way (`isWaiting`).
 */
import { useState, type FormEvent } from 'react';

export interface CatalogPagesProps {
  page: number;
  lastPage: number;
  /** The search whose horses are in the book. A number typed for another is dropped. */
  search: string | undefined;
  isWaiting: boolean;
  onPage: (page: number) => void;
  /** What a screen reader calls these pages. */
  label?: string;
}

export function CatalogPages({
  page,
  lastPage,
  search,
  isWaiting,
  onPage,
  label = 'Pages of the catalog',
}: CatalogPagesProps) {
  const [text, setText] = useState(String(page));
  const [seen, setSeen] = useState({ page, search });
  if (page !== seen.page || search !== seen.search) {
    setSeen({ page, search });
    setText(String(page));
  }
  const isFirst = isWaiting || page <= 1;
  const isLast = isWaiting || page >= lastPage;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isWaiting) return;
    const wanted = text === '' ? page : Math.min(lastPage, Math.max(1, Number(text)));
    setText(String(wanted));
    if (wanted !== page) onPage(wanted);
  };

  return (
    <nav className="catalog-pages" aria-label={label}>
      <button
        type="button"
        className="catalog-pages__button"
        aria-disabled={isFirst}
        onClick={() => !isFirst && onPage(page - 1)}
      >
        <span aria-hidden="true">‹ </span>Prev
      </button>
      <form className="catalog-pages__find" onSubmit={handleSubmit}>
        <label className="catalog-pages__label">
          Page
          <input
            type="text"
            inputMode="numeric"
            aria-label="Page"
            className="catalog-pages__box"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value.replace(/\D/g, ''))}
          />
        </label>
        <span className="catalog-pages__of" aria-busy={isWaiting}>
          of {lastPage.toLocaleString('en-US')}
        </span>
        <button type="submit" className="catalog-pages__button" aria-disabled={isWaiting}>
          Go
        </button>
      </form>
      <button
        type="button"
        className="catalog-pages__button"
        aria-disabled={isLast}
        onClick={() => !isLast && onPage(page + 1)}
      >
        Next<span aria-hidden="true"> ›</span>
      </button>
    </nav>
  );
}
