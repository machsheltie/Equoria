/**
 * ClothiersCounter (Equoria-e31ko.4): the Bridleway Clothiers rack, in the Tack Shop's
 * pattern. Just a shop (owner rulings 2026-10-26): one click buys one piece in one
 * color, the fee is on the button, and there is no receipt; the visible change is the
 * color turning to "In your wardrobe". The press sends the price its button shows; when that
 * has changed nothing is bought, and the button shows the new price (Equoria-dhwh1).
 *
 * Three reads, joined in the browser (avatar design draft X-04, D-08, §11 item 17):
 *   - the storefront (GET /bridleway-clothiers/storefront): which pieces and colors are
 *     on sale, and the one price (Q-DESK-467: 500 EQ);
 *   - the avatar catalog (GET /avatar/catalog): each piece's and color's authored name,
 *     offered only once released; while the dressing room is closed nothing is shown;
 *   - her own wardrobe (GET /avatar): which colors she already owns.
 * A piece is on the rack only when both the shop sells it and the catalog offers it, so
 * nothing un-drawable can be bought. Until then the shop is honestly "Coming soon".
 *
 * Nothing is sold while a purchase is running, and a purchase runs until her wardrobe has
 * been read again (useClothiers.ts). A player who returns to the shop meanwhile is told why
 * no button works. The pressed button is disabled meanwhile and may then be gone, so focus is
 * put back in its place: on "In your wardrobe" after buying, on the button after a refusal
 * (Equoria-e31ko.7). When the piece itself has left the rack, or the whole rack has, what
 * became of the purchase is said above the pieces and focus goes there (Equoria-e31ko.18).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Shirt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Currency from '@/components/ui/Currency';
import EmptyState from '@/components/ui/EmptyState';
import { Surface } from '@/components/ui/Surface';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import { actionMessageFor, priceChangedCopy } from '@/lib/http/actionMessage';
import { userMessageFor } from '@/lib/http/userMessage';
import { useAvatarCatalog, useOwnAvatar } from '@/hooks/api/useAvatar';
import {
  clothiersKeys,
  useClothiersBusy,
  useClothiersStorefront,
  usePurchaseClothiersPiece,
} from '@/hooks/api/useClothiers';
import { currentPriceOf } from '@/hooks/api/useMarketplace';
import type { AvatarCatalogReady } from '@/lib/api/avatar';
import type { ClothiersStorefront } from '@/lib/api/clothiers';
import '@/styles/clothiers.css';

interface RackColor {
  id: string;
  label: string;
  swatch?: string;
}

interface RackPiece {
  item: string;
  label: string;
  colors: RackColor[];
}

/** The pieces both on sale and offered by the catalog, in the shop's order, with names. */
export function rackFor(storefront: ClothiersStorefront, catalog: AvatarCatalogReady): RackPiece[] {
  const rack: RackPiece[] = [];
  for (const piece of storefront.pieces) {
    const item = catalog.items.find((entry) => entry.id === piece.item);
    if (!item || item.starter) continue;
    const colors: RackColor[] = [];
    for (const colorId of piece.colors) {
      const color = catalog.garmentColors.find((entry) => entry.id === colorId);
      if (color && item.colors.includes(colorId)) {
        colors.push({ id: color.id, label: color.label, swatch: color.swatch });
      }
    }
    if (colors.length > 0) rack.push({ item: item.id, label: item.label, colors });
  }
  return rack;
}

const keyOf = (item: string, color: string) => `${item}:${color}`;

/**
 * Words for a failed purchase, beside its button (q173); never the server's own text. A changed
 * price speaks of the button, so not when `hasButton` is false.
 */
function purchaseFailure(error: unknown, hasButton: boolean): string {
  if (hasButton && currentPriceOf(error) !== undefined) {
    return actionMessageFor(error, {}, priceChangedCopy);
  }
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  if (status === 400) return 'Not enough EQ for this piece.';
  if (status === 404 || status === 409) return "That piece isn't on sale right now.";
  return userMessageFor(error).message;
}

