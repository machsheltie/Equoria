/**
 * The shown price check (Equoria-6ylxn.1): a button charges only the price it shows.
 *
 * The request carries `price`, exactly what the pressed button showed. Inside the charging
 * transaction, after "not found" and "already done" and before the debit, call
 * `assertShownPrice(req.body.price, price)`. Throwing there rolls everything back; answer
 * the error with `sendPriceChanged`. The page then shows `currentPrice` on the button.
 */

export class PriceChangedError extends Error {
  /** @param {number} currentPrice the price now, for the button */
  constructor(currentPrice) {
    super('The price changed. The button shows the new price.');
    this.name = 'PriceChangedError';
    this.currentPrice = currentPrice;
  }
}

/** Throws unless `shown` is exactly `price`: a missing price or text is refused too. */
export function assertShownPrice(shown, price) {
  if (shown !== price) {
    throw new PriceChangedError(price);
  }
}

/** The one answer to a changed price: 409, nothing charged. */
export function sendPriceChanged(res, error) {
  return res.status(409).json({
    success: false,
    message: error.message,
    data: { code: 'priceChanged', currentPrice: error.currentPrice },
  });
}
