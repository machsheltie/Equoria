/**
 * ClothiersCounter (Equoria-e31ko.4): the Bridleway Clothiers rack, in the Tack Shop's
 * pattern. Just a shop (owner rulings 2026-10-26): one click buys one piece in one
 * color, the fee is on the button, and there is no receipt; the visible change is the
 * color turning to "In your wardrobe".
 *
 * Three reads, joined in the browser (avatar design draft X-04, D-08, §11 item 17):
 *   - the storefront (GET /bridleway-clothiers/storefront): which pieces and colors are
 *     on sale, and the one price (Q-DESK-467: 500 coins);
 *   - the avatar catalog (GET /avatar/catalog): each piece's and color's authored name,
 *     offered only once released; while the dressing room is closed nothing is shown;
 *   - her own wardrobe (GET /avatar): which colors she already owns.
 * A piece is on the rack only when both the shop sells it and the catalog offers it, so
 * nothing un-drawable can be bought. Until then the shop is honestly "Coming soon".
 */

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Shirt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Currency from '@/components/ui/Currency';
import EmptyState from '@/components/ui/EmptyState';
import { Surface } from '@/components/ui/Surface';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import { useAvatarCatalog, useOwnAvatar } from '@/hooks/api/useAvatar';
import { useClothiersStorefront, usePurchaseClothiersPiece } from '@/hooks/api/useClothiers';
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

/** Words for a failed purchase, beside its button (q173); never the server's own text. */
function purchaseFailure(error: unknown): string {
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
      description="Bridleway Clothiers opens once rider avatars arrive. It will dress your avatar in show jackets, shirts, breeches, boots, helmets and gloves."
    />
  </Surface>
);

export const ClothiersCounter: React.FC = () => {
  const storefront = useClothiersStorefront();
  const catalog = useAvatarCatalog();
  const open = catalog.data?.ready === true;
  const own = useOwnAvatar(open);
  const purchase = usePurchaseClothiersPiece();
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
            },
          }}
        />
      </div>
    );
  }
  if (rack.length === 0) {
    return <ComingSoon />;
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
    purchase.mutate(
      { item, color },
      { onSuccess: () => setBought((prev) => new Set(prev).add(keyOf(item, color))) }
    );
  };
  const failedHere = (item: string, color: string) =>
    purchase.isError && purchase.variables?.item === item && purchase.variables?.color === color;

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
                const isBuying =
                  purchase.isPending &&
                  purchase.variables?.item === piece.item &&
                  purchase.variables?.color === color.id;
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
                        <span className="clothiers-color__owned">In your wardrobe</span>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={purchase.isPending}
                          pending={isBuying}
                          onClick={() => buy(piece.item, color.id)}
                          aria-label={`Buy the ${color.label.toLowerCase()} ${piece.label.toLowerCase()} for ${price.toLocaleString('en-US')} EQ`}
                        >
                          Buy <Currency amount={price} />
                        </Button>
                      )}
                      {failedHere(piece.item, color.id) && (
                        <InlineError message={purchaseFailure(purchase.error)} />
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
