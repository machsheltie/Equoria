/**
 * One trail per page: the one at the very top (owner ruling Q-DESK-1197, Equoria-ktdmo).
 * Twenty-one pages drew a second trail of their own under it, saying something slightly different.
 *
 * Each page is rendered under the real top trail. No read is ever answered: a page's title and
 * anything it draws above its content are there without one.
 */
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Routes } from 'react-router';
import { delay, http } from 'msw';
import { server } from '@/test/msw/server';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import BreedingSpecialistPage from '@/pages/BreedingSpecialistPage';
import BridlewayClothiersPage from '@/pages/BridlewayClothiersPage';
import ClubsPage from '@/pages/ClubsPage';
import CommunityPage from '@/pages/CommunityPage';
import CompetitionResultsPage from '@/pages/CompetitionResultsPage';
import FarrierPage from '@/pages/FarrierPage';
import FeedShopPage from '@/pages/FeedShopPage';
import GroomsPage from '@/pages/GroomsPage';
import HorseMarketplacePage from '@/pages/HorseMarketplacePage';
import InventoryPage from '@/pages/InventoryPage';
import MessageBoardPage from '@/pages/MessageBoardPage';
import MessageThreadPage from '@/pages/MessageThreadPage';
import MessagesPage from '@/pages/MessagesPage';
import PremiumShopPage from '@/pages/PremiumShopPage';
import PrizeHistoryPage from '@/pages/PrizeHistoryPage';
import RidersPage from '@/pages/RidersPage';
import TackShopPage from '@/pages/TackShopPage';
import TrainerPage from '@/pages/TrainerPage';
import TrainersPage from '@/pages/TrainersPage';
import TrainingPage from '@/pages/TrainingPage';
import VeterinarianPage from '@/pages/VeterinarianPage';
import { Breadcrumb } from '../Breadcrumb';

const pages: [route: string, address: string, page: React.ComponentType][] = [
  ['/breeding-specialist', '/breeding-specialist', BreedingSpecialistPage],
  ['/bridleway-clothiers', '/bridleway-clothiers', BridlewayClothiersPage],
  ['/clubs', '/clubs', ClubsPage],
  ['/community', '/community', CommunityPage],
  ['/competition-results', '/competition-results', CompetitionResultsPage],
  ['/farrier', '/farrier', FarrierPage],
  ['/feed-shop', '/feed-shop', FeedShopPage],
  ['/grooms', '/grooms', GroomsPage],
  ['/marketplace/horses', '/marketplace/horses', HorseMarketplacePage],
  ['/inventory', '/inventory', InventoryPage],
  ['/message-board', '/message-board', MessageBoardPage],
  ['/message-board/:threadId', '/message-board/4', MessageThreadPage],
  ['/messages', '/messages', MessagesPage],
  ['/premium-shop', '/premium-shop', PremiumShopPage],
  ['/prizes', '/prizes', PrizeHistoryPage],
  ['/riders', '/riders', RidersPage],
  ['/tack-shop', '/tack-shop', TackShopPage],
  ['/trainers/:trainerId', '/trainers/5', TrainerPage],
  ['/trainers', '/trainers', TrainersPage],
  ['/training', '/training', TrainingPage],
  ['/vet', '/vet', VeterinarianPage],
];

beforeEach(() => {
  server.use(http.all('*', () => delay('infinite')));
});

describe('one trail on each page', () => {
  it.each(pages)('%s has only the trail at the top', (route, address, Page) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MockAuthProvider>
          <MemoryRouter initialEntries={[address]}>
            <Breadcrumb />
            <Routes>
              <Route path={route} element={<Page />} />
            </Routes>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: 'Breadcrumb' })).toHaveLength(1);
    expect(screen.queryByTestId('page-header-breadcrumbs')).not.toBeInTheDocument();
    client.clear();
  });
});
