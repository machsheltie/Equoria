/**
 * What a hire leaves on screen (Equoria-srgmd).
 *
 * - A hired rider or groom loses their card, and its Hire button, at once: not only when
 *   the list's reload arrives.
 * - A filter change while a hire is on its way keeps its answer, news or refusal.
 * - The trainer note is readable (the shared quiet blue note, Equoria-00yz6).
 *
 * Boundary-level: the real hooks and api-client run; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import type { MarketplaceData } from '@/lib/api/groomStaffTypes';
import RiderList from '../rider/RiderList';
import GroomList from '../groom/GroomList';
import TrainerList from '../trainer/TrainerList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const ridersUrl = `${base}/api/v1/riders/free-agents`;
const groomsUrl = `${base}/api/v1/groom-marketplace/free-agents`;

const rider = (id: number, name: string) => ({
  id,
  name,
  personality: 'methodical',
  personalityLabel: 'Methodical',
  starLevel: 'rookie',
  weeklyRate: 100,
  bio: null,
});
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

const noOffers: MarketplaceData = {
  grooms: [],
  lastRefresh: '2026-10-29T00:00:00Z',
  nextFreeRefresh: '2026-10-30T00:00:00Z',
  refreshCost: 0,
  canRefreshFree: true,
  refreshCount: 0,
  maxHorsesPerGroom: 4,
};

/** A promise the test lets go of when it chooses. */
function gate() {
  let open = () => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

function renderPage(page: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <MockAuthProvider userOverrides={{ money: 50000 }}>{page}</MockAuthProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  return userEvent.setup();
}

/**
 * Two riders wait. The hire answers 201, or the refusal given, once `hire` is opened.
 * Every list read after the hire is held until `reload` is opened.
 */
function riderServer(refusal?: { status: number; code?: string }) {
  const hire = gate();
  const reload = gate();
  let answered = false;
  server.use(
    http.get(ridersUrl, async () => {
      if (answered) await reload.wait;
      const riders =
        answered && !refusal
          ? [rider(2, 'Bea Holt')]
          : [rider(1, 'Ada Vane'), rider(2, 'Bea Holt')];
      return HttpResponse.json({ success: true, data: { riders, total: riders.length } });
    }),
    http.post(`${ridersUrl}/hire`, async () => {
      await hire.wait;
      answered = true;
      return refusal
        ? HttpResponse.json(
            { success: false, message: 'RAW-SERVER-TEXT', code: refusal.code },
            { status: refusal.status }
          )
        : HttpResponse.json(
            { success: true, data: { rider: { id: 1 }, cost: 100, remainingMoney: 49900 } },
            { status: 201 }
          );
    })
  );
  return { hire, reload };
}

const chooseLevel = (user: ReturnType<typeof userEvent.setup>) =>
  user.selectOptions(screen.getByTestId('star-level-filter'), 'expert');

describe('a hire settles the list at once (Equoria-srgmd)', () => {
  it('a hired rider has no Hire button while the reload is on its way', async () => {
    const { hire, reload } = riderServer();
    const user = renderPage(<RiderList />);
    await user.click(await screen.findByTestId('returning-rider-1-hire'));
    hire.open();

    await screen.findByText('Ada Vane has joined your riders.');
    expect(screen.queryByTestId('returning-rider-1-hire')).not.toBeInTheDocument();
    expect(screen.getByTestId('returning-rider-2-hire')).toBeEnabled();

    // The next choice clears the news; it must not bring the hired rider back.
    await user.selectOptions(screen.getByTestId('sort-select'), 'name');
    expect(screen.queryByTestId('returning-rider-1-hire')).not.toBeInTheDocument();
    reload.open();
  });

  it('a hired groom has no Hire button while the reload is on its way', async () => {
    const reload = gate();
    let hired = false;
    server.use(
      http.get(groomsUrl, async () => {
        if (hired) await reload.wait;
        const grooms = hired
          ? [groom(77, 'Maeve Corran')]
          : [groom(76, 'Abel Marsh'), groom(77, 'Maeve Corran')];
        return HttpResponse.json({ success: true, data: { grooms, total: grooms.length } });
      }),
      http.post(`${groomsUrl}/hire`, () => {
        hired = true;
        return HttpResponse.json(
          { success: true, data: { groom: { id: 76 }, cost: 200, remainingMoney: 49800 } },
          { status: 201 }
        );
      })
    );
    const user = renderPage(<GroomList marketplaceData={noOffers} />);
    await user.click(await screen.findByTestId('returning-groom-76-hire'));

    await screen.findByText('Abel Marsh has joined your grooms.');
    expect(screen.queryByTestId('returning-groom-76-hire')).not.toBeInTheDocument();
    expect(screen.getByTestId('returning-groom-77-hire')).toBeEnabled();
    expect(screen.queryByText(/of the \d+ grooms back for hire/)).not.toBeInTheDocument();
    reload.open();
  });
});

describe('a filter change keeps the answer of a hire on its way (Equoria-srgmd)', () => {
  it('rider: the news still arrives', async () => {
    const { hire, reload } = riderServer();
    const user = renderPage(<RiderList />);
    await user.click(await screen.findByTestId('returning-rider-1-hire'));
    await chooseLevel(user);
    hire.open();
    reload.open();

    expect(await screen.findByText('Ada Vane has joined your riders.')).toBeInTheDocument();
    expect(screen.queryByTestId('returning-rider-1-hire')).not.toBeInTheDocument();
  });

  it('rider: a refusal still shows, on the card', async () => {
    const { hire, reload } = riderServer({ status: 400, code: 'rosterCapReached' });
    const user = renderPage(<RiderList />);
    await user.click(await screen.findByTestId('returning-rider-1-hire'));
    await chooseLevel(user);
    hire.open();
    reload.open();

    const alert = await within(await screen.findByTestId('returning-rider-1')).findByRole('alert');
    expect(alert).toHaveTextContent(/roster/i);
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('groom: a refusal still shows when the filter leaves the card out', async () => {
    const hire = gate();
    server.use(
      http.get(groomsUrl, () =>
        HttpResponse.json({
          success: true,
          data: { grooms: [groom(76, 'Abel Marsh')], total: 1 },
        })
      ),
      http.post(`${groomsUrl}/hire`, async () => {
        await hire.wait;
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT', code: 'rosterCapReached' },
          { status: 400 }
        );
      })
    );
    const user = renderPage(<GroomList marketplaceData={noOffers} />);
    await user.click(await screen.findByTestId('returning-groom-76-hire'));
    await chooseLevel(user);
    hire.open();

    const alert = await within(await screen.findByTestId('returning-groom-76')).findByRole('alert');
    expect(alert).toHaveTextContent(/roster/i);
    await waitFor(() => expect(screen.getByTestId('returning-groom-76-hire')).toBeInTheDocument());
  });
});

describe('the trainer level note (Equoria-srgmd)', () => {
  it('is the shared quiet blue note, one paragraph', async () => {
    server.use(
      http.get(`${base}/api/v1/trainers/marketplace`, () =>
        HttpResponse.json({
          success: true,
          data: {
            trainers: [],
            lastRefresh: '2026-10-29T00:00:00Z',
            nextFreeRefresh: '2026-10-30T00:00:00Z',
            refreshCost: 0,
            canRefreshFree: true,
            refreshCount: 0,
          },
        })
      )
    );
    renderPage(<TrainerList />);

    const lead = await screen.findByText('Level = Information, not quality.');
    expect(lead.parentElement?.tagName).toBe('P');
    expect(lead.parentElement?.parentElement).toHaveClass('returning-staff__notice');
  });
});
