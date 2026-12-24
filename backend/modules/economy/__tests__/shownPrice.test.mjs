/**
 * shownPrice.test.mjs (Equoria-6ylxn.2)
 *
 * The shared shown price check. A button charges only the price it shows: anything that is
 * not exactly the server's price is refused. The server's own price must be a known whole
 * number: with a plain comparison, a caller that lost its price (undefined or null) would
 * agree with a request that sent none, and the spend would go on unchecked.
 */

import { describe, it, expect } from '@jest/globals';
import { assertShownPrice, PriceChangedError } from '../services/shownPrice.mjs';

const refusalOf = (shown, price) => {
  try {
    assertShownPrice(shown, price);
  } catch (error) {
    return error;
  }
  return null;
};

describe('assertShownPrice', () => {
  it('lets the exact price through, 0 included', () => {
    expect(refusalOf(100, 100)).toBeNull();
    expect(refusalOf(0, 0)).toBeNull();
  });

  it.each([[undefined], [null], ['100'], [99], [101], [100.5], [[100]]])(
    'refuses %p against 100 and carries the price now',
    shown => {
      const refusal = refusalOf(shown, 100);
      expect(refusal).toBeInstanceOf(PriceChangedError);
      expect(refusal.currentPrice).toBe(100);
    },
  );

  it.each([[undefined], [null], [NaN], ['100'], [100.5]])(
    'a server price of %p is a fault, never a match and never a price to show',
    price => {
      const fault = refusalOf(price, price);
      expect(fault).toBeInstanceOf(TypeError);
      expect(fault).not.toBeInstanceOf(PriceChangedError);
    },
  );
});
