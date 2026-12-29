/**
 * The two books behind the Sale Catalog: My listings and the Sales book (Equoria-aqxv4.6,
 * Q-DESK-1251 A). They are one window: Back leaves it from either book.
 */
import { CatalogWindow } from './CatalogWindow';
import { MyListings } from './MyListings';
import { SalesBook } from './SalesBook';

export type SaleBookName = 'listings' | 'sales';

interface SaleBooksProps {
  book: SaleBookName;
  onBook: (book: SaleBookName) => void;
  onClose: () => void;
}

export function SaleBooks({ book, onBook, onClose }: SaleBooksProps) {
  const isListings = book === 'listings';
  return (
    <CatalogWindow title={isListings ? 'My listings' : 'The Sales Book'} isWide onClose={onClose}>
      <button
        type="button"
        className="ring-panel__link"
        onClick={() => onBook(isListings ? 'sales' : 'listings')}
      >
        {isListings ? 'See sale history' : 'See my listings'}
      </button>
      <div className="catalog-book sale-records">
        <div className="catalog-book__paper">{isListings ? <MyListings /> : <SalesBook />}</div>
      </div>
    </CatalogWindow>
  );
}
