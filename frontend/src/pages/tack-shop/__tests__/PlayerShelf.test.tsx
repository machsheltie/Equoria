/**
 * The players' shelf and the sell counter in the Tack Shop (Equoria-8o83w.3; owner rulings
 * Q-DESK-951 B, 957 A, 995 to 1000 A, 2026-10-26). The stubbed shop is in playerShelf.testHelpers.
 */

import { describe, it, expect } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import {
  buttonIn,
  counterRow,
  gate,
  newClient,
  openShelf,
  renderTackShop,
  shelfRow,
} from './playerShelf.testHelpers';

const halter = 'Handcrafted Halter';
const blanket = 'Handwoven Blanket';
const offer300 = { pieceId: 'p300', good: 'halter' as const, price: 300 };
const offer450 = { pieceId: 'p450', good: 'halter' as const, price: 450 };

describe('the shelf', () => {
  it('sells the piece it offers, at the price on the button, with no receipt', async () => {
    const books = openShelf({ pieces: [offer450, offer300] });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    expect(row).toHaveTextContent('+2 in Conformation Shows');
    expect(row).toHaveTextContent('2 on the shelf');
    const button = buttonIn(row, `${halter}: Buy for 300 EQ`);
    expect(button).toHaveTextContent('Buy for 300 EQ');
    await user.click(button);
    await waitFor(() => expect(buttonIn(row, /Buy for 450 EQ/)).toBeEnabled());
    expect(books.sent).toEqual([{ route: 'buy', body: { pieceId: 'p300' } }]);
    expect(screen.getByTestId('top-bar')).toHaveTextContent('700 EQ, 1 owned');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/receipt|balance|confirm|history/i)).not.toBeInTheDocument();
  });

  it('keeps a sold-out good in view, with a button that cannot be pressed', async () => {
    openShelf({ known: ['halter', 'blanket'], pieces: [offer300] });
    renderTackShop();
    const row = await shelfRow(blanket);
    expect(buttonIn(row, `${blanket}: Sold out`)).toBeDisabled();
    expect(row).toHaveTextContent('Coming soon');
  });

  it('says so when nobody has put anything on the shelf yet', async () => {
    openShelf({ known: [] });
    renderTackShop();
    expect(await screen.findByText(/Nothing is on the players’ shelf yet/)).toBeInTheDocument();
  });

  it('buys nothing with the second click of a double click, though a dearer piece is next', async () => {
    const books = openShelf({ pieces: [offer300, offer450] });
    renderTackShop();
    const row = await shelfRow(halter);
    fireEvent.click(buttonIn(row, /Buy for 300 EQ/), { detail: 1 });
    await waitFor(() => expect(buttonIn(row, /Buy for 450 EQ/)).toBeEnabled());
    fireEvent.click(buttonIn(row, /Buy for 450 EQ/), { detail: 2 });
    fireEvent.click(buttonIn(row, /Buy for 450 EQ/), { detail: 3 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(books.sent).toHaveLength(1);
    expect(books.money).toBe(700);
  });

  it('buys nothing more while Enter is held down', async () => {
    openShelf({ pieces: [offer300] });
    renderTackShop();
    const button = buttonIn(await shelfRow(halter), /Buy for 300 EQ/);
    // `false` means the browser was told not to turn this key into a click.
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
  });

  it('sells nothing until the shelf has been read again', async () => {
    const books = openShelf({ pieces: [offer300, offer450] });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    const held = gate();
    books.holdShelf = held.opened;
    await user.click(buttonIn(row, /Buy for 300 EQ/));
    await waitFor(() => expect(books.reads.shelf).toBe(2));
    expect(within(row).getByRole('button')).toBeDisabled();
    held.open();
    await waitFor(() => expect(buttonIn(row, /Buy for 450 EQ/)).toBeEnabled());
  });

  it('shows a refusal at the button that caused it, never the server text', async () => {
    const books = openShelf({ pieces: [offer300, offer450] });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    books.pieces = books.pieces.filter(({ pieceId }) => pieceId !== 'p300');
    await user.click(buttonIn(row, /Buy for 300 EQ/));
    expect(await within(row).findByRole('alert')).toHaveTextContent(
      "That one just went. The button shows what's left."
    );
    expect(buttonIn(row, /Buy for 450 EQ/)).toBeEnabled();
    expect(books.money).toBe(1000);
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('says when the EQ does not cover the piece', async () => {
    openShelf({ pieces: [offer300], money: 299 });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    await user.click(buttonIn(row, /Buy for 300 EQ/));
    expect(await within(row).findByRole('alert')).toHaveTextContent(
      'Not enough EQ for this piece.'
    );
  });

  it('after a lost answer reads shelf, inventory and EQ again, and sends nothing twice', async () => {
    const books = openShelf({
      pieces: [offer300, offer450],
      answer: () => HttpResponse.error(),
    });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    await waitFor(() => expect(books.reads).toEqual({ shelf: 1, inventory: 1, profile: 1 }));
    await user.click(buttonIn(row, /Buy for 300 EQ/));
    expect(await within(row).findByRole('alert')).toHaveTextContent(
      "No answer came back. If the piece is yours, it's in your inventory."
    );
    expect(books.reads).toEqual({ shelf: 2, inventory: 2, profile: 2 });
    expect(books.sent).toHaveLength(1);
    expect(screen.getByTestId('top-bar')).toHaveTextContent('700 EQ, 1 owned');
    expect(buttonIn(row, /Buy for 450 EQ/)).toBeEnabled();
  });

  it('is read anew each time the page opens, and sells nothing from the old one', async () => {
    const books = openShelf({ pieces: [offer300] });
    const client = newClient();
    const first = renderTackShop(client);
    await shelfRow(halter);
    first.unmount();
    books.pieces = [offer450];
    const held = gate();
    books.holdShelf = held.opened;
    renderTackShop(client);
    await waitFor(() => expect(books.reads.shelf).toBe(2));
    expect(screen.queryByRole('button', { name: /Buy for 300 EQ/ })).not.toBeInTheDocument();
    held.open();
    expect(buttonIn(await shelfRow(halter), /Buy for 450 EQ/)).toBeEnabled();
  });
});

describe("the player's own pieces", () => {
  const mine = { pieceId: 'm1', good: 'halter' as const, price: 200, mine: true };

  it('are never offered to the player, and go back with one click', async () => {
    const books = openShelf({ pieces: [mine] });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    expect(row).toHaveTextContent('Only yours is on the shelf');
    expect(row).toHaveTextContent('Yours, 200 EQ');
    expect(within(row).queryByRole('button', { name: /Buy/ })).not.toBeInTheDocument();
    await user.click(buttonIn(row, `Take back: ${halter}, 200 EQ`));
    await waitFor(() => expect(buttonIn(row, `${halter}: Sold out`)).toBeInTheDocument());
    expect(books.sent).toEqual([{ route: 'take-back', body: { pieceId: 'm1' } }]);
    expect(await counterRow(halter)).toBeInTheDocument();
  });

  it('share a line at one price, and the one listed last goes back first', async () => {
    const books = openShelf({
      pieces: [mine, { ...mine, pieceId: 'm2' }, { ...mine, pieceId: 'm3', price: 250 }],
    });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    expect(row).toHaveTextContent('Only yours are on the shelf');
    expect(row).toHaveTextContent('2 of yours, 200 EQ each');
    await user.click(buttonIn(row, `Take one back: ${halter}, 200 EQ`));
    await waitFor(() => expect(row).toHaveTextContent('Yours, 200 EQ'));
    expect(books.sent).toEqual([{ route: 'take-back', body: { pieceId: 'm2' } }]);
  });

  it('that sold meanwhile are said to be off the shelf, in their own words', async () => {
    const books = openShelf({ pieces: [mine] });
    const user = userEvent.setup();
    renderTackShop();
    const row = await shelfRow(halter);
    books.pieces = [];
    await user.click(buttonIn(row, /Take back/));
    expect(await within(row).findByRole('alert')).toHaveTextContent(
      "That one isn't on the shelf any more."
    );
  });
});

describe('the sell counter', () => {
  const owned = [
    { inventoryItemId: 'i1', good: 'halter' as const },
    { inventoryItemId: 'i2', good: 'halter' as const },
  ];

  it('is not there for a player with nothing to sell', async () => {
    openShelf({ pieces: [offer300] });
    renderTackShop();
    await shelfRow(halter);
    expect(screen.queryByRole('heading', { name: /sell/i })).not.toBeInTheDocument();
  });

  it('repeats the named price on the button and lists one piece at it, once', async () => {
    const books = openShelf({ known: [], owned });
    const user = userEvent.setup();
    renderTackShop();
    const row = await counterRow(halter);
    expect(row).toHaveTextContent('You have 2');
    expect(buttonIn(row, /Put on the shelf/)).toBeDisabled();
    await user.type(within(row).getByRole('textbox', { name: /price/i }), '1250');
    const button = buttonIn(row, `Put on the shelf for 1,250 EQ: ${halter}`);
    expect(button).toHaveTextContent('Put on the shelf for 1,250 EQ');
    fireEvent.click(button, { detail: 1 });
    fireEvent.click(button, { detail: 2 });
    await waitFor(() => expect(row).toHaveTextContent('You have 1'));
    expect(books.sent).toEqual([{ route: 'list', body: { inventoryItemId: 'i1', price: 1250 } }]);
  });

  it.each(['0', '-5', '2.5', '10000000', '1,5', 'abc'])(
    'does not take "%s" for a price, and says what it takes',
    async (typed) => {
      openShelf({ known: [], owned });
      const user = userEvent.setup();
      renderTackShop();
      const row = await counterRow(halter);
      await user.type(within(row).getByRole('textbox'), typed);
      await user.tab();
      expect(buttonIn(row, /Put on the shelf/)).toBeDisabled();
      expect(within(row).getByRole('textbox')).toHaveAccessibleDescription(
        'Name a whole price from 1 to 9,999,999 EQ.'
      );
    }
  );

  it.each([
    ['1', 1, '1'],
    ['9,999,999', 9_999_999, '9,999,999'],
  ])('takes "%s"', async (typed, price, shown) => {
    const books = openShelf({ known: [], owned });
    const user = userEvent.setup();
    renderTackShop();
    const row = await counterRow(halter);
    await user.type(within(row).getByRole('textbox'), typed);
    await user.click(buttonIn(row, new RegExp(`for ${shown} EQ`)));
    await waitFor(() => expect(books.sent[0]?.body.price).toBe(price));
  });

  it('says why a piece on a horse cannot be sold, and where to take it off', async () => {
    openShelf({ owned: [{ ...owned[0], worn: true }] });
    renderTackShop();
    const row = await counterRow(halter);
    expect(row).toHaveTextContent('A horse is wearing this');
    expect(within(row).getByRole('link', { name: /inventory/i })).toHaveAttribute(
      'href',
      '/inventory'
    );
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
  });

  it('sells the piece in the tack room, not the one on the horse', async () => {
    const books = openShelf({ owned: [{ ...owned[0], worn: true }, owned[1]] });
    const user = userEvent.setup();
    renderTackShop();
    const row = await counterRow(halter);
    await user.type(within(row).getByRole('textbox'), '90');
    await user.click(buttonIn(row, /for 90 EQ/));
    await waitFor(() => expect(books.sent[0]?.body.inventoryItemId).toBe('i2'));
  });

  it('says when the player already has 20 of a good on the shelf', async () => {
    openShelf({
      pieces: Array.from({ length: 20 }, (_, i) => ({ ...offer300, pieceId: `m${i}`, mine: true })),
      owned,
    });
    renderTackShop();
    const row = await counterRow(halter);
    expect(row).toHaveTextContent('You already have 20 of these on the shelf.');
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
  });

  it('says a piece is gone, even when its place on the counter went with it', async () => {
    const books = openShelf({ owned: [owned[0]] });
    const user = userEvent.setup();
    renderTackShop();
    const row = await counterRow(halter);
    await user.type(within(row).getByRole('textbox'), '90');
    books.owned = [];
    await user.click(buttonIn(row, /for 90 EQ/));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "That piece isn't in your inventory any more."
    );
    expect(row).not.toBeInTheDocument();
  });
});
