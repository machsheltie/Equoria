/**
 * More orders of pressing Buy after a lost answer (Equoria-vnu9z): a second purchase at once,
 * two lost answers, a duplicated tab, blocked storage, and the Tack Shop when the item's card
 * is not on the page as the answer comes. Set up by `@/test/shopAfterLostAnswer`.
 */

import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { FakeEventSource } from '@/test/fakeEventSource';
import { createAppQueryClient } from '@/lib/queryClient';
import { tackShopKeys } from '@/hooks/api/useTackShop';
import {
  feed,
  ok,
  otherSaddle,
  plume,
  saddle,
  start,
  tryAgain,
  shops,
  shopWorld,
} from '@/test/shopAfterLostAnswer';

describe.each(shops)('$shop after a dropped connection (Equoria-vnu9z)', (shop) => {
  const { buyButton, price } = shop;
  const {
    world,
    onlyAt,
    save,
    open,
    shows,
    click,
    pressBuy,
    hold,
    isTold,
    isNotTold,
    pressAndLoseConnection,
    goTo,
  } = shopWorld(shop);

  it('buys a second one at once after a purchase that was answered', async () => {
    world.lostAnswers = 0;
    await open();

    await pressBuy();
    await shows(start - price);
    isNotTold();
    await pressBuy();
    await shows(start - 2 * price);
    expect(world.sent[1]).not.toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    isNotTold();
  });

  /** Design rows 7 and 9: two lost answers, and the second purchase is answered first. */
  it.each([
    { row: 7, refused: false },
    { row: 9, refused: true },
  ])(
    'is told of the older of two lost purchases after the newer one was answered (row $row)',
    async ({ refused }) => {
      world.lostAnswers = 2;
      if (refused) world.turnedAway = { 3: 400 };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      // B again: refused in row 9, answered in row 7.
      await pressBuy('other');

      await pressBuy();
      expect(world.sent[world.sent.length - 1]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(2);
      await isTold();

      if (refused) {
        // The refused one had been paid too: it is the same press still.
        await pressBuy('other');
        expect(world.sent[world.sent.length - 1]).toBe(world.sent[1]);
        expect(world.charged.size).toBe(2);
      }
    }
  );

  it('is told when the lost purchase was saved after a newer one was answered (row 11)', async () => {
    world.savesAtOnce = false;
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');
    save(world.sent[0]);

    await pressBuy();
    expect(world.sent[2]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    await isTold();
  });

  it('is told when something bought between a refusal and the press (row 12)', async () => {
    // The first thing is refused, the other one lost, the first bought, the other wanted again.
    world.turnedAway = { 1: 400 };
    world.lostAnswers = 2;
    await open();
    await pressBuy();
    await pressBuy('other');
    await pressBuy();
    expect(world.charged.size).toBe(2);
    isNotTold();

    await pressBuy('other');
    expect(world.sent[3]).toBe(world.sent[1]);
    expect(world.charged.size).toBe(2);
    expect(await screen.findByText(/nothing was charged this time/)).toBeInTheDocument();
    await pressBuy('other');
    expect(world.charged.size).toBe(3);
  });

  it('is told after a 504 for a purchase the shop was still saving (row 21)', async () => {
    world.busy = { turn: 1, status: 504 };
    world.lostAnswers = 0;
    await open();
    await pressBuy();
    save(world.sent[0]);

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await isTold();
  });

  it('keeps the key of a first press that was refused, and buys with it (row 23)', async () => {
    world.turnedAway = { 1: 400 };
    world.lostAnswers = 0;
    await open();
    await pressBuy();
    expect(world.charged.size).toBe(0);

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await shows(start - price);
    isNotTold();
  });

  it('is told in both tabs when the tab was duplicated after the loss (row 24)', async () => {
    await open();
    await pressAndLoseConnection();
    const copied = Object.entries({ ...sessionStorage });

    await pressBuy();
    await isTold();
    await pressBuy();
    const firstTabs = world.sent[world.sent.length - 1];
    expect(world.charged.size).toBe(2);

    // The other tab: the storage as it was copied, and a page of its own.
    cleanup();
    await waitFor(() => expect(world.client.isFetching()).toBe(0));
    world.client.clear();
    world.client = createAppQueryClient();
    FakeEventSource.reset();
    sessionStorage.clear();
    for (const [name, value] of copied) sessionStorage.setItem(name, value);
    await open(start - 2 * price);

    await pressBuy();
    expect(world.sent[world.sent.length - 1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    await isTold();
    await pressBuy();
    expect(world.sent[world.sent.length - 1]).not.toBe(firstTabs);
    expect(world.charged.size).toBe(3);
  });

  it('is told once, and then buys, when the browser blocks its storage', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    const spies = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
      vi.spyOn(Storage.prototype, method).mockImplementation(blocked)
    );
    try {
      await open();
      await pressAndLoseConnection();
      await pressBuy();
      expect(world.sent[1]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(1);
      await isTold();

      await pressBuy();
      expect(world.sent[2]).not.toBe(world.sent[0]);
      expect(world.charged.size).toBe(2);
      isNotTold();
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });

  onlyAt('Feed Shop')(
    'is told of the older of two tiers bought at once, whose loss was never shown (row 10)',
    async () => {
      await open();
      const answer = hold(1);
      await click();
      await click('other');
      await waitFor(() => expect(world.client.isMutating()).toBe(1));
      answer();
      await waitFor(() => expect(world.client.isMutating()).toBe(0));

      await pressBuy();
      expect(world.sent[2]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(2);
      await isTold();
    }
  );

  onlyAt('Feed Shop')('buys another number of packs as another order (row 26)', async () => {
    await open();
    await pressAndLoseConnection();
    fireEvent.click(screen.getByTestId(`pack-increment-${feed.id}`));
    await pressBuy();
    expect(world.sent[1]).not.toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    isNotTold();

    fireEvent.click(screen.getByTestId(`pack-decrement-${feed.id}`));
    await pressBuy();
    expect(world.sent[2]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    await isTold();
  });

  const filterBy = (discipline: string) =>
    fireEvent.change(screen.getByLabelText('Filter by discipline'), {
      target: { value: discipline },
    });

  /** The saddle's answer is lost, and the filter hides its card while it is pressed again. */
  async function answerComesWhileHidden() {
    await open();
    await pressAndLoseConnection();
    const answer = hold(2);
    await click();
    filterBy('Show Jumping');
    expect(screen.queryByTestId(buyButton)).not.toBeInTheDocument();
    answer();
    await waitFor(() => expect(world.client.isMutating()).toBe(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  }

  onlyAt('Tack Shop')(
    'is told at the next press when a filter hid the card as the answer came',
    async () => {
      await answerComesWhileHidden();
      await goTo('Stable');
      await goTo('Shop');

      await pressBuy();
      expect(world.sent[2]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(1);
      await isTold();
    }
  );

  onlyAt('Tack Shop')(
    'is told when something else was bought while the filter hid the card',
    async () => {
      await answerComesWhileHidden();
      await pressBuy('other');
      filterBy('All');

      await pressBuy();
      expect(world.sent[3]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(2);
      await isTold();
    }
  );

  onlyAt('Tack Shop')('says it when the filter is cleared, and the next press buys', async () => {
    await answerComesWhileHidden();
    filterBy('All');
    await isTold();

    await pressBuy();
    expect(world.sent[2]).not.toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
  });

  onlyAt('Tack Shop')(
    'is told at the next press when the list failed to load as the answer came',
    async () => {
      await open();
      await pressAndLoseConnection();
      const answer = hold(2);
      await click();
      server.use(
        http.get('*/api/v1/tack-shop/inventory', () =>
          HttpResponse.json({ success: false, message: 'No' }, { status: 404 })
        )
      );
      await act(() => world.client.invalidateQueries({ queryKey: tackShopKeys.inventory() }));
      expect(await screen.findByTestId('tack-shop-error')).toBeInTheDocument();
      answer();
      await waitFor(() => expect(world.client.isMutating()).toBe(0));
      await goTo('Stable');
      server.use(
        http.get('*/api/v1/tack-shop/inventory', () =>
          ok({
            items: [saddle, otherSaddle],
            categories: { saddle: [saddle, otherSaddle] },
            categoryDisplayNames: { saddle: 'Saddles' },
          })
        )
      );
      await goTo('Shop');

      await pressBuy();
      expect(world.sent[2]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(1);
      await isTold();
    }
  );

  onlyAt('Tack Shop')('says it for a decoration whatever the filter, and then buys', async () => {
    server.use(
      http.get('*/api/v1/tack-shop/inventory', () =>
        ok({ items: [saddle, plume], categories: { saddle: [saddle], decorative: [plume] } })
      )
    );
    await open();
    filterBy('Show Jumping');
    const buy = async () => {
      const button = await screen.findByTestId(`buy-${plume.id}`);
      await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
      fireEvent.click(button);
      await waitFor(() => expect(world.client.isMutating()).toBe(0));
    };
    await buy();
    expect(await screen.findByText(tryAgain)).toBeInTheDocument();
    await buy();
    expect(await screen.findByText(/nothing was charged this time/)).toBeInTheDocument();
    await buy();
    expect(world.sent[2]).not.toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
  });
});
