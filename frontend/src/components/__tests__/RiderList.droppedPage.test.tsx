/**
 * RiderList: "Show More" says so when its page was dropped (Equoria-ciene).
 *
 * A hire that answers, or any other reload of the list, cancels the next page while it is
 * on its way; nothing is added. The page is not asked for again by itself: the line at the
 * button says to press again (as on the other lists, showMoreDroppedPage.test.tsx).
 *
 * Real hooks and api-client; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import RiderList from '../rider/RiderList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const poolUrl = `${base}/api/v1/riders/free-agents`;

const REFRESHED = 'The list was just refreshed. Press again for more.';

const rider = (id: number) => ({
  id,
  firstName: `R${id}`,
  lastName: 'Vale',
  name: `R${id} Vale`,
  personality: 'daring',
  personalityLabel: 'daring',
  starLevel: 'rookie',
  bio: null,
  weeklyRate: 100,
});

/** 205 riders, three pages; a later page waits until the test lets it go. */
async function open() {
  const state = { riders: Array.from({ length: 205 }, (_, i) => rider(i + 1)) };
  const pages: (() => void)[] = [];
  const hires: (() => void)[] = [];
  let firstReads = 0;
  let heldFirst: Promise<void> | null = null;
  server.use(
    http.get(poolUrl, async ({ request }) => {
      const query = new URL(request.url).searchParams;
      const offset = Number(query.get('offset') ?? 0);
      if (offset > 0) await new Promise<void>((resolve) => pages.push(resolve));
      else {
        firstReads += 1;
        if (heldFirst) await heldFirst;
      }
      const limit = Number(query.get('limit') ?? 100);
      return HttpResponse.json({
        success: true,
        data: { riders: state.riders.slice(offset, offset + limit), total: state.riders.length },
      });
    }),
    http.post(`${poolUrl}/hire`, async ({ request }) => {
      const { riderId } = (await request.json()) as { riderId: number };
      await new Promise<void>((resolve) => hires.push(resolve));
      state.riders = state.riders.filter((r) => r.id !== riderId);
      return HttpResponse.json({
        success: true,
        data: { rider: rider(riderId), cost: 100, remainingMoney: 4900 },
      });
    })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <RiderList />
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const button = await screen.findByRole('button', { name: /show more/i });
  const user = userEvent.setup();
  const press = async () => {
    const before = pages.length;
    await user.click(button);
    await waitFor(() => expect(pages).toHaveLength(before + 1));
  };
  const settled = () => waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  return {
    client,
    user,
    button,
    press,
    settled,
    asked: () => pages.length,
    release: () => pages[pages.length - 1](),
    hire: async (id: number) => {
      const card = screen.getByTestId(`returning-rider-${id}`);
      await user.click(within(card).getByRole('button', { name: /hire/i }));
      await waitFor(() => expect(hires).toHaveLength(1));
    },
    answerHire: () => hires[0](),
    holdReload: () => {
      let letGo = () => {};
      heldFirst = new Promise<void>((resolve) => (letGo = resolve));
      const reads = firstReads;
      const done = client.invalidateQueries({ queryKey: ['riders'] });
      return { done, letGo, started: () => waitFor(() => expect(firstReads).toBe(reads + 1)) };
    },
  };
}

const chooseRookies = (user: ReturnType<typeof userEvent.setup>) =>
  user.selectOptions(screen.getByTestId('star-level-filter'), 'rookie');

describe('RiderList: a page dropped by a refresh is said', () => {
  it('says so when a hire answers while the page loads, and asks nothing by itself', async () => {
    const list = await open();
    await list.hire(1);
    await list.press();
    list.answerHire();

    await list.settled();
    const line = await screen.findByText(REFRESHED);
    expect(line).toHaveAttribute('role', 'status');
    expect(list.asked()).toBe(1);
    // The reload after the hire brought one rider up onto the first page; the next page did not come.
    expect(screen.queryByTestId('returning-rider-102')).not.toBeInTheDocument();

    await list.press();
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
    list.release();
    await screen.findByTestId('returning-rider-102');
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });

  it('says so when any other reload of the riders drops the page', async () => {
    const list = await open();
    await list.press();
    await list.client.invalidateQueries({ queryKey: ['riders'] });

    await list.settled();
    expect(await screen.findByText(REFRESHED)).toBeInTheDocument();
    expect(list.asked()).toBe(1);
  });

  it('cannot be pressed while a reload is already on its way', async () => {
    const list = await open();
    const reload = list.holdReload();
    await reload.started();
    await waitFor(() => expect(list.button).toHaveAttribute('aria-busy', 'true'));
    await list.user.click(list.button);
    reload.letGo();
    await reload.done;

    await list.settled();
    expect(list.asked()).toBe(0);
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });

  it('says nothing after a page that arrived', async () => {
    const list = await open();
    await list.press();
    list.release();
    await screen.findByTestId('returning-rider-101');
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });

  it('stops saying it when another filter is chosen', async () => {
    const list = await open();
    await list.press();
    await list.client.invalidateQueries({ queryKey: ['riders'] });
    await screen.findByText(REFRESHED);

    await chooseRookies(list.user);
    await waitFor(() => expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument());
  });

  it('says nothing on another filter for a page asked for before it', async () => {
    const list = await open();
    await list.press();
    await chooseRookies(list.user);
    await screen.findByRole('button', { name: /show more/i });
    list.release();

    await waitFor(() => expect(list.client.isFetching()).toBe(0));
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });
});
