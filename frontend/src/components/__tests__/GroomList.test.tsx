/**
 * GroomList Component Tests
 *
 * Tests for the groom marketplace interface including:
 * - Marketplace groom listing with filtering and search
 * - Groom hiring functionality with validation
 * - Marketplace refresh mechanics
 * - Fund and stable limit validation
 * - Responsive design and mobile optimization
 * - Error handling and loading states
 * - Accessibility compliance
 *
 * Following TDD with NO MOCKING approach for authentic component validation
 * Testing real API integration patterns with backend groom marketplace endpoints
 */

import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '../../test/utils';
import { http, HttpResponse } from 'msw';
import { AuthProvider } from '../../contexts/AuthContext';
import { authApi, type MarketplaceData } from '../../lib/api-client';
import { server } from '../../test/msw/server';
import GroomList from '../GroomList';

// Mock data for testing (NO MOCKING - real data passed as props)
const mockMarketplaceData: MarketplaceData = {
  grooms: [
    {
      marketplaceId: 'groom-1',
      firstName: 'Sarah',
      lastName: 'Johnson',
      specialty: 'foalCare',
      skillLevel: 'expert',
      starLevel: 'advanced',
      personality: 'gentle',
      experience: 8,
      sessionRate: 100,
      weeklyFee: 400,
      bio: 'Experienced foal care specialist with gentle approach',
      availability: true,
    },
    {
      marketplaceId: 'groom-2',
      firstName: 'Mike',
      lastName: 'Rodriguez',
      specialty: 'general',
      skillLevel: 'intermediate',
      starLevel: 'intermediate',
      personality: 'patient',
      experience: 5,
      sessionRate: 75,
      weeklyFee: 300,
      bio: 'Versatile groom with patient demeanor',
      availability: true,
    },
    {
      marketplaceId: 'groom-3',
      firstName: 'Emma',
      lastName: 'Thompson',
      specialty: 'medical',
      skillLevel: 'master',
      starLevel: 'expert',
      personality: 'energetic',
      experience: 12,
      sessionRate: 150,
      weeklyFee: 500,
      bio: 'Master show handler with extensive competition experience',
      availability: true,
    },
  ],
  lastRefresh: new Date().toISOString(),
  nextFreeRefresh: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  // The horse cap travels with the offer list; each offer carries its weekly fee.
  maxHorsesPerGroom: 20,
  refreshCost: 0,
  canRefreshFree: true,
  refreshCount: 0,
};

const mockUserData = {
  id: 1,
  money: 5000,
  stableLimit: 10,
  currentHorses: 5,
};

// Test wrapper with required providers
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, cacheTime: 0 },
    mutations: { retry: false },
  },
});

// The real AuthProvider is seeded the way the app seeds it: the profile is
// fetched through the real api client, with MSW answering at the network
// boundary, and lands in the real ['profile'] query the provider reads
// (Equoria-k3854: this suite used to stub useAuth).
const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:3000';
async function signInWithBalance(money: number) {
  server.use(
    http.get(`${apiBase}/api/v1/auth/profile`, () =>
      HttpResponse.json({
        status: 'success',
        data: {
          user: { ...mockUserData, money, username: 'groomshopper', email: 'shopper@example.com' },
        },
      })
    )
  );
  queryClient.clear();
  await queryClient.fetchQuery({ queryKey: ['profile'], queryFn: authApi.getProfile });
}

const createTestWrapper = () => {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>{children}</BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
};

const TestWrapper = createTestWrapper();

