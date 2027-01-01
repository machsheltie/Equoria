/**
 * The Horse Trader, the Tack Shop and the Feed Shop after a dropped connection
 * (Equoria-vnu9z): the answer to a purchase is lost, and the live event stream with it.
 * Pressing Buy for the same thing again is the same press, charged once, whatever the page did
 * meanwhile: it read the balance by itself, bought something else, was left or was reloaded.
 * The page says that the earlier purchase went through, and the press after that buys.
 *
 * Real pages, hooks, event stream, transport and app QueryClient; MSW answers the network
 * (`@/test/shopAfterLostAnswer`).
 */

import { describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { FakeEventSource } from '@/test/fakeEventSource';
import { createAppQueryClient } from '@/lib/queryClient';
import { start, tryAgain, shops, shopWorld } from '@/test/shopAfterLostAnswer';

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
    connectionReturns,
    goTo,
  } = shopWorld(shop);

  it('Buy is the same press while the message stands, although the page caught up', async () => {
    await open();
    await pressAndLoseConnection();
    await connectionReturns();
    await shows(start - price);
    expect(screen.getByText(tryAgain)).toBeInTheDocument();

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await waitFor(() => expect(screen.queryByText(tryAgain)).not.toBeInTheDocument());

    // Answered: the next press is another purchase.
    await pressBuy();
    expect(world.charged.size).toBe(2);
  });

  it('Buy is the same press when the purchase was saved after the page caught up', async () => {
    world.savesAtOnce = false;
    await open();
    await pressAndLoseConnection();
    await connectionReturns();
    await shows(start);
    save(world.sent[0]);

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
  });

  it('Buy is the same press when the purchase pressed after it was not answered either', async () => {
    world.lostAnswers = 2;
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');
    expect(await screen.findByText(tryAgain)).toBeInTheDocument();
    expect(world.sent[1]).not.toBe(world.sent[0]);
    await connectionReturns();
    await shows(start - 2 * price);
    expect(screen.getByText(tryAgain)).toBeInTheDocument();

    await pressBuy();
    expect(world.sent[2]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
  });

  it.each([429, 503])(
    'Buy is the same press when the purchase pressed after it met a busy shop (%i)',
    async (status) => {
      world.busy = { turn: 2, status };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      await connectionReturns();
      await shows(start - price);

      await pressBuy();
      expect(world.sent[2]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(1);
    }
  );

  it.each([429, 503])(
    'Buy of the older purchase after a busy answer (%i) leaves the newer one the same press',
    async (status) => {
      world.lostAnswers = 2;
      world.busy = { turn: 3, status };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      await pressBuy('other');
      expect(world.sent[2]).toBe(world.sent[1]);

      await pressBuy();
      expect(world.sent[3]).toBe(world.sent[0]);
      await shows(start - 2 * price);

      await pressBuy('other');
      expect(world.sent[4]).toBe(world.sent[1]);
      expect(world.charged.size).toBe(2);
    }
  );

  it('Buy is told first, then buys, when the player left the message behind and the balance changed', async () => {
    await open();
    await pressAndLoseConnection();
    await goTo('Stable');
    await connectionReturns();
    await shows(start - price);
    await goTo('Shop');
    expect(screen.queryByText(tryAgain)).not.toBeInTheDocument();

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(world.sent[2]).not.toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    isNotTold();
  });

  it('Buy is told first, then buys, when the balance changed and the player then left the message behind', async () => {
    await open();
    await pressAndLoseConnection();
    await connectionReturns();
    await shows(start - price);
    await goTo('Stable');
    await goTo('Shop');

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(world.sent[2]).not.toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    isNotTold();
  });

  it('Buy is the same press when the message was left behind but the balance is as before', async () => {
    world.savesAtOnce = false;
    await open();
    await pressAndLoseConnection();
    await goTo('Stable');
    await connectionReturns();
    await shows(start);
    save(world.sent[0]);
    await goTo('Shop');

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
  });

  it('says that the earlier purchase went through, and the next press buys', async () => {
    await open();
    await pressAndLoseConnection();
    await pressBuy();
    expect(world.charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(world.sent[2]).not.toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    isNotTold();
  });

  it('is told when something else was bought between the lost answer and the press', async () => {
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');
    await shows(start - 2 * price);

    await pressBuy();
    expect(world.sent[2]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(2);
    await isTold();
  });

  it('is told when the page was loaded again after the lost answer', async () => {
    await open();
    await pressAndLoseConnection();
    cleanup();
    await waitFor(() => expect(world.client.isFetching()).toBe(0));
    world.client.clear();
    world.client = createAppQueryClient();
    FakeEventSource.reset();
    await open(start - price);

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await isTold();
  });

  it('is still told at the next press when the shop was left while that answer was on its way', async () => {
    await open();
    await pressAndLoseConnection();
    const answer = hold(2);
    await click();
    await goTo('Stable');
    answer();
    await waitFor(() => expect(world.client.isMutating()).toBe(0));
    await goTo('Shop');
    isNotTold();

    await pressBuy();
    expect(world.sent[2]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await isTold();

    await pressBuy();
    expect(world.charged.size).toBe(2);
  });

  it('buys with the usual words when nothing had been charged for the lost press', async () => {
    world.savesAtOnce = false;
    await open();
    await pressAndLoseConnection();

    await pressBuy();
    expect(world.sent[1]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await shows(start - price);
    if (shop.doneWords) expect(await screen.findByText(shop.doneWords)).toBeInTheDocument();
    isNotTold();
  });

  onlyAt('Horse Trader')('keeps the chosen breed after the notice', async () => {
    await open();
    await pressAndLoseConnection();
    await pressBuy();
    await isTold();

    expect(screen.getByLabelText('Breed')).toHaveValue('Thoroughbred');
    expect(screen.getByTestId(buyButton)).toBeEnabled();
  });

  onlyAt('Horse Trader')('is told after the purchase of the other sex was refused', async () => {
    world.turnedAway = { 2: 403 };
    await open();
    await pressAndLoseConnection();
    await pressBuy('other');

    await pressBuy();
    expect(world.sent[2]).toBe(world.sent[0]);
    expect(world.charged.size).toBe(1);
    await isTold();
  });

  onlyAt('Feed Shop')(
    'is told when a busy answer shows while another tier is being answered',
    async () => {
      world.turnedAway = { 3: 429 };
      await open();
      await pressAndLoseConnection();
      const answer = hold(2);
      await click('other');
      await click();
      await waitFor(() => expect(world.client.isMutating()).toBe(1));
      answer();
      await waitFor(() => expect(world.client.isMutating()).toBe(0));

      await pressBuy();
      expect(world.sent[3]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(2);
      await isTold();
    }
  );

  onlyAt('Feed Shop')(
    'is told, and then buys, after other tiers were refused and its own press met a busy shop',
    async () => {
      world.turnedAway = { 2: 400, 3: 503, 4: 400 };
      await open();
      await pressAndLoseConnection();
      await pressBuy('other');
      await pressBuy();
      await pressBuy('other');

      await pressBuy();
      expect(world.sent[4]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(1);
      await isTold();

      await pressBuy();
      expect(world.charged.size).toBe(2);
    }
  );

  onlyAt('Feed Shop')(
    'is still told at the next press when another tier was pressed before that answer came',
    async () => {
      await open();
      await pressAndLoseConnection();
      const answer = hold(2);
      await click();
      await click('other');
      await waitFor(() => expect(world.client.isMutating()).toBe(1));
      answer();
      await waitFor(() => expect(world.client.isMutating()).toBe(0));
      isNotTold();

      await pressBuy();
      expect(world.sent[3]).toBe(world.sent[0]);
      expect(world.charged.size).toBe(2);
      await isTold();

      await pressBuy();
      expect(world.charged.size).toBe(3);
    }
  );
});
