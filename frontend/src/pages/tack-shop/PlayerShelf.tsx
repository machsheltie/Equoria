/**
 * PlayerShelf (Equoria-8o83w.3): crafted tack players sell each other, on a shelf in the Tack
 * Shop, with the counter where a player puts up their own (owner rulings Q-DESK-951 B, 957 A,
 * 995 to 1000 A). Just a shop (2026-10-26): one click, the price on the button, and what
 * changes is the shelf and the player's EQ. No receipt, and nobody is named.
 *
 * After any press nothing can be pressed until the shelf has been read again (useShopShelves).
 * The next piece may then stand on the same button at a higher price, so the later clicks of a
 * double click and a held Enter key count for nothing.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import {
  shelfKeys,
  useShelfAction,
  useShelfBusy,
  useShopShelves,
  type ShelfAction,
} from '@/hooks/api/useShopShelves';
import { shelfMessageFor } from '@/lib/http/actionMessage';
import type { ShelfGood, ShelfPiece } from '@/lib/api/shopShelves';
import { categoryIcons } from './constants';
import { SellCounter } from './SellCounter';
import { effectOf, inEq, type ShelfPress } from './shelfWords';
import '@/styles/shopShelf.css';

/** The player's pieces at each price, cheapest first. */
function byPrice(yours: ShelfPiece[]): ShelfPiece[][] {
  const groups = new Map<number, ShelfPiece[]>();
  for (const piece of yours) groups.set(piece.price, [...(groups.get(piece.price) ?? []), piece]);
  return [...groups.values()];
}

interface GoodOnShelfProps {
  good: ShelfGood;
  busy: boolean;
  /** The action that is running or was refused, when it was pressed in this row. */
  last?: ShelfAction;
  refusal: string | null;
  press: ShelfPress;
}

const GoodOnShelf: React.FC<GoodOnShelfProps> = ({ good, busy, last, refusal, press }) => {
  const { goodId, name, forSale, yours, count } = good;
  const effect = effectOf(good);
  const running = (pieces: ShelfPiece[]) =>
    busy && last !== undefined && last.kind !== 'list'
      ? pieces.some(({ pieceId }) => pieceId === last.pieceId)
      : false;

  let sale: React.ReactNode;
  if (forSale) {
    sale = (
      <Button
        type="button"
        variant="secondary"
        className="player-shelf-good__buy"
        aria-label={`${name}: Buy for ${inEq(forSale.price)}`}
        disabled={busy}
        pending={running([forSale])}
        onClick={(event) =>
          press(
            event,
            { kind: 'buy', goodId, pieceId: forSale.pieceId },
            `${name} bought. It is in your inventory.`
          )
        }
      >
        Buy for {inEq(forSale.price)}
      </Button>
    );
  } else if (yours.length > 0) {
    sale = (
      <p className="player-shelf-good__only">
        {yours.length === 1 ? 'Only yours is on the shelf' : 'Only yours are on the shelf'}
      </p>
    );
  } else {
    sale = (
      <Button
        type="button"
        variant="secondary"
        className="player-shelf-good__buy"
        aria-label={`${name}: Sold out`}
        disabled
      >
        Sold out
      </Button>
    );
  }

  return (
    <li className="player-shelf-good" aria-label={name}>
      <span className="player-shelf-good__picture" aria-hidden="true">
        {categoryIcons[good.category] ?? '🏷️'}
      </span>
      <div className="player-shelf-good__words">
        <h3 className="player-shelf-good__name">{name}</h3>
        <p className="player-shelf-good__line">{good.description}</p>
        <p className="player-shelf-good__facts">
          {effect && <span className="player-shelf-good__effect">{effect}</span>}
          {forSale && <span>{count} on the shelf</span>}
        </p>
      </div>
      <div className="player-shelf-good__sale">
        {sale}
        {refusal && last?.kind === 'buy' && <InlineError message={refusal} />}
      </div>
      {(yours.length > 0 || (refusal && last?.kind === 'takeBack')) && (
        <div className="player-shelf-good__yours">
          {byPrice(yours).map((pieces) => {
            const { price } = pieces[0];
            const many = pieces.length > 1;
            const label = many ? 'Take one back' : 'Take back';
            return (
              <p key={price} className="player-shelf-yours">
                <span>
                  {many
                    ? `${pieces.length} of yours, ${inEq(price)} each`
                    : `Yours, ${inEq(price)}`}
                </span>
                <Button
                  type="button"
                  variant="link"
                  className="player-shelf-yours__back"
                  aria-label={`${label}: ${name}, ${inEq(price)}`}
                  disabled={busy}
                  pending={running(pieces)}
                  onClick={(event) =>
                    press(
                      event,
                      // The one listed last: the others keep their place in the line.
                      { kind: 'takeBack', goodId, pieceId: pieces[pieces.length - 1].pieceId },
                      `${name} taken back. It is in your inventory.`
                    )
                  }
                >
                  {label}
                </Button>
              </p>
            );
          })}
          {refusal && last?.kind === 'takeBack' && <InlineError message={refusal} />}
        </div>
      )}
    </li>
  );
};

