/**
 * One of anything is singular (Equoria-eddrc; the fixes are Equoria-dcpyc.7's).
 *
 * Real pages and hooks; only the HTTP boundary is stubbed (MSW).
 */
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import ClubsPage from '@/pages/ClubsPage';
import InventoryPage from '@/pages/InventoryPage';
import HorseEquipPage from '@/pages/horses/HorseEquipPage';
import GroomOfferCard from '@/components/groom/GroomOfferCard';
import MyGroomsDashboard from '@/components/groom/MyGroomsDashboard';
import { ToolsPage } from '@/pages/stable/__tests__/stableToolsHarness';
import type { HorseListItemDto } from '@/lib/api-client';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const draw = (page: ReactNode, path = '/') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );

const groom = {
  id: 1,
  marketplaceId: 'm-1',
  name: 'Ada Fixture',
  firstName: 'Ada',
  lastName: 'Fixture',
  starLevel: 'novice',
  personality: 'gentle',
  experience: 1,
  ageYears: 30,
  sessionRate: 100,
  bio: 'Fixture groom',
  isActive: true,
  availableSlots: 1,
  currentAssignments: 0,
  maxAssignments: 4,
  userId: 1,
};

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('one of anything is singular', () => {
  it('counts one club as "1 club total"', async () => {
    server.use(
      http.get(`${base}/api/v1/clubs`, () =>
        HttpResponse.json({
          success: true,
          data: {
            clubs: [
              {
                id: 10,
                name: 'Only Club',
                type: 'discipline',
                category: 'Dressage',
                description: 'test club',
                leader: { id: 'u1', username: 'leader' },
                memberCount: 3,
                createdAt: '2026-01-01T00:00:00Z',
              },
            ],
          },
        })
      )
    );
    draw(<ClubsPage />);

    expect(await screen.findByText('1 club total')).toBeInTheDocument();
  });

  it('counts one pack of feed in the inventory as "1 unit in stock"', async () => {
    server.use(
      http.get(`${base}/api/v1/inventory`, () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              {
                id: 'inv-feed-1',
                itemId: 'basic',
                category: 'feed',
                name: 'Basic Feed',
                quantity: 1,
                equippedToHorseId: null,
                equippedToHorseName: null,
              },
            ],
            total: 1,
          },
        })
      ),
      http.get(`${base}/api/v1/feed-shop/catalog`, () =>
        HttpResponse.json({ success: true, data: [] })
      )
    );
    draw(<InventoryPage />);

    const card = await screen.findByTestId('inventory-item-inv-feed-1');
    expect(within(card).getByText('1 unit in stock')).toBeInTheDocument();
  });

  it('counts one pack of feed on the equip page as "1 unit in stock"', async () => {
    server.use(
      http.get('/api/v1/horses/5/equippable', () =>
        HttpResponse.json({
          tack: [],
          feed: [
            {
              feedType: 'basic',
              name: 'Basic Feed',
              quantity: 1,
              isCurrentlyEquippedToThisHorse: false,
            },
          ],
        })
      ),
      http.get('/api/v1/feed-shop/catalog', () => HttpResponse.json([]))
    );
    draw(
      <Routes>
        <Route path="/horses/:id/equip" element={<HorseEquipPage />} />
      </Routes>,
      '/horses/5/equip'
    );

    expect(await screen.findByText('1 unit in stock')).toBeInTheDocument();
  });

  it('counts one horse under Refine on a phone as "1 of 1 horse"', () => {
    const today = new Date().toISOString();
    const only = {
      ...{ id: 1, name: 'Aster', sex: 'Mare', ageYears: 6, temperament: 'Calm' },
      ...{ healthStatus: 'Good', breed: { id: 1, name: 'Arabian' } },
      ...{ lastFedDate: today, lastShod: today, lastGroomed: today, lastVettedDate: today },
    } as unknown as HorseListItemDto;
    window.history.replaceState(null, '', '/stable?refine=open');
    render(<ToolsPage horses={[only]} assignments={[]} />);

    expect(screen.getByText('1 of 1 horse')).toBeInTheDocument();
  });

  it('gives a groom for hire "1 year" of experience', () => {
    draw(
      <GroomOfferCard
        groom={groom as never}
        affordable
        hiring={false}
        disabled={false}
        onHire={() => {}}
        errorMessage={null}
        gone={false}
      />
    );

    expect(screen.getByText('1 year')).toBeInTheDocument();
  });

  it('gives a hired groom "1 year" of experience', () => {
    draw(
      <MyGroomsDashboard
        userId={1}
        groomsData={[groom] as never}
        assignmentsData={[]}
        salaryCostsData={
          { totalWeeklyCost: 0, groomCount: 1, maxHorsesPerGroom: 10, breakdown: [] } as never
        }
      />
    );

    expect(screen.getByText('1 year')).toBeInTheDocument();
  });
});
