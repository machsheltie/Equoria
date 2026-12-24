/**
 * The Leathersmith's materials counter (Equoria-8kwrq.2, Equoria-7apqc; owner rulings
 * Q-DESK-994 A, Q-DESK-1059 A, 2026-10-26). The stubbed shop is in materialShop.testHelpers.
 */

import { afterEach, describe, it, expect } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import {
  base,
  BUY,
  buyButton,
  CRAFT,
  gate,
  MATERIALS,
  newClient,
  ok,
  openShop,
  renderPage,
  row,
  ruledPrices,
  TopBarEq,
} from './__tests__/materialShop.testHelpers';

afterEach(() => onlineManager.setOnline(true));

describe('the counter', () => {
  it('sells each material by its authored name, with the fee on the button', async () => {
    openShop();
    renderPage();
    for (const [name, have, price] of [
      ['Leather', 2, 20],
      ['Cloth', 2, 15],
      ['Dye', 2, 10],
      ['Metal', 0, 20],
      ['Thread', 1, 5],
    ] as const) {
      const shelf = await row(name);
      expect(shelf).toHaveTextContent(`You have ${have}`);
      const button = buyButton(shelf);
      expect(button).toHaveTextContent(`Buy 1 for ${price} EQ`);
      expect(button).toHaveAccessibleName(`${name}: Buy 1 for ${price} EQ`);
    }
    expect(screen.getByTestId('crafting-page')).toHaveTextContent(
      /supply that came with your stable/i
    );
  });

  it('charges the price it showed and sends the count it showed, with no receipt', async () => {
    const books = openShop();
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    await user.click(within(leather).getByRole('button', { name: 'One more leather' }));
    await user.click(within(leather).getByRole('button', { name: 'One more leather' }));
    const button = buyButton(leather);
    expect(button).toHaveTextContent('Buy 3 for 60 EQ');
    await user.click(button);
    await waitFor(() => expect(leather).toHaveTextContent('You have 5'));
    expect(books.sent).toEqual([{ material: 'leather', quantity: 3, have: 2, price: 20 }]);
    expect(books.money).toBe(940);
    expect(screen.getByRole('status')).toHaveTextContent('You now have 5 leather.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/receipt|balance|remaining|confirm/i)).not.toBeInTheDocument();
  });

  it('makes a recipe ready without a reload', async () => {
    openShop({ shelf: { leather: 0 } });
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    expect(screen.getByRole('button', { name: 'Craft for 75 EQ' })).toBeDisabled();
    await user.click(buyButton(leather));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Craft for 75 EQ' })).toBeEnabled()
    );
  });

  it.each([
    ['0', '1'],
    ['', '1'],
    ['250', '99'],
    ['2.5', '2'],
    ['2,5', '2'],
  ])(
    'a typed quantity of "%s" becomes %s, never an amount the shop refuses',
    async (typed, kept) => {
      openShop();
      const user = userEvent.setup();
      renderPage();
      const field = within(await row('Dye')).getByRole('textbox', { name: 'How much dye' });
      await user.clear(field);
      if (typed) await user.type(field, typed);
      await user.tab();
      expect(field).toHaveValue(kept);
    }
  );

  it('replaces the 1 when the player taps the field and types', async () => {
    openShop();
    const user = userEvent.setup();
    renderPage();
    const field = within(await row('Dye')).getByRole('textbox', { name: 'How much dye' });
    await user.click(field);
    await user.keyboard('3');
    expect(field).toHaveValue('3');
  });

  it('never turns 2.5 into 25: the button offers the whole number while it is typed', async () => {
    const books = openShop();
    const user = userEvent.setup();
    renderPage();
    const dye = await row('Dye');
    const field = within(dye).getByRole('textbox');
    await user.clear(field);
    await user.type(field, '2.5');
    expect(buyButton(dye)).toHaveTextContent('Buy 2 for 20 EQ');
    await user.click(buyButton(dye));
    await waitFor(() => expect(dye).toHaveTextContent('You have 4'));
    expect(books.sent.map(({ quantity }) => quantity)).toEqual([2]);
  });

  it('never offers nothing for nothing while the field is empty', async () => {
    openShop();
    const user = userEvent.setup();
    renderPage();
    const dye = await row('Dye');
    await user.clear(within(dye).getByRole('textbox'));
    const button = buyButton(dye);
    expect(button).toHaveTextContent('Buy for 10 EQ each');
    expect(button).toHaveAccessibleName('Dye: Buy for 10 EQ each');
    expect(button).toBeDisabled();
  });

  it('says the new quantity and fee aloud after plus and minus', async () => {
    openShop();
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    const said = screen.getByRole('status');
    await user.click(within(leather).getByRole('button', { name: 'One more leather' }));
    expect(said).toHaveTextContent('2 leather for 40 EQ.');
    await user.click(within(leather).getByRole('button', { name: 'One less leather' }));
    expect(said).toHaveTextContent('1 leather for 20 EQ.');
    await user.click(buyButton(leather));
    await waitFor(() => expect(said).toHaveTextContent('You now have 3 leather.'));
    // Typing is heard as it is typed; an old sentence does not stay behind.
    await user.type(within(leather).getByRole('textbox'), '2');
    expect(said).toHaveTextContent('');
  });

  it('says metal has no use yet only while no open recipe needs it', async () => {
    openShop();
    const visit = renderPage();
    const note = /nothing your workshop makes yet needs/i;
    expect(await row('Metal')).toHaveTextContent('Nothing your workshop makes yet needs metal.');
    expect(await row('Leather')).not.toHaveTextContent(note);
    visit.unmount();
    openShop({ metalUnlocked: true });
    renderPage();
    expect(await row('Metal')).not.toHaveTextContent(note);
  });

  it.each([
    ['an older server that sends no prices', null],
    ['nothing on sale', []],
  ])('is not there with %s: the page is as it was', async (_name, forSale) => {
    openShop({ forSale });
    renderPage();
    expect(await screen.findByText('Material Stockpile')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('crafting-page')).toHaveTextContent(/has no other store/i);
  });

  it('never prints a code name for something it does not know', async () => {
    openShop({ forSale: [...ruledPrices, { material: 'snowflakeLace', price: 9 }] });
    renderPage();
    await row('Leather');
    expect(screen.queryByText(/snowflakeLace/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /buy/i })).toHaveLength(5);
  });
});

