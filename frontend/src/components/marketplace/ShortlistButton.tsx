/**
 * "★ Shortlist · 3": opens the player's shortlist over the results, and shuts it
 * (Equoria-aqxv4.7, Q-DESK-1251 A). Without a number when it could not be read.
 */
import { useHorseShortlist } from '@/hooks/api/useHorseShortlist';
import type { OpenShortlist } from '@/hooks/useCatalogSearch';
import { StarShape } from './StarShape';
import './saleCatalog.css';

export interface ShortlistButtonProps {
  /** Both from `useCatalogSearch`. */
  shortlistPage: number | undefined;
  onShortlist: OpenShortlist;
}

export function ShortlistButton({ shortlistPage, onShortlist }: ShortlistButtonProps) {
  // Every page says how many there are; this one is read again after each star.
  const total = useHorseShortlist(1).data?.pagination.total;
  const isOpen = shortlistPage !== undefined;
  return (
    <div className="catalog-modes">
      <button
        type="button"
        className="catalog-modes__mode catalog-modes__shortlist"
        aria-pressed={isOpen}
        // Enter held on "Close shortlist" goes on here, where the keyboard is by then.
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.repeat) event.preventDefault();
        }}
        onClick={() => onShortlist(isOpen ? undefined : 1)}
      >
        <StarShape isFilled />
        Shortlist{total !== undefined && ` · ${total.toLocaleString('en-US')}`}
      </button>
    </div>
  );
}
