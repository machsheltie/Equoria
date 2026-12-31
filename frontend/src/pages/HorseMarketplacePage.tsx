/**
 * The Sale Catalog (Equoria-aqxv4.7, Q-DESK-1251 A): every horse in Equoria in one book, thirty
 * to a page, and the chosen one in the ring beside it. On a phone the ring is a window over the
 * book. Buying is one press in the ring; the player's own listings and past sales are two more
 * books, opened from this one.
 */
import { useCallback, useMemo, useState } from 'react';
import CinematicMoment from '@/components/feedback/CinematicMoment';
import { PageContainer } from '@/components/layout/PageContainer';
import { CatalogBook } from '@/components/marketplace/CatalogBook';
import { CatalogModes } from '@/components/marketplace/CatalogModes';
import { CatalogSearch } from '@/components/marketplace/CatalogSearch';
import { RingPanel } from '@/components/marketplace/RingPanel';
import { RingWindow } from '@/components/marketplace/RingWindow';
import { SaleBooks, type SaleBookName } from '@/components/marketplace/SaleBooks';
import { ShortlistBook } from '@/components/marketplace/ShortlistBook';
import { ShortlistButton } from '@/components/marketplace/ShortlistButton';
import { useHorseShortlist, useStarHorse } from '@/hooks/api/useHorseShortlist';
import { useLeftBooking } from '@/hooks/api/useLeftBooking';
import { useLeftPurchase } from '@/hooks/api/useLeftPurchase';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { useRingHorse } from '@/hooks/api/useRingHorse';
import { useCatalogPlace } from '@/hooks/useCatalogPlace';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import '@/components/marketplace/saleCatalogPage.css';

export default function HorseMarketplacePage() {
  const { filters, onChange, boxes, shortlistPage, onShortlist } = useCatalogSearch();
  const place = useCatalogPlace({ filters, shortlistPage });
  const catalog = useSaleCatalog(filters);
  const isShortlist = shortlistPage !== undefined;
  const shortlist = useHorseShortlist(shortlistPage ?? 1, isShortlist);
  const open = isShortlist ? shortlist : catalog;
  const { horse, onChoose } = useRingHorse({ place, filters, catalog, open });

  // As in saleCatalog.css: from here on the ring stands beside the book.
  const isBeside = useMediaQuery('(min-width: 60em)');
  const [isWindowOpen, setWindowOpen] = useState(false);
  const isRingShown = horse !== undefined && (isBeside || isWindowOpen);
  const [book, setBook] = useState<SaleBookName>();

  const [boughtName, setBoughtName] = useState<string>();
  const leftPurchase = useLeftPurchase(isRingShown ? horse.id : undefined, setBoughtName);
  const leftBooking = useLeftBooking(isRingShown ? horse.id : undefined);
  const { onStar, trouble: starTrouble } = useStarHorse();
  const starredIds = useMemo(
    () =>
      new Set((open.data?.horses ?? []).filter((each) => each.isShortlisted).map(({ id }) => id)),
    [open.data]
  );

  const chooseRow = useCallback(
    (row: MarketplaceSearchHorse) => {
      onChoose(row);
      if (!isBeside) setWindowOpen(true);
    },
    [onChoose, isBeside]
  );

  // About horses that are not in the ring. Never above it: Buy must not move. Beside the book
  // the ring itself has a place for them, clear of the menu at the foot of the screen.
  const trouble = [starTrouble, leftPurchase, leftBooking.trouble].filter(Boolean).join(' ');
  const words = (trouble || leftBooking.done) && (
    <div className="sale-page__words">
      {trouble && (
        <p className="ring-panel__trouble" role="alert">
          {trouble}
        </p>
      )}
      {leftBooking.done && (
        <p className="ring-panel__facts" role="status">
          {leftBooking.done}
        </p>
      )}
    </div>
  );
  const ring = horse && {
    horse,
    isStarred: horse.isShortlisted === true,
    onStar,
  };
  const bookProps = {
    chosenId: place.chosenId,
    onChoose: chooseRow,
    starredIds,
    onStar,
    onOpenListings: () => setBook('listings'),
    onOpenSalesBook: () => setBook('sales'),
    startAt: place.startAt,
    onPlace: place.onPlace,
  };

  return (
    <PageContainer
      variant="full"
      padded={false}
      className="sale-page"
      data-testid="horse-marketplace-page"
    >
      <div className="sale-page__top">
        <h1 className="sale-page__title">The Sale Catalog</h1>
        <div className="sale-page__choices">
          <CatalogModes filters={filters} onChange={onChange} isShortlistOpen={isShortlist} />
          <ShortlistButton shortlistPage={shortlistPage} onShortlist={onShortlist} />
        </div>
      </div>
      <CatalogSearch filters={filters} onChange={onChange} boxes={boxes} />
      {!isBeside && !isRingShown && words}
      <div className="sale-page__columns">
        {isShortlist ? (
          <ShortlistBook
            key={place.visit}
            {...bookProps}
            page={shortlistPage}
            onShortlist={onShortlist}
            shortlist={shortlist}
          />
        ) : (
          <CatalogBook
            key={place.visit}
            {...bookProps}
            filters={filters}
            onChange={onChange}
            catalog={catalog}
          />
        )}
        {isBeside && (
          <aside>
            {ring ? (
              <RingPanel {...ring} onPurchased={setBoughtName} isBesideBook>
                {words}
              </RingPanel>
            ) : (
              words
            )}
          </aside>
        )}
      </div>

      {!isBeside && isWindowOpen && ring && (
        <RingWindow
          {...ring}
          onPurchased={(name) => {
            setWindowOpen(false);
            setBoughtName(name);
          }}
          onClose={() => setWindowOpen(false)}
        >
          {words}
        </RingWindow>
      )}
      {book && <SaleBooks book={book} onBook={setBook} onClose={() => setBook(undefined)} />}

      {boughtName && (
        <CinematicMoment
          variant="cup-win"
          title="🐴 Horse Acquired!"
          subtitle={`${boughtName} is now in your stable!`}
          onDismiss={() => setBoughtName(undefined)}
        />
      )}
    </PageContainer>
  );
}
