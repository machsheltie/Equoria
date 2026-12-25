/**
 * SellCounter (Equoria-8o83w.3): where a player puts crafted tack on the players' shelf. They
 * name the price (Q-DESK-951 B, 996 A) and the button repeats it. Pieces of one good are all
 * alike, so each good has one place on the counter and one piece goes up at a time.
 */

import React, { useId, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import type { ShelfAction } from '@/hooks/api/useShopShelves';
import type { SellablePiece, ShelfGood } from '@/lib/api/shopShelves';
import { effectOf, inEq, type ShelfPress } from './shelfWords';

const highestPrice = 9_999_999;

/** The whole price typed, with or without commas between thousands; null for anything else. */
function priceTyped(text: string): number | null {
  const typed = text.trim();
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(typed)) return null;
  const price = Number(typed.replace(/,/g, ''));
  return price >= 1 && price <= highestPrice ? price : null;
}

interface CounterProps {
  busy: boolean;
  /** The listing that is running or was refused. */
  last?: ShelfAction;
  refusal: string | null;
  press: ShelfPress;
  onNewPrice: () => void;
}

const GoodToSell: React.FC<CounterProps & { pieces: SellablePiece[]; limitReached: boolean }> = ({
  pieces,
  limitReached,
  busy,
  last,
  refusal,
  press,
  onNewPrice,
}) => {
  const { goodId, name } = pieces[0];
  const effect = effectOf(pieces[0]);
  const free = pieces.filter(({ worn }) => !worn);
  const [text, setText] = useState('');
  const [left, setLeft] = useState(false);
  const hintId = useId();
  const price = priceTyped(text);
  const wrong = left && text.trim() !== '' && price === null;
  const label = price === null ? 'Put on the shelf' : `Put on the shelf for ${inEq(price)}`;

  let sale: React.ReactNode;
  if (free.length === 0) {
    sale = (
      <p className="sell-counter-good__reason">
        A horse is wearing this. Take it off in your{' '}
        <Link to="/inventory" className="player-shelf__link">
          Inventory
        </Link>{' '}
        first.
      </p>
    );
  } else if (limitReached) {
    sale = <p className="sell-counter-good__reason">You already have 20 of these on the shelf.</p>;
  } else {
    sale = (
      <div className="sell-counter-good__sale">
        <label className="sell-counter-good__price">
          <span>Your price in EQ</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={text}
            aria-invalid={wrong}
            aria-describedby={wrong ? hintId : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setLeft(false);
              onNewPrice();
            }}
            onBlur={() => setLeft(true)}
          />
        </label>
        <Button
          type="button"
          variant="secondary"
          className="sell-counter-good__list"
          aria-label={`${label}: ${name}`}
          disabled={busy || price === null}
          pending={busy && last !== undefined}
          onClick={(event) => {
            if (price === null) return;
            press(
              event,
              { kind: 'list', goodId, inventoryItemId: free[0].inventoryItemId, price },
              `${name} is on the shelf for ${inEq(price)}.`
            );
          }}
        >
          {label}
        </Button>
        {wrong && (
          <p id={hintId} className="sell-counter-good__hint">
            Name a whole price from 1 to 9,999,999 EQ.
          </p>
        )}
      </div>
    );
  }

  return (
    <li className="sell-counter-good" aria-label={`Sell ${name}`}>
      <div>
        <h4 className="player-shelf-good__name">{name}</h4>
        <p className="player-shelf-good__facts">
          {effect && <span className="player-shelf-good__effect">{effect}</span>}
          {free.length > 0 && <span>You have {free.length}</span>}
        </p>
      </div>
      {sale}
      {refusal && <InlineError className="sell-counter-good__refusal" message={refusal} />}
    </li>
  );
};

export const SellCounter: React.FC<
  CounterProps & { shelves: ShelfGood[]; sellable: SellablePiece[] }
> = ({ shelves, sellable, last, refusal, ...rest }) => {
  const goods = new Map<string, SellablePiece[]>();
  for (const piece of sellable) {
    goods.set(piece.goodId, [...(goods.get(piece.goodId) ?? []), piece]);
  }
  const atCounter = last !== undefined && goods.has(last.goodId);
  return (
    <div className="sell-counter">
      {goods.size > 0 && (
        <>
          <h3 className="sell-counter__title">Sell your own</h3>
          <ul className="sell-counter__goods">
            {[...goods].map(([goodId, pieces]) => {
              const here = last?.goodId === goodId;
              return (
                <GoodToSell
                  key={goodId}
                  {...rest}
                  pieces={pieces}
                  limitReached={shelves.some((good) => good.goodId === goodId && good.limitReached)}
                  last={here ? last : undefined}
                  refusal={here ? refusal : null}
                />
              );
            })}
          </ul>
        </>
      )}
      {refusal && !atCounter && <InlineError message={refusal} />}
    </div>
  );
};