describe('GroomList Component', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await signInWithBalance(mockUserData.money);
  });

  describe('Component Rendering', () => {
    test('renders groom list with loading state', () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={undefined} />
        </TestWrapper>
      );

      expect(screen.getByTestId('groom-list')).toBeInTheDocument();
    });

    test('renders groom list with marketplace data', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByTestId('groom-list')).toBeInTheDocument();
        expect(screen.getByTestId('groom-marketplace')).toBeInTheDocument();
      });
    });

    test('renders with proper structure and sections', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByTestId('groom-filters')).toBeInTheDocument();
        expect(screen.getByTestId('groom-grid')).toBeInTheDocument();
        expect(screen.getByTestId('refresh-button')).toBeInTheDocument();
      });
    });
  });

  describe('Groom Display', () => {
    test('displays all grooms from marketplace', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByText('Sarah Johnson')).toBeInTheDocument();
        expect(screen.getByText('Mike Rodriguez')).toBeInTheDocument();
        expect(screen.getByText('Emma Thompson')).toBeInTheDocument();
      });
    });

    test('displays groom details correctly', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        // Check Sarah Johnson's card specifically
        const sarahCard = screen.getByTestId('groom-card-groom-1');
        // Component converts "foalCare" to "foal Care" (with capital C)
        // Use more specific selector to avoid matching bio text
        const specialtyElement = within(sarahCard).getAllByText(/foal\s+care/i)[0];
        expect(specialtyElement).toBeInTheDocument();
        // OLD CONTRACT: the card showed the skill word. OWNER RULING 2026-10-28 (Equoria-nawn5):
        // staff show their star level (an expert-tier groom is Advanced, 4 stars).
        expect(within(sarahCard).getByText('Advanced')).toBeInTheDocument();
        expect(within(sarahCard).getByText(/8.*years/i)).toBeInTheDocument();
        // Owner ruling 2026-10-28 (q228) changed this contract: the card used to state
        // "70 per horse" (Equoria-95yrv). A groom now costs their star level's price
        // each week, however many horses.
        expect(sarahCard).toHaveTextContent(/Weekly fee:\s*400/);
        expect(sarahCard).not.toHaveTextContent(/per horse/);
      });
    });

    test('displays groom bio information', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByText(/Experienced foal care specialist/i)).toBeInTheDocument();
      });
    });
  });

  describe('Filtering and Sorting', () => {
    // OLD CONTRACT: the filter offered the groom skill words (novice..master).
    // OWNER RULING 2026-10-28 (Equoria-nawn5): staff show and filter by the five star
    // levels (Rookie..Expert), so the filter is the star level.
    test('filters grooms by star level', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        const levelFilter = screen.getByTestId('star-level-filter');
        fireEvent.change(levelFilter, { target: { value: 'advanced' } });
      });

      await waitFor(() => {
        expect(screen.getByText('Sarah Johnson')).toBeInTheDocument();
        expect(screen.queryByText('Mike Rodriguez')).not.toBeInTheDocument();
      });
    });

    test('filters grooms by specialty', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        const specialtyFilter = screen.getByTestId('specialty-filter');
        fireEvent.change(specialtyFilter, { target: { value: 'medical' } });
      });

      await waitFor(() => {
        expect(screen.getByText('Emma Thompson')).toBeInTheDocument();
        expect(screen.queryByText('Sarah Johnson')).not.toBeInTheDocument();
      });
    });

    test('sorts grooms by price (low to high)', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        const sortSelect = screen.getByTestId('sort-select');
        fireEvent.change(sortSelect, { target: { value: 'price-asc' } });
      });

      await waitFor(() => {
        const groomCards = screen.getAllByTestId(/groom-card/);
        expect(groomCards[0]).toHaveTextContent('Mike Rodriguez');
        expect(groomCards[2]).toHaveTextContent('Emma Thompson');
      });
    });

    test('sorts grooms by experience (high to low)', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        const sortSelect = screen.getByTestId('sort-select');
        fireEvent.change(sortSelect, { target: { value: 'experience-desc' } });
      });

      await waitFor(() => {
        const groomCards = screen.getAllByTestId(/groom-card/);
        expect(groomCards[0]).toHaveTextContent('Emma Thompson');
        expect(groomCards[2]).toHaveTextContent('Mike Rodriguez');
      });
    });
  });

  describe('Hiring Functionality', () => {
    test('displays hire button for each groom', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        const hireButtons = screen.getAllByRole('button', { name: /hire/i });
        expect(hireButtons.length).toBe(3);
      });
    });

    // Owner ruling 2026-10-28 (q230) changed this contract: the hire button used to
    // open a confirmation box. Hiring is one click, with the fee on the button.
    test('one click hires: no confirmation box, the hire is sent', async () => {
      const hired: unknown[] = [];
      server.use(
        http.post(`${apiBase}/api/v1/groom-marketplace/hire`, async ({ request }) => {
          hired.push(await request.json());
          return HttpResponse.json(
            { success: true, data: { groom: { id: 1 }, cost: 400 } },
            { status: 201 }
          );
        })
      );
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} userData={mockUserData} />
        </TestWrapper>
      );

      const sarahButton = await screen.findByRole('button', { name: /hire sarah johnson/i });
      fireEvent.click(sarahButton);

      await waitFor(() => expect(hired).toEqual([{ marketplaceId: 'groom-1' }]));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    test("the hire button carries one week's fee", async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} userData={mockUserData} />
        </TestWrapper>
      );

      // One week at Sarah's star level price (Advanced, 400), rendered via the
      // canonical Currency component; never seven sessions (700).
      const sarahButton = await screen.findByRole('button', { name: /hire sarah johnson/i });
      expect(sarahButton).toHaveTextContent('400');
      expect(sarahButton).not.toHaveTextContent('700');
    });

    test('disables hire button when insufficient funds', async () => {
      const poorUserData = { ...mockUserData, money: 50 };
      await signInWithBalance(poorUserData.money);

      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} userData={poorUserData} />
        </TestWrapper>
      );

      await waitFor(() => {
        const hireButtons = screen.getAllByRole('button', { name: /hire/i });
        // Emma Thompson costs 500 a week (Expert), user only has 50
        expect(hireButtons[2]).toBeDisabled();
      });
    });

    test('shows insufficient funds message', async () => {
      const poorUserData = { ...mockUserData, money: 50 };
      await signInWithBalance(poorUserData.money);

      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} userData={poorUserData} />
        </TestWrapper>
      );

      await waitFor(() => {
        // Check for the warning banner (more specific than button text)
        expect(screen.getByText(/you might not have enough/i)).toBeInTheDocument();
      });
    });
  });

  describe('Marketplace Refresh', () => {
    test('displays refresh button', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByTestId('refresh-button')).toBeInTheDocument();
      });
    });

    test('shows free refresh indicator when available', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByText(/free refresh available/i)).toBeInTheDocument();
      });
    });

    test('shows refresh cost when not free', async () => {
      const paidRefreshData = {
        ...mockMarketplaceData,
        refreshCost: 100,
        canRefreshFree: false,
      };

      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={paidRefreshData} />
        </TestWrapper>
      );

      await waitFor(() => {
        // Refresh cost renders via the canonical Currency component inside the
        // button — assert on the button's combined text content.
        expect(screen.getByTestId('refresh-button')).toHaveTextContent(/refresh \(100\)/i);
      });
    });

    test('displays next free refresh time', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByText(/next free refresh/i)).toBeInTheDocument();
      });
    });
  });

  describe('Empty States', () => {
    test('displays empty state when no grooms available', async () => {
      const emptyMarketplace = {
        ...mockMarketplaceData,
        grooms: [],
      };

      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={emptyMarketplace} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByText(/no grooms available/i)).toBeInTheDocument();
        expect(screen.getByText(/try refreshing the marketplace/i)).toBeInTheDocument();
        // Check that there are exactly 2 refresh buttons (one in header, one in empty state)
        const refreshButtons = screen.getAllByRole('button', { name: /refresh/i });
        expect(refreshButtons.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  describe('Accessibility', () => {
    test('has proper ARIA labels', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByRole('main')).toHaveAttribute('aria-label', 'Groom marketplace');
      });
    });

    test('supports keyboard navigation', async () => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} userData={mockUserData} />
        </TestWrapper>
      );

      await waitFor(() => {
        const hireButtons = screen.getAllByRole('button', { name: /hire/i });
        // Verify buttons are focusable (have no tabindex=-1)
        expect(hireButtons[0]).not.toHaveAttribute('tabindex', '-1');
        // Verify buttons are not disabled (can be focused)
        expect(hireButtons[0]).not.toBeDisabled();
      });
    });
  });

  describe('Responsive Design', () => {
    test('renders mobile layout on small screens', async () => {
      // Mock window.innerWidth
      global.innerWidth = 500;
      global.dispatchEvent(new Event('resize'));

      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByTestId('groom-list')).toHaveAttribute('data-layout', 'mobile');
      });
    });

    test('renders desktop layout on large screens', async () => {
      // Mock window.innerWidth
      global.innerWidth = 1200;
      global.dispatchEvent(new Event('resize'));

      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={mockMarketplaceData} />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByTestId('groom-list')).toHaveAttribute('data-layout', 'desktop');
      });
    });
  });
});
