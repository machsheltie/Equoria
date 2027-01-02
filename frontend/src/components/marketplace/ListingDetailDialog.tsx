/**
 * ListingDetailDialog — marketplace listing detail with a one-click buy
 * (Story 21-4 → GameDialog, DECISIONS.md §8).
 *
 * Extracted from HorseMarketplacePage under Equoria-cvsfk when the page
 * crossed the 600-line source cap. The price is on the Buy button and one
 * click buys (owner ruling 2026-10-26: no confirm pages, no receipts —
 * Equoria-wmjc0). Old contract: a second "Confirm Purchase" step with a
 * balance / price / remaining breakdown.
 */

import React, { useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import BusyStatus from '@/components/common/BusyStatus';
import { InlineError } from '@/components/ui/state';
import { actionMessageFor, buyHorseRefused, buyHorseRefusalCodes } from '@/lib/http/actionMessage';
import Currency from '@/components/ui/Currency';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogDescription,
  GameDialogBody,
  GameDialogFooter,
} from '@/components/ui/game/GameDialog';
import { useBuyAtShownPrice } from '@/hooks/api/useMarketplace';
import { isBuying } from '@/hooks/api/useLeftPurchase';
import { useFreshPress } from '@/hooks/useFreshPress';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import type { MarketplaceListing } from '@/lib/api-client';
import { HorsePicture } from '@/components/horse/HorsePicture';
import './marketplaceNames.css';

export interface ListingDetailDialogProps {
  listing: MarketplaceListing;
  userBalance: number;
  onClose: () => void;
  onPurchased: (_horseName: string) => void;
  /** The horse has another color than `listing` says: read it again and pass it in. */
  onColorChanged?: () => void;
}

export const ListingDetailDialog: React.FC<ListingDetailDialogProps> = ({
  listing,
  userBalance,
  onClose,
  onPurchased,
  onColorChanged,
}) => {
  const client = useQueryClient();
  // The price on the button is the price the Buy request carries (Equoria-b6zb2), and the
  // color is that of the picture above it (Equoria-li9s4.5). `listing.id` lets a lower price
  // read since a refusal bring the button back down (Equoria-s942n).
  const buyMutation = useBuyAtShownPrice(listing.salePrice, listing.id);
  const shownPrice = buyMutation.price;

  const canBuy = userBalance >= shownPrice;

  // A press meant for the terms before a refusal or a read changed them must not buy at the
  // new ones (Equoria-s942n), the same as the horse page (Equoria-gt5pt), but with no pause
  // of its own: aqxv4.7 brings that.
  const press = useFreshPress(`${shownPrice} ${listing.color}`, '');

  // After a no the keyboard comes back to the button, or, when the new terms leave it off, to
  // the refusal (Equoria-r4j5y). A held Enter is stopped by `press.watch`.
  const refusal = useRef<HTMLDivElement>(null);
  const focus = useReturnFocus(buyMutation.isPending, refusal);

  const handleBuy = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      // Asked of the cache, not the last render: a second press can come before the redraw.
      if (!press.isFresh(event) || isBuying(client, listing.id)) return;
      focus.pressed(event.currentTarget);
      buyMutation.mutate(
        { horseId: listing.id, color: listing.color },
        {
          onSuccess: () => onPurchased(listing.name),
          onColorChanged,
          onSettled: focus.settled,
        }
      );
    },
    [
      focus,
      press,
      client,
      buyMutation,
      listing.id,
      listing.color,
      listing.name,
      onPurchased,
      onColorChanged,
    ]
  );

  return (
    <GameDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <GameDialogContent
        size="md"
        data-testid="listing-detail-dialog"
        aria-describedby="listing-detail-description"
      >
        <GameDialogHeader>
          <GameDialogTitle className="market-name market-dialog-title">
            {listing.name}
          </GameDialogTitle>
          <GameDialogDescription id="listing-detail-description" className="market-name">
            {`${listing.breed} · ${listing.age ?? '?'} yr · ${listing.sex} · Seller: ${listing.seller}`}
          </GameDialogDescription>
        </GameDialogHeader>

        <GameDialogBody>
          <div className="flex gap-4 mb-5">
            <HorsePicture
              imageUrl={listing.imageUrl}
              breed={listing.breed}
              alt={listing.name}
              size="dialog"
            />
            <div>
              <p className="text-sm text-[var(--text-secondary)] mb-1">
                {listing.breed} · {listing.age ?? '?'} yr · {listing.sex}
              </p>
              <p className="market-name text-xs text-[var(--text-muted)] mb-3">
                Seller: {listing.seller}
              </p>
              <Currency
                amount={shownPrice}
                className="text-2xl font-bold text-[var(--role-success-text)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(listing.stats).map(([stat, val]) => (
              <Surface variant="subtle" key={stat} className="p-2 text-center">
                <p className="text-lg font-bold text-[var(--text-primary)]">{val}</p>
                <p className="text-xs text-[var(--text-muted)] capitalize">{stat}</p>
              </Surface>
            ))}
          </div>
          {!canBuy && (
            <p className="text-xs text-role-danger mt-4 text-center">
              Insufficient funds — you need <Currency amount={shownPrice - userBalance} /> more
            </p>
          )}
        </GameDialogBody>
        <GameDialogFooter>
          <div className="w-full space-y-2">
            {/* A refused purchase says why at the button (owner ruling 2026-10-28, q161). */}
            {buyMutation.isError && (
              <div ref={refusal} tabIndex={-1}>
                <InlineError
                  message={actionMessageFor(
                    buyMutation.error,
                    buyHorseRefused,
                    buyHorseRefusalCodes
                  )}
                />
              </div>
            )}
            <Button
              type="button"
              className="w-full"
              disabled={!canBuy || buyMutation.isPending || buyMutation.isGone}
              pending={buyMutation.isPending}
              {...press.watch}
              onClick={handleBuy}
              title={!canBuy ? 'Insufficient funds' : undefined}
            >
              Buy now for <Currency amount={shownPrice} />
            </Button>
          </div>
          <BusyStatus busy={buyMutation.isPending} words="Buying the horse…" />
        </GameDialogFooter>
      </GameDialogContent>
    </GameDialog>
  );
};

export default ListingDetailDialog;
