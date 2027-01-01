/**
 * The groom and trainer Refresh buttons charge only the fee they show (Equoria-6ylxn.4).
 *
 * A paid press sends `price`, the fee on the button; a free one sends none. The trainer
 * button cannot be pressed until its list is read, so a button reading 0 EQ never sends a
 * paid refresh. A `priceChanged` refusal puts the new fee on the button without waiting
 * for the list to be read again.
 *
 * Boundary-level: the real lists, hooks and api-client run; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import GroomList from '../groom/GroomList';
import TrainerList from '../trainer/TrainerList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const doors = [
  {
    staff: 'groom',
    list: `${base}/api/v1/groom-marketplace`,
    refresh: `${base}/api/v1/groom-marketplace/refresh`,
    button: 'refresh-button',
    offers: 'grooms',
    ui: <GroomList />,
  },
  {
    staff: 'trainer',
    list: `${base}/api/v1/trainers/marketplace`,
    refresh: `${base}/api/v1/trainers/marketplace/refresh`,
    button: 'refresh-marketplace-button',
    offers: 'trainers',
    ui: <TrainerList />,
  },
] as const;

type Door = (typeof doors)[number];

const marketplace = (door: Door, refreshCost: number) => ({
  [door.offers]: [],
  lastRefresh: new Date().toISOString(),
  nextFreeRefresh: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  maxHorsesPerGroom: 10,
  refreshCost,
  canRefreshFree: refreshCost === 0,
  refreshCount: 1,
});

function show(door: Door) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MockAuthProvider userOverrides={{ money: 5000 }}>{door.ui}</MockAuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

/** Serves a list whose refresh costs `fee`, and records what each press sends. */
function serve(door: Door, fee: number) {
  const posts: unknown[] = [];
  server.use(
    http.get(door.list, () => HttpResponse.json({ success: true, data: marketplace(door, fee) })),
    http.post(door.refresh, async ({ request }) => {
      posts.push(await request.json());
      return HttpResponse.json({ success: true, data: marketplace(door, fee) });
    })
  );
  return posts;
}

const buttonOf = (door: Door) => screen.findByTestId(door.button);

describe.each(doors)('The $staff list Refresh button', (door) => {
  it('sends the fee it shows, and says it aloud', async () => {
    const posts = serve(door, 75);
    const user = userEvent.setup();
    show(door);

    await waitFor(async () => expect(await buttonOf(door)).toHaveTextContent('75'));
    expect(await buttonOf(door)).toHaveAccessibleName(/75/);
    await user.click(await buttonOf(door));

    await waitFor(() => expect(posts).toEqual([{ force: true, price: 75 }]));
  });

  it('sends no price when it is free', async () => {
    const posts = serve(door, 0);
    const user = userEvent.setup();
    show(door);

    await waitFor(async () => expect(await buttonOf(door)).toHaveTextContent(/Free Refresh/));
    await user.click(await buttonOf(door));

    await waitFor(() => expect(posts).toEqual([{ force: false }]));
  });

  it('shows the new fee after a priceChanged refusal, and the next press sends it', async () => {
    const posts: unknown[] = [];
    let reads = 0;
    server.use(
      http.get(door.list, async () => {
        reads += 1;
        // The read after the refusal never answers: the button must not wait for it.
        if (reads > 1) await delay('infinite');
        return HttpResponse.json({ success: true, data: marketplace(door, 50) });
      }),
      http.post(door.refresh, async ({ request }) => {
        posts.push(await request.json());
        return HttpResponse.json(
          {
            success: false,
            message: 'RAW-SERVER-TEXT leak',
            data: { code: 'priceChanged', currentPrice: 80 },
          },
          { status: 409 }
        );
      })
    );
    const user = userEvent.setup();
    show(door);

    await waitFor(async () => expect(await buttonOf(door)).toHaveTextContent('50'));
    await user.click(await buttonOf(door));

    expect(
      await screen.findByText('The price changed. The button shows the new price.')
    ).toBeInTheDocument();
    await waitFor(async () => expect(await buttonOf(door)).toHaveTextContent('80'));
    await waitFor(async () => expect(await buttonOf(door)).toBeEnabled());
    await user.click(await buttonOf(door));

    await waitFor(() =>
      expect(posts).toEqual([
        { force: true, price: 50 },
        { force: true, price: 80 },
      ])
    );
  });
});

describe('The trainer list Refresh button before its list is read', () => {
  const trainerDoor = doors[1];

  function refreshPosts() {
    const posts: unknown[] = [];
    server.use(
      http.post(trainerDoor.refresh, async ({ request }) => {
        posts.push(await request.json());
        return HttpResponse.json({ success: true, data: marketplace(trainerDoor, 50) });
      })
    );
    return posts;
  }

  it('cannot be pressed while the list is loading', async () => {
    const posts = refreshPosts();
    server.use(http.get(trainerDoor.list, () => delay('infinite')));
    const user = userEvent.setup();
    show(trainerDoor);

    const button = await buttonOf(trainerDoor);
    expect(button).toBeDisabled();
    await user.click(button);

    expect(posts).toEqual([]);
  });

  it('cannot be pressed when the list failed to load', async () => {
    const posts = refreshPosts();
    server.use(
      http.get(trainerDoor.list, () => HttpResponse.json({ success: false }, { status: 500 }))
    );
    const user = userEvent.setup();
    show(trainerDoor);

    await screen.findByText('Failed to Load Trainers');
    const button = await buttonOf(trainerDoor);
    expect(button).toBeDisabled();
    await user.click(button);

    expect(posts).toEqual([]);
  });
});
