/**
 * The counters' busy hooks, when what they wait for settles after the first render and before
 * they start listening (Equoria-pwx0m). Real hooks, real QueryClient.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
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
