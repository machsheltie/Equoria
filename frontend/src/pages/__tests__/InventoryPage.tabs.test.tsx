/**
 * InventoryPage tabs (Equoria-7r9u9)
 *
 * Boundary-level, same wiring as InventoryPage.test.tsx: the real hooks, real
 * React Query and real inventory/feed APIs, with only the network boundary
 * stubbed by MSW.
 *
 * The owned kinds below are the item categories the backend actually grants:
 * the tack catalogue (backend/modules/economy/tackShop/services/tackInventory.mjs),
 * crafted blankets (backend/modules/crafting/data/craftingRecipes.mjs) and feed.
 *
 * Guards:
 *  - every owned item appears under All and under exactly one other tab
 *  - no tab is permanently empty (each kind-tab fills from a real kind)
 *  - no Consumables or Special tab (no item kind can ever fill them)
 *  - the false "Special items unlock unique actions or access" sentence is gone
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import React from 'react';
import { BrowserRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import type { InventoryItem } from '@/lib/api-client';
import InventoryPage, { tabForKind } from '../InventoryPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const inventoryPath = `${base}/api/v1/inventory`;
const feedCatalogPath = `${base}/api/v1/feed-shop/catalog`;

// Every kind is a key of tabForKind, which is typed as a total Record over the
// category union, so a new kind cannot be left out of this list.
const ownedKinds = Object.keys(tabForKind) as InventoryItem['category'][];

function item(kind: InventoryItem['category']): InventoryItem {
  return {
    id: `inv-${kind}`,
    itemId: `${kind}-item`,
    category: kind,
    name: `Test ${kind} item`,
    quantity: 1,
    equippedToHorseId: null,
    equippedToHorseName: null,
  } as InventoryItem;
}

function stubInventory(items: InventoryItem[]) {
  server.use(
    http.get(inventoryPath, () =>
      HttpResponse.json({
        success: true,
        message: 'Inventory retrieved successfully',
        data: { items, total: items.length },
      })
    )
  );
}

function stubFeedCatalog() {
  server.use(
    http.get(feedCatalogPath, () => HttpResponse.json({ success: true, message: 'ok', data: [] }))
  );
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <BrowserRouter>{children}</BrowserRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

/** Ids of the item cards currently rendered in the active tab panel. */
function visibleItemIds(): string[] {
  const panel = screen.getByRole('tabpanel');
  return within(panel)
    .queryAllByTestId(/^inventory-item-/)
    .map((el) => el.getAttribute('data-testid') ?? '');
}

beforeEach(() => {
  stubFeedCatalog();
});

describe('InventoryPage tabs (Equoria-7r9u9)', () => {
  it('lists no Consumables or Special tab, and drops the false Special sentence', async () => {
    stubInventory([item('saddle')]);
    const Wrapper = createWrapper();
    render(
      <Wrapper>
        <InventoryPage />
      </Wrapper>
    );
    await screen.findByTestId('inventory-item-inv-saddle');

    expect(screen.queryByRole('tab', { name: /consumables/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^special$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Special items unlock/i)).not.toBeInTheDocument();
  });

  it('shows no Consumables or Special items wording anywhere on the page', async () => {
    stubInventory(ownedKinds.map(item));
    const Wrapper = createWrapper();
    render(
      <Wrapper>
        <InventoryPage />
      </Wrapper>
    );
    await screen.findByTestId(`inventory-item-inv-${ownedKinds[0]}`);

    // The About panel is always rendered (not collapsed), so the whole page body is searched.
    expect(document.body.textContent ?? '').not.toMatch(/consumables|special items/i);
  });

  it('shows every owned item under All and under exactly one other tab', async () => {
    const items = ownedKinds.map(item);
    stubInventory(items);
    const user = userEvent.setup();
    const Wrapper = createWrapper();
    render(
      <Wrapper>
        <InventoryPage />
      </Wrapper>
    );
    await screen.findByTestId(`inventory-item-inv-${ownedKinds[0]}`);

    const allIds = items.map((i) => `inventory-item-${i.id}`).sort();
    expect(visibleItemIds().sort()).toEqual(allIds);

    const tabs = screen
      .getAllByRole('tab')
      .filter((tab) => !/^all items$/i.test(tab.textContent ?? ''));
    expect(tabs.length).toBeGreaterThan(0);

    const seenIn = new Map<string, string[]>();
    for (const tab of tabs) {
      await user.click(tab);
      for (const id of visibleItemIds()) {
        seenIn.set(id, [...(seenIn.get(id) ?? []), tab.textContent ?? '']);
      }
    }

    for (const id of allIds) {
      expect(seenIn.get(id), `${id} should sit under exactly one non-All tab`).toHaveLength(1);
    }
  });

  it('gives every non-All tab at least one owned kind to fill', async () => {
    stubInventory(ownedKinds.map(item));
    const user = userEvent.setup();
    const Wrapper = createWrapper();
    render(
      <Wrapper>
        <InventoryPage />
      </Wrapper>
    );
    await screen.findByTestId(`inventory-item-inv-${ownedKinds[0]}`);

    const tabs = screen
      .getAllByRole('tab')
      .filter((tab) => !/^all items$/i.test(tab.textContent ?? ''));
    for (const tab of tabs) {
      await user.click(tab);
      expect(
        visibleItemIds().length,
        `tab "${tab.textContent}" should not be permanently empty`
      ).toBeGreaterThan(0);
    }
  });
});