const ComingSoon: React.FC = () => (
  <Surface variant="panel" data-testid="bridleway-clothiers-coming-soon">
    <EmptyState
      variant="unavailable"
      icon={<Shirt className="w-8 h-8" aria-hidden="true" />}
      title="Coming soon"
      description="The show pieces aren't on the rack yet. Bridleway Clothiers will dress your avatar in show jackets, shirts, breeches, boots, helmets and gloves."
    />
  </Surface>
);

export const ClothiersCounter: React.FC = () => {
  const storefront = useClothiersStorefront();
  const catalog = useAvatarCatalog();
  const open = catalog.data?.ready === true;
  const own = useOwnAvatar(open);
  const purchase = usePurchaseClothiersPiece();
  const busy = useClothiersBusy();
  const queryClient = useQueryClient();
  // Bought this visit: shown as owned at once, before her wardrobe read refreshes.
  const [bought, setBought] = useState<Set<string>>(() => new Set());

  const rack = useMemo(
    () =>
      storefront.data && catalog.data?.ready === true ? rackFor(storefront.data, catalog.data) : [],
    [storefront.data, catalog.data]
  );
  const owned = useMemo(() => {
    const keys = new Set(bought);
    for (const entry of own.data?.entries ?? []) keys.add(keyOf(entry.itemId, entry.color));
    return keys;
  }, [own.data, bought]);

  // Where focus belongs once the purchase settles, whether it still has to go there, and
  // where it was put.
  const focusTarget = useRef<HTMLElement | null>(null);
  const focusOwed = useRef(false);
  const focusPut = useRef<HTMLElement | null>(null);
  const broken = storefront.isError || catalog.isError || own.isError;
  useEffect(() => {
    // While a read has failed its own error card holds focus; the rack is not there.
    if (busy || broken) return;
    // A later read of the shop or the wardrobe can take away the very thing that had focus.
    if (focusPut.current?.isConnected === false) focusOwed.current = true;
    if (!focusOwed.current) return;
    focusOwed.current = false;
    focusPut.current = null;
    const active = document.activeElement;
    // Never take focus from something she has moved to since.
    if (active && active !== document.body) return;
    focusTarget.current?.focus({ preventScroll: true });
    focusPut.current = focusTarget.current;
  }, [busy, broken, rack, owned]);

  if (storefront.isPending || catalog.isPending) {
    return <SectionLoading label="Opening Bridleway Clothiers" minHeight="200px" />;
  }
  if (storefront.isError || catalog.isError) {
    return (
      <div data-testid="bridleway-clothiers-error">
        <ErrorState
          title="The shop didn't open"
          message={userMessageFor(storefront.error ?? catalog.error).message}
          retry={{
            label: 'Try Again',
            onClick: () => {
              if (storefront.isError) void storefront.refetch();
              if (catalog.isError) void catalog.refetch();
              if (own.isError) void own.refetch();
            },
          }}
        />
      </div>
    );
  }

  const last = purchase.variables;
  const lastPiece = rack.find((piece) => piece.item === last?.item);
  const lastColor = lastPiece?.colors.find((color) => color.id === last?.color);
  const lastIsOwned = !busy && last !== undefined && owned.has(keyOf(last.item, last.color));
  const setFocusTarget = (node: HTMLElement | null) => {
    focusTarget.current = node;
  };
  // The last color she pressed has left the rack, so there is no button to say this beside.
  const partingWords = !lastColor && (lastIsOwned || purchase.isError) && (
    <p ref={setFocusTarget} tabIndex={-1} className="clothiers-rack__parting">
      {lastIsOwned ? (
        'That piece is in your wardrobe.'
      ) : (
        <InlineError message={purchaseFailure(purchase.error, false)} />
      )}
    </p>
  );
  if (rack.length === 0) {
    return (
      <>
        {partingWords}
        <ComingSoon />
      </>
    );
  }
  if (own.isPending) {
    return <SectionLoading label="Checking your wardrobe" minHeight="200px" />;
  }
  if (own.isError) {
    return (
      <div data-testid="bridleway-clothiers-wardrobe-error">
        <ErrorState
          title="Your wardrobe didn't load"
          message={userMessageFor(own.error).message}
          retry={{ label: 'Try Again', onClick: () => void own.refetch() }}
        />
      </div>
    );
  }

  const price = storefront.data.price;
  const buy = (item: string, color: string) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (queryClient.isMutating({ mutationKey: clothiersKeys.purchase() }) > 0) return;
    focusOwed.current = true;
    purchase.mutate(
      { item, color, price },
      { onSuccess: () => setBought((prev) => new Set(prev).add(keyOf(item, color))) }
    );
  };
  const isLast = (item: string, color: string) => last?.item === item && last.color === color;

  return (
    <section
      className="clothiers-rack"
      aria-labelledby="clothiers-rack-title"
      data-testid="clothiers-rack"
    >
      <header className="clothiers-rack__sign">
        <h2 id="clothiers-rack-title" className="clothiers-rack__title">
          Show pieces
        </h2>
        <p className="clothiers-rack__note">
          One piece in one color for each purchase. Every piece fits both riders.
        </p>
        {partingWords}
        {/* A purchase whose own button, which would say it is busy, is not on the page. */}
        {busy && (!purchase.isPending || !lastColor) && (
          <p className="clothiers-rack__note">
            Your last purchase is still being finished. You can buy again in a moment.
          </p>
        )}
        <p role="status" className="sr-only">
          {lastIsOwned && lastPiece && lastColor
            ? `The ${lastColor.label.toLowerCase()} ${lastPiece.label.toLowerCase()} is in your wardrobe.`
            : ''}
        </p>
      </header>

      <ul className="clothiers-rack__pieces">
        {rack.map((piece) => (
          <li
            key={piece.item}
            className="clothiers-piece"
            data-testid={`clothiers-piece-${piece.item}`}
          >
            <h3 className="clothiers-piece__name">{piece.label}</h3>
            <ul className="clothiers-piece__colors" aria-label={`${piece.label} colors`}>
              {piece.colors.map((color) => {
                const isOwned = owned.has(keyOf(piece.item, color.id));
                const isLastPressed = isLast(piece.item, color.id);
                return (
                  <li key={color.id} className="clothiers-color">
                    <span
                      className="clothiers-color__swatch"
                      style={color.swatch ? { backgroundColor: color.swatch } : undefined}
                      aria-hidden="true"
                    />
                    <span className="clothiers-color__name">{color.label}</span>
                    <span className="clothiers-color__action">
                      {isOwned ? (
                        <span
                          ref={isLastPressed ? setFocusTarget : undefined}
                          tabIndex={-1}
                          className="clothiers-color__owned"
                        >
                          In your wardrobe
                        </span>
                      ) : (
                        <Button
                          ref={isLastPressed ? setFocusTarget : undefined}
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          pending={isLastPressed && purchase.isPending}
                          onClick={() => buy(piece.item, color.id)}
                          aria-label={`Buy the ${color.label.toLowerCase()} ${piece.label.toLowerCase()} for ${price.toLocaleString('en-US')} EQ`}
                        >
                          Buy <Currency amount={price} />
                        </Button>
                      )}
                      {isLastPressed && purchase.isError && !isOwned && (
                        <InlineError message={purchaseFailure(purchase.error, true)} />
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>

      <p className="clothiers-rack__note">
        Dress your rider in your new pieces in the{' '}
        <Link to="/avatar" className="clothiers-rack__link">
          dressing room
        </Link>
        .
      </p>
    </section>
  );
};
