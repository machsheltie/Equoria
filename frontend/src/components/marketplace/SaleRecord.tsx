/** What My listings and the Sales book share: a line, and a read that failed (Equoria-aqxv4.6). */
import { useEffect, useRef, type ReactNode } from 'react';
import { userMessageFor } from '@/lib/http/userMessage';
import { CatalogPicture } from './CatalogRow';

/** What held the keyboard was taken away: it fell to the page, or to the window as a whole. */
export function isKeyboardLost(): boolean {
  const held = document.activeElement;
  return !held || held === document.body || held.getAttribute('role') === 'dialog';
}

interface SaleRecordProps {
  /** Null when the horse is gone: it then has no picture and no number. */
  horse: { id: number; imageUrl: string | null; breed: string } | null;
  name: string;
  words: string;
  children: ReactNode;
}

export function SaleRecord({ horse, name, words, children }: SaleRecordProps) {
  return (
    <li className="sale-record" tabIndex={-1}>
      {horse ? <CatalogPicture horse={horse} /> : <span aria-hidden="true" />}
      <span className="catalog-row__words">
        <span className="catalog-row__name">{name}</span>{' '}
        <span className="catalog-row__small">{words}</span>
      </span>{' '}
      {children}
    </li>
  );
}

/** A book that could not be read is never shown as an empty one. */
export function RecordsTrouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, message, retryable } = userMessageFor(error);
  const again = useRef<HTMLButtonElement>(null);
  // Pressed, it left while the book was read; the read failed once more.
  useEffect(() => {
    if (isKeyboardLost()) again.current?.focus();
  }, []);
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
