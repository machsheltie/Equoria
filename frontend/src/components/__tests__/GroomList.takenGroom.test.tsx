/**
 * GroomList: another stable hired the groom first (Equoria-00yz6).
 *
 * The list reloads after the refusal and no longer has the groom. The card stays, with
 * the refusal in the Hire button's place, until the player's next choice, as it does for
 * riders (Equoria-cs5sh.7).
 *
 * Boundary-level: the real hooks and api-client run; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import type { MarketplaceData } from '@/lib/api/groomStaffTypes';
import GroomList from '../groom/GroomList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const poolUrl = `${base}/api/v1/groom-marketplace/free-agents`;
const hireUrl = `${base}/api/v1/groom-marketplace/free-agents/hire`;

const groom = (id: number, name: string) => ({
  id,
  name,
  personality: 'gentle',
  personalityLabel: 'Gentle',
  starLevel: 'novice',
  bio: null,
  experience: 3,
  sessionRate: 20,
  weeklyFee: 200,
});
type PoolGroomRow = ReturnType<typeof groom>;
const maeve = groom(77, 'Maeve Corran');
const waiting = [groom(76, 'Abel Marsh'), maeve];

const market: MarketplaceData = {
  grooms: [
    {
      marketplaceId: 'mktZed',
      firstName: 'Zed',
      lastName: 'Fisher',
      starLevel: 'rookie',
      weeklyFee: 100,
      personality: 'gentle',
      experience: 1,
      sessionRate: 15,
      bio: 'Steady hands.',
      availability: true,
    },
  ],
  lastRefresh: '2026-10-29T00:00:00Z',
  nextFreeRefresh: '2026-10-30T00:00:00Z',
  refreshCost: 0,
  canRefreshFree: true,
  refreshCount: 0,
  maxHorsesPerGroom: 4,
};

const names = () =>
  within(screen.getByTestId('groom-grid'))
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent);

/** Maeve's Hire is refused; the list then answers with the grooms given. */
async function loseMaeve(status: number, afterwards: PoolGroomRow[]) {
  let pool = waiting;
  let reads = 0;
  server.use(
    http.get(poolUrl, () => {
      reads += 1;
      return HttpResponse.json({ success: true, data: { grooms: pool, total: pool.length } });
    }),
    http.post(hireUrl, async ({ request }) => {
      const { groomId } = (await request.json()) as { groomId: number };
      if (groomId !== 77) {
        return HttpResponse.json(
          { success: true, data: { groom: { id: groomId }, cost: 200, remainingMoney: 4800 } },
          { status: 201 }
        );
      }
      pool = afterwards;
      return HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status });
    })
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <GroomList marketplaceData={market} />
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await user.click(await screen.findByTestId('returning-groom-77-hire'));
  await screen.findByRole('alert');
  if (status !== 500) await waitFor(() => expect(reads).toBe(2));
  // Time for the reloaded list to be drawn.
  await new Promise((resolve) => setTimeout(resolve, 100));
  return user;
}

describe('GroomList: another stable got there first (Equoria-00yz6)', () => {
  it.each([
    [409, 'Another stable hired that groom a moment ago.'],
    [404, 'That groom has already left the hiring list.'],
  ])(
    'after a %i the card keeps its place and its message when the list reloads',
    async (status, words) => {
      await loseMaeve(status, [waiting[0]]);

      const card = screen.getByTestId('returning-groom-77');
      const alert = within(card).getByRole('alert');
      expect(alert).toHaveTextContent(words);
      expect(screen.queryByTestId('returning-groom-77-hire')).not.toBeInTheDocument();
      expect(names()).toEqual(['Abel Marsh', 'Maeve Corran', 'Zed Fisher']);
      expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
      // The pressed button is gone: the keyboard stands on the message.
      expect(document.activeElement).toContainElement(alert);
    }
  );

  it('offers no Hire button beside the refusal when the reloaded list still names the groom', async () => {
    const user = await loseMaeve(409, waiting);

    expect(within(screen.getByTestId('returning-groom-77')).getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByTestId('returning-groom-77-hire')).not.toBeInTheDocument();
    expect(names()).toEqual(['Abel Marsh', 'Maeve Corran', 'Zed Fisher']);

    // Let go again since: after the player's next choice they can be hired.
    await user.selectOptions(screen.getByTestId('sort-select'), 'price-asc');
    expect(screen.getByTestId('returning-groom-77-hire')).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [
      'a sort',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.selectOptions(screen.getByTestId('sort-select'), 'price-asc'),
    ],
    [
      'a level',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.selectOptions(screen.getByTestId('star-level-filter'), 'novice'),
    ],
    [
      'the refresh',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByTestId('refresh-button')),
    ],
    [
      'another groom back for hire',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByTestId('returning-groom-76-hire')),
    ],
    [
      'a new groom',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole('button', { name: 'Hire Zed Fisher' })),
    ],
  ])("the player's next choice clears the card: %s", async (_choice, choose) => {
    const user = await loseMaeve(409, [waiting[0]]);
    expect(screen.getByTestId('returning-groom-77')).toBeInTheDocument();

    await choose(user);

    await waitFor(() => expect(screen.queryByTestId('returning-groom-77')).not.toBeInTheDocument());
    expect(screen.queryByText(/another stable hired/i)).not.toBeInTheDocument();
  });

  it('keeps the Hire button after a refusal that says nothing about the groom', async () => {
    await loseMaeve(500, waiting);

    expect(screen.getByTestId('returning-groom-77-hire')).toBeEnabled();
  });
});