describe('a purchase that is refused', () => {
  it('says there is not enough EQ at its own button', async () => {
    const books = openShop({ money: 10 });
    const user = userEvent.setup();
    renderPage();
    await user.click(buyButton(await row('Leather')));
    expect(await within(await row('Leather')).findByRole('alert')).toHaveTextContent(
      'Not enough EQ for that.'
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(books.charges).toBe(0);
    expect(buyButton(await row('Leather'))).toBeEnabled();
  });

  it('shows the new price when it changed since the page was read, and sells on a new press', async () => {
    const books = openShop();
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    expect(buyButton(leather)).toHaveTextContent('Buy 1 for 20 EQ');
    books.forSale!.find((entry) => entry.material === 'leather')!.price = 25;
    await user.click(buyButton(leather));
    expect(await within(leather).findByRole('alert')).toHaveTextContent(
      'The price changed. The button shows the new price.'
    );
    expect(buyButton(leather)).toHaveAccessibleName('Leather: Buy 1 for 25 EQ');
    expect(leather).toHaveTextContent('You have 2');
    expect(books).toMatchObject({ charges: 0, money: 1000 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(buyButton(leather));
    await waitFor(() => expect(leather).toHaveTextContent('You have 3'));
    expect(books.sent.map(({ price }) => price)).toEqual([20, 25]);
    expect(books).toMatchObject({ charges: 1, money: 975 });
  });

  it('shows the new count when the shelf changed elsewhere, uncharged', async () => {
    const books = openShop();
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    books.shelf.leather = 1;
    await user.click(buyButton(leather));
    expect(await within(leather).findByRole('alert')).toHaveTextContent(
      'Your shelf just changed. Here is what you have now.'
    );
    expect(leather).toHaveTextContent('You have 1');
    expect(books.charges).toBe(0);
  });
});

describe('a purchase is charged once', () => {
  it('when the button is pressed twice before the page redraws', async () => {
    const books = openShop();
    renderPage();
    const leather = await row('Leather');
    const button = buyButton(leather);
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    await waitFor(() => expect(leather).toHaveTextContent('You have 3'));
    expect(books.sent).toHaveLength(1);
  });

  it('when its answer is lost: the page shows it bought, not a failure to try again', async () => {
    const books = openShop({ answer: () => HttpResponse.error() });
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    await user.click(buyButton(leather));
    await waitFor(() => expect(leather).toHaveTextContent('You have 3'));
    await waitFor(() => expect(buyButton(leather)).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('You now have 3 leather.');
    expect(books.charges).toBe(1);
  });

  it('and says it failed when it never reached the shop, then sells on a new press', async () => {
    const books = openShop();
    server.use(http.post(BUY, () => HttpResponse.error(), { once: true }));
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    await user.click(buyButton(leather));
    expect(await within(leather).findByRole('alert')).toBeInTheDocument();
    expect(books.charges).toBe(0);
    await user.click(buyButton(leather));
    await waitFor(() => expect(leather).toHaveTextContent('You have 3'));
    expect(books.charges).toBe(1);
  });

  it('and nothing is sold until the materials have been read again', async () => {
    openShop({ answer: () => HttpResponse.error() });
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    const reading = gate();
    let reads = 0;
    server.use(
      http.get(MATERIALS, async () => {
        reads += 1;
        await reading.opened;
        return ok({
          materials: { leather: 3, cloth: 2, dye: 2, metal: 0, thread: 1 },
          workshopTier: 0,
          forSale: ruledPrices,
        });
      })
    );
    await user.click(buyButton(leather));
    await waitFor(() => expect(reads).toBe(1));
    for (const button of screen.getAllByRole('button', { name: /buy/i })) {
      expect(button).toBeDisabled();
    }
    reading.open();
    await waitFor(() => expect(buyButton(leather)).toBeEnabled());
    expect(leather).toHaveTextContent('You have 3');
  });

  it('and nothing is sold when they cannot be read, until Try Again reads them', async () => {
    let down = false;
    const books = openShop({
      answer: () => {
        down = true;
        return HttpResponse.error();
      },
    });
    server.use(
      http.get(MATERIALS, () =>
        down
          ? HttpResponse.error()
          : ok({ materials: { ...books.shelf }, workshopTier: 0, forSale: ruledPrices })
      )
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(buyButton(await row('Leather')));
    const retry = await screen.findByRole('button', { name: 'Try Again' });
    expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument();
    down = false;
    await user.click(retry);
    expect(await row('Leather')).toHaveTextContent('You have 3');
    expect(books.charges).toBe(1);
  });

  it('and nothing else is sold if the player leaves and returns before the answer', async () => {
    const held = gate();
    const books = openShop({
      answer: async (saved) => {
        await held.opened;
        return ok(saved);
      },
    });
    const qc = newClient();
    const user = userEvent.setup();
    const visit = renderPage(qc);
    await user.click(buyButton(await row('Leather')));
    await waitFor(() => expect(books.charges).toBe(1));
    visit.unmount();
    renderPage(qc);
    const cloth = await row('Cloth');
    expect(buyButton(cloth)).toBeDisabled();
    held.open();
    await waitFor(() => expect(buyButton(cloth)).toBeEnabled());
    expect(await row('Leather')).toHaveTextContent('You have 3');
  });

  it('and waits while a craft is using the materials, then sends the count left', async () => {
    const books = openShop();
    const held = gate();
    server.use(
      http.post(CRAFT, async () => {
        await held.opened;
        books.shelf.leather -= 1;
        return HttpResponse.error();
      })
    );
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    await user.click(screen.getByRole('button', { name: 'Craft for 75 EQ' }));
    await waitFor(() => expect(buyButton(leather)).toBeDisabled());
    held.open();
    await waitFor(() => expect(buyButton(leather)).toBeEnabled());
    expect(leather).toHaveTextContent('You have 1');
    await user.click(buyButton(leather));
    await waitFor(() =>
      expect(books.sent).toEqual([{ material: 'leather', quantity: 1, have: 1, price: 20 }])
    );
  });
});

describe('the workshop beside the counter', () => {
  const craftButton = () => screen.getByRole('button', { name: 'Craft for 75 EQ' });

  /** A craft that succeeds and uses one leather. */
  function craftUsesLeather(books: ReturnType<typeof openShop>) {
    const crafts = { count: 0 };
    server.use(
      http.post(CRAFT, () => {
        crafts.count += 1;
        books.shelf.leather -= 1;
        return ok({ newBalance: books.money });
      })
    );
    return crafts;
  }

  it('crafts nothing while a purchase is unanswered, so a lost answer still shows as bought', async () => {
    const held = gate();
    const books = openShop({
      answer: async () => {
        await held.opened;
        return HttpResponse.error();
      },
    });
    const crafts = craftUsesLeather(books);
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    await user.click(buyButton(leather));
    await waitFor(() => expect(books.charges).toBe(1));
    await user.click(craftButton());
    held.open();
    await waitFor(() => expect(buyButton(leather)).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('You now have 3 leather.');
    expect(crafts.count).toBe(0);
    await waitFor(() => expect(craftButton()).toBeEnabled());
  });

  it('sells nothing after a craft until the materials have been read again', async () => {
    const books = openShop();
    craftUsesLeather(books);
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    const reading = gate();
    let reads = 0;
    server.use(
      http.get(MATERIALS, async () => {
        reads += 1;
        await reading.opened;
        return ok({ materials: { ...books.shelf }, workshopTier: 0, forSale: ruledPrices });
      })
    );
    await user.click(craftButton());
    await waitFor(() => expect(reads).toBe(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(buyButton(leather)).toBeDisabled();
    reading.open();
    await waitFor(() => expect(buyButton(leather)).toBeEnabled());
    expect(leather).toHaveTextContent('You have 1');
  });

  const topBar = () => screen.getByTestId('top-bar-eq');

  it('shows the EQ left in the top bar as soon as the shop answers', async () => {
    openShop();
    const user = userEvent.setup();
    renderPage(newClient(), <TopBarEq />);
    const leather = await row('Leather');
    await waitFor(() => expect(topBar()).toHaveTextContent('1000'));
    // The profile is not read again here: only the shop's answer can say it.
    const held = gate();
    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        await held.opened;
        return HttpResponse.error();
      })
    );
    await user.click(buyButton(leather));
    await waitFor(() => expect(topBar()).toHaveTextContent('980'));
    held.open();
  });

  it('reads the top bar EQ again when the answer to a purchase was lost', async () => {
    openShop({ answer: () => HttpResponse.error() });
    const user = userEvent.setup();
    renderPage(newClient(), <TopBarEq />);
    const leather = await row('Leather');
    await waitFor(() => expect(topBar()).toHaveTextContent('1000'));
    await user.click(buyButton(leather));
    await waitFor(() => expect(topBar()).toHaveTextContent('980'));
  });
});

describe('by keyboard alone', () => {
  /** Focus drops to the page when a browser disables the focused button; jsdom keeps it. */
  function dropFocus() {
    const passing = document.body.appendChild(document.createElement('input'));
    act(() => passing.focus());
    passing.remove();
    expect(document.body).toHaveFocus();
  }

  it.each([
    ['after buying', 1000],
    ['after a refusal', 0],
  ])('focus returns to the pressed button %s', async (_name, money) => {
    const books = openShop({ money });
    const held = gate();
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    within(leather).getByRole('textbox').focus();
    await user.keyboard('{Control>}a{/Control}2{Tab}{Tab}');
    expect(buyButton(leather)).toHaveFocus();
    server.use(
      http.get(MATERIALS, async () => {
        await held.opened;
        return ok({ materials: { ...books.shelf }, workshopTier: 0, forSale: ruledPrices });
      })
    );
    await user.keyboard('{Enter}');
    await waitFor(() => expect(books.sent).toHaveLength(1));
    expect(books.sent[0].quantity).toBe(2);
    await waitFor(() => expect(buyButton(leather)).toBeDisabled());
    dropFocus();
    held.open();
    await waitFor(() => expect(buyButton(leather)).toHaveFocus());
  });

  it('stepping down to one and past it keeps focus and stays at one', async () => {
    openShop();
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    await user.click(within(leather).getByRole('button', { name: 'One more leather' }));
    const less = within(leather).getByRole('button', { name: 'One less leather' });
    less.focus();
    await user.keyboard('{Enter}{Enter}');
    expect(less).toHaveFocus();
    expect(less).toBeEnabled();
    expect(within(leather).getByRole('textbox')).toHaveValue('1');
  });

  it('focus stays where the player moved it meanwhile', async () => {
    const held = gate();
    openShop({
      answer: async (saved) => {
        await held.opened;
        return ok(saved);
      },
    });
    const user = userEvent.setup();
    renderPage();
    const leather = await row('Leather');
    await user.click(buyButton(leather));
    const elsewhere = within(await row('Dye')).getByRole('textbox');
    act(() => elsewhere.focus());
    held.open();
    await waitFor(() => expect(leather).toHaveTextContent('You have 3'));
    expect(elsewhere).toHaveFocus();
  });
});