export const PlayerShelf: React.FC = () => {
  const queryClient = useQueryClient();
  const { data, isError, isFetchedAfterMount, refetch } = useShopShelves();
  const action = useShelfAction();
  const busy = useShelfBusy();
  const [said, setSaid] = useState('');

  // The pressed button is disabled meanwhile, which drops keyboard focus. It goes back to
  // the button, or to the shelf's name when the button has gone or can no longer be pressed.
  const title = useRef<HTMLHeadingElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const button = pressed.current;
    if (!button || busy) return;
    pressed.current = null;
    const active = document.activeElement;
    // Never take focus from something the player has moved to since.
    if (active && active !== document.body) return;
    const target = button.isConnected && !button.disabled ? button : title.current;
    target?.focus({ preventScroll: true });
  }, [busy]);

  const press: ShelfPress = (event, next, done) => {
    if (event.detail > 1) return;
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (queryClient.isMutating({ mutationKey: shelfKeys.action() }) > 0) return;
    pressed.current = event.currentTarget;
    setSaid('');
    action.mutate(next, { onSuccess: () => setSaid(done) });
  };

  const last = action.variables;
  const refusal = action.isError && last ? shelfMessageFor(last.kind, action.error) : null;

  let shelf: React.ReactNode;
  if (isError) {
    shelf = (
      <ErrorState
        title="The players’ shelf didn’t load"
        message="Check your connection and try again."
        retry={{ label: 'Try Again', onClick: () => void refetch() }}
        focusOnMount={false}
      />
    );
  } else if (!data || !isFetchedAfterMount) {
    // Not the last visit's shelf: its prices may be gone.
    shelf = <SectionLoading label="Loading the players’ shelf" minHeight="160px" />;
  } else {
    const { shelves, sellable } = data;
    const listRefusal = last?.kind === 'list' ? refusal : null;
    shelf = (
      <>
        {shelves.length > 0 ? (
          <ul className="player-shelf__goods">
            {shelves.map((good) => {
              const here = last?.goodId === good.goodId;
              return (
                <GoodOnShelf
                  key={good.goodId}
                  good={good}
                  busy={busy}
                  last={here ? last : undefined}
                  refusal={here ? refusal : null}
                  press={press}
                />
              );
            })}
          </ul>
        ) : (
          <p className="player-shelf__empty">
            Nothing is on the players’ shelf yet. A halter or blanket made at the{' '}
            <Link to="/crafting" className="player-shelf__link">
              Leathersmith
            </Link>{' '}
            could be the first.
          </p>
        )}
        {(sellable.length > 0 || listRefusal) && (
          <SellCounter
            shelves={shelves}
            sellable={sellable}
            busy={busy}
            last={last?.kind === 'list' ? last : undefined}
            refusal={listRefusal}
            press={press}
            onNewPrice={() => {
              // An old refusal says nothing about a new price.
              if (listRefusal) action.reset();
            }}
          />
        )}
      </>
    );
  }

  return (
    <section
      className="player-shelf"
      aria-labelledby="player-shelf-title"
      // A held Enter would press the button again as soon as it comes back.
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
      }}
    >
      <header className="player-shelf__sign">
        <h2 id="player-shelf-title" ref={title} tabIndex={-1} className="player-shelf__title">
          Made by players
        </h2>
        <p className="player-shelf__intro">
          Tack from other stables’ workbenches, each piece at its seller’s own price.
        </p>
      </header>
      <p role="status" className="sr-only">
        {said}
      </p>
      {shelf}
    </section>
  );
};
