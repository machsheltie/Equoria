/**
 * Bridleway Clothiers charges only the price its button shows (Equoria-dhwh1): the press
 * carries that price, and when the price has changed the button shows the new one at once,
 * with the reason beside it. Nothing to confirm: the next press buys at the new price.
 */

import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import {
  PURCHASE,
  STOREFRONT,
  black,
  blackButton,
  findPiece,
  gate,
  jacket,
  navy,
  navyButton,
  ok,
  openShop,
  pressAndHold,
  renderPage,
} from './clothiersShop.testHelpers';

const changedWords = 'The price changed. The button shows the new price.';
const never = () => new Promise<never>(() => {});
const priceChangedTo = (currentPrice: number) =>
  HttpResponse.json(
    // Not the page's own words: it never repeats the server's text.
    { success: false, message: 'server text', data: { code: 'priceChanged', currentPrice } },
    { status: 409 }
  );

/** A shop whose price went up to 600 after the page read 500. */
function shopNowAt600() {
  const sent: unknown[] = [];
  openShop();
  server.use(
    http.post(PURCHASE, async ({ request }) => {
      const body = (await request.json()) as { item: string; color: string; price?: number };
      sent.push(body);
      if (body.price !== 600) return priceChangedTo(600);
      return ok({ item: body.item, color: body.color, cost: 600, remainingMoney: 4400 });
    })
  );
  return sent;
}

describe('Bridleway Clothiers when the price changed since she saw it (Equoria-dhwh1)', () => {
  it('shows the new price and the reason at the button, even while the shop list hangs, and the next press buys', async () => {
    const sent = shopNowAt600();
    const user = userEvent.setup();
    renderPage();
    const piece = await findPiece();
    expect(blackButton()).toHaveTextContent('500');
    server.use(http.get(STOREFRONT, never));

    await user.click(blackButton()!);
    const alert = await within(piece).findByRole('alert');
    expect(alert).toHaveTextContent(changedWords);
    expect(blackButton()!.closest('li')).toContainElement(alert);
    expect(blackButton()).toBeEnabled();
    expect(blackButton()).toHaveTextContent('600');
    expect(blackButton()).toHaveAccessibleName('Buy the black show jacket for 600 EQ');
    // One price for every piece.
    expect(navyButton()).toHaveAccessibleName('Buy the navy show jacket for 600 EQ');
    expect(within(piece).queryByText('In your wardrobe')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(blackButton()!);
    expect(await within(piece).findByText('In your wardrobe')).toBeInTheDocument();
    expect(within(piece).queryByRole('alert')).not.toBeInTheDocument();
    expect(sent).toEqual([
      { item: jacket, color: black, price: 500 },
      { item: jacket, color: black, price: 600 },
    ]);
  });

  it('puts keyboard focus back on the button that shows the new price', async () => {
    const { held } = await pressAndHold(() => priceChangedTo(600));
    server.use(http.get(STOREFRONT, never));
    held.open();
    await screen.findByRole('alert');
    await waitFor(() => expect(blackButton()).toHaveFocus());
    expect(blackButton()).toHaveTextContent('600');
  });

  it('does not speak of a button when the color has left the rack', async () => {
    const { held } = await pressAndHold(() => priceChangedTo(600));
    const list = gate();
    server.use(
      http.get(STOREFRONT, async () => {
        await list.opened;
        return ok({ price: 600, pieces: [{ item: jacket, colors: [navy] }] });
      })
    );
    held.open();
    expect(await screen.findByRole('alert')).toHaveTextContent(changedWords);
    list.open();
    await waitFor(() => expect(blackButton()).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent("That piece isn't on sale right now.");
    expect(navyButton()).toHaveTextContent('600');
  });
});
