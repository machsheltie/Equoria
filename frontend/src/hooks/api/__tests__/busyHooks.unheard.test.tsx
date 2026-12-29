/**
 * The counters' busy hooks, when what they wait for settles after the first render and before
 * they start listening (Equoria-pwx0m). Real hooks, real QueryClient.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MutationObserver, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { openBeforeListening } from '@/test/openBeforeListening';
import { clothiersKeys, useClothiersBusy } from '../useClothiers';
import { craftingKeys, useBuyingMaterial, useCraftingBusy } from '../useCrafting';
import { shelfKeys, useShelfBusy } from '../useShopShelves';

describe('a busy hook whose action settles before it listens', () => {
  it.each([
    ['useClothiersBusy', useClothiersBusy, clothiersKeys.purchase()],
    ['useCraftingBusy', useCraftingBusy, craftingKeys.buy()],
    ['useBuyingMaterial', useBuyingMaterial, craftingKeys.buy()],
    ['useShelfBusy', useShelfBusy, shelfKeys.action()],
  ])('%s is free', async (_name, useBusy, mutationKey) => {
    const client = new QueryClient();
    let refuse: () => void = () => {};
    const answered = new Promise<never>((_resolve, reject) => {
      refuse = () => reject(new Error('refused'));
    });
    new MutationObserver(client, { mutationKey, mutationFn: () => answered })
      .mutate()
      .catch(() => {});

    const Counter = () => <p>{useBusy() ? 'busy' : 'free'}</p>;
    await openBeforeListening(
      <QueryClientProvider client={client}>
        <Counter />
      </QueryClientProvider>,
      async () => {
        expect(await screen.findByText('busy')).toBeInTheDocument();
        refuse();
        await waitFor(() => expect(client.isMutating()).toBe(0));
      }
    );

    // Asked at once, before anything else can redraw it.
    expect(screen.getByText('free')).toBeInTheDocument();
  });
});

describe('an action that starts and is gone before the page hears of it', () => {
  it('still draws the page again, so that it shows what the action left behind', async () => {
    const client = new QueryClient();
    let stock = 3;
    const Counter = () => (
      <p>
        {useCraftingBusy() ? 'busy' : 'free'}, {stock}
      </p>
    );
    render(
      <QueryClientProvider client={client}>
        <Counter />
      </QueryClientProvider>
    );
    expect(screen.getByText('free, 3')).toBeInTheDocument();

    // TanStack tells its listeners on a later tick; the end of a sign-in clears the cache.
    new MutationObserver(client, {
      mutationKey: craftingKeys.buy(),
      mutationFn: () => new Promise<never>(() => {}),
    }).mutate();
    expect(client.isMutating({ mutationKey: craftingKeys.buy() })).toBe(1);
    stock = 4;
    client.clear();

    expect(await screen.findByText('free, 4')).toBeInTheDocument();
  });
});
