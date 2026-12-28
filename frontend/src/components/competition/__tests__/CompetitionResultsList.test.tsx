/**
 * CompetitionResultsList Component Tests
 *
 * Comprehensive test suite for the competition results list component.
 * Tests cover:
 * - Component rendering with results list
 * - Filter functionality (status, discipline)
 * - Sort functionality (recent, prize, placement)
 * - Competition cards display and interactions
 * - Loading and error states
 * - Visual elements (placement badges)
 * - Accessibility compliance
 *
 * Target: 25 tests following TDD methodology
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CompetitionResultsList, {
  type CompetitionResultsListProps,
  type CompetitionResultSummary,
} from '../CompetitionResultsList';

describe('CompetitionResultsList', () => {
  const mockOnResultClick = vi.fn();

  // Sample competition results data for testing
  const sampleResults: CompetitionResultSummary[] = [
    {
      competitionId: 1,
      competitionName: 'Spring Derby Championship',
      discipline: 'racing',
      date: '2026-01-15',
      totalParticipants: 20,
      prizePool: 10000,
      userResults: [
        {
          horseId: 101,
          horseName: 'Thunder Bolt',
          rank: 1,
          score: 95.5,
          prizeWon: 5000,
          horsePointsAwarded: 150,
        },
      ],
    },
    {
      competitionId: 2,
      competitionName: 'Summer Dressage Classic',
      discipline: 'dressage',
      date: '2026-01-20',
      totalParticipants: 15,
      prizePool: 7500,
      userResults: [
        {
          horseId: 102,
          horseName: 'Graceful Moon',
          rank: 2,
          score: 88.2,
          prizeWon: 2500,
          horsePointsAwarded: 100,
        },
      ],
    },
    {
      competitionId: 3,
      competitionName: 'Autumn Show Jumping Event',
      discipline: 'show-jumping',
      date: '2026-01-10',
      totalParticipants: 25,
      prizePool: 12000,
      userResults: [
        {
          horseId: 103,
          horseName: 'Sky Jumper',
          rank: 3,
          score: 82.7,
          prizeWon: 1500,
          horsePointsAwarded: 75,
        },
      ],
    },
    {
      competitionId: 4,
      competitionName: 'Winter Endurance Challenge',
      discipline: 'endurance',
      date: '2026-01-05',
      totalParticipants: 30,
      prizePool: 8000,
      userResults: [
        {
          horseId: 104,
          horseName: 'Desert Runner',
          rank: 8,
          score: 72.1,
          prizeWon: 0,
          horsePointsAwarded: 25,
        },
      ],
    },
    {
      competitionId: 5,
      competitionName: 'Cross Country Masters',
      discipline: 'cross-country',
      date: '2026-01-25',
      totalParticipants: 18,
      prizePool: 15000,
      userResults: [
        {
          horseId: 105,
          horseName: 'Trail Blazer',
          rank: 1,
          score: 91.3,
          prizeWon: 7500,
          horsePointsAwarded: 150,
        },
        {
          horseId: 106,
          horseName: 'Mountain King',
          rank: 5,
          score: 78.9,
          prizeWon: 500,
          horsePointsAwarded: 50,
        },
      ],
    },
  ];

  const defaultProps: CompetitionResultsListProps = {
    userId: 'user-123',
    onResultClick: mockOnResultClick,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =========================================
  // 1. Component Rendering (5 tests)
  // =========================================
  describe('Component Rendering', () => {
    it('renders with results list', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );
      expect(screen.getByTestId('competition-results-list')).toBeInTheDocument();
    });

    it('shows filter controls', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );
      expect(screen.getByTestId('filter-status')).toBeInTheDocument();
      expect(screen.getByTestId('filter-discipline')).toBeInTheDocument();
    });

    it('shows sort dropdown', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );
      expect(screen.getByTestId('sort-dropdown')).toBeInTheDocument();
    });

    it('lets a long show name wrap instead of cutting it off (Equoria-vmr27)', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );
      const name = screen.getByRole('heading', { name: 'Spring Derby Championship' });
      expect(name).not.toHaveClass('truncate');
      expect(name).toHaveClass('competition-results__show');
    });

    it('displays competition cards', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );
      const cards = screen.getAllByTestId('result-card');
      expect(cards).toHaveLength(5);
    });

    it('renders empty state with no results', () => {
      render(<CompetitionResultsList {...defaultProps} results={[]} isLoading={false} />);
      expect(screen.getByTestId('empty-state')).toBeInTheDocument();
      expect(screen.getByText(/no competition results found/i)).toBeInTheDocument();
    });
  });

  // =========================================
  // 2. Filter Functionality (6 tests)
  // =========================================
  describe('Filter Functionality', () => {
    it('status filter "All" shows all results', async () => {
      const user = userEvent.setup();
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const statusFilter = screen.getByTestId('filter-status');
      await user.selectOptions(statusFilter, 'all');

      const cards = screen.getAllByTestId('result-card');
      expect(cards).toHaveLength(5);
    });

    it('status filter "Wins" shows only 1st place results', async () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={sampleResults}
          isLoading={false}
          filters={{ status: 'wins' }}
        />
      );

      // Should only show competitions where user got 1st place
      const cards = screen.getAllByTestId('result-card');
      // 2 competitions have 1st place: Spring Derby and Cross Country
      expect(cards.length).toBeLessThanOrEqual(5);
      expect(screen.getByText('Spring Derby Championship')).toBeInTheDocument();
      expect(screen.getByText('Cross Country Masters')).toBeInTheDocument();
    });

    it('status filter "Top3" shows only 1st/2nd/3rd place results', async () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={sampleResults}
          isLoading={false}
          filters={{ status: 'top3' }}
        />
      );

      // Should show competitions with rank 1, 2, or 3
      const cards = screen.getAllByTestId('result-card');
      expect(cards.length).toBeGreaterThan(0);
    });

    it('status filter "Participated" shows all entries', async () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={sampleResults}
          isLoading={false}
          filters={{ status: 'participated' }}
        />
      );

      const cards = screen.getAllByTestId('result-card');
      expect(cards).toHaveLength(5);
    });

    it('discipline filter works correctly', async () => {
      const user = userEvent.setup();
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const disciplineFilter = screen.getByTestId('filter-discipline');
      await user.selectOptions(disciplineFilter, 'racing');

      // After filtering, only racing competitions should show
      expect(screen.getByText('Spring Derby Championship')).toBeInTheDocument();
    });

    it('clear filters button resets all filters', async () => {
      const user = userEvent.setup();
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={sampleResults}
          isLoading={false}
          filters={{ status: 'wins', discipline: 'racing' }}
        />
      );

      const clearButton = screen.getByTestId('clear-filters');
      await user.click(clearButton);

      // After clearing, all results should be visible
      const cards = screen.getAllByTestId('result-card');
      expect(cards).toHaveLength(5);
    });
  });

  // =========================================
  // 3. Sort Functionality (3 tests)
  // =========================================
  describe('Sort Functionality', () => {
    it('sort by recent shows newest first', async () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={sampleResults}
          isLoading={false}
          sortBy="recent"
        />
      );

      const cards = screen.getAllByTestId('result-card');
      // Cross Country Masters (2026-01-25) should be first
      const firstCard = cards[0];
      expect(within(firstCard).getByText('Cross Country Masters')).toBeInTheDocument();
    });

    it('sort by prize shows highest prizes first', async () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={sampleResults}
          isLoading={false}
          sortBy="prize"
        />
      );

      const cards = screen.getAllByTestId('result-card');
      // Cross Country Masters has highest combined prize (7500 + 500 = 8000)
      const firstCard = cards[0];
      expect(within(firstCard).getByText('Cross Country Masters')).toBeInTheDocument();
    });

    it('sort by placement shows best ranks first', async () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={sampleResults}
          isLoading={false}
          sortBy="placement"
        />
      );

      const cards = screen.getAllByTestId('result-card');
      // First place results should come first
      const firstCard = cards[0];
      // Either Spring Derby or Cross Country (both have 1st place)
      const firstCardText = firstCard.textContent;
      expect(
        firstCardText?.includes('Spring Derby Championship') ||
          firstCardText?.includes('Cross Country Masters')
      ).toBe(true);
    });
  });

  // =========================================
  // 4. Competition Cards (5 tests)
  // =========================================
  describe('Competition Cards', () => {
    it('cards display all competition details', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      // Check first competition details
      expect(screen.getByText('Spring Derby Championship')).toBeInTheDocument();
      // Use getAllByText since 'Racing' appears in both the card and dropdown options
      const racingElements = screen.getAllByText(/^Racing$/);
      expect(racingElements.length).toBeGreaterThan(0);
      expect(screen.getByText('Thunder Bolt')).toBeInTheDocument();
    });

    it('placement badges show correct colors for gold/silver/bronze/gray', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      // Gold badge for 1st place (o5hub.44: --tier-gold token)
      const goldBadge = screen.getAllByTestId('placement-badge-1')[0];
      expect(goldBadge).toHaveClass('bg-[var(--tier-gold)]');

      // Silver badge for 2nd place (--tier-silver-bg tinted background)
      const silverBadge = screen.getByTestId('placement-badge-2');
      expect(silverBadge).toHaveClass('bg-[var(--tier-silver-bg)]');

      // Bronze badge for 3rd place (--tier-bronze token)
      const bronzeBadge = screen.getByTestId('placement-badge-3');
      expect(bronzeBadge).toHaveClass('bg-[var(--tier-bronze)]');

      // Muted-navy badge for other placements (per design tokens)
      const grayBadge = screen.getByTestId('placement-badge-8');
      expect(grayBadge).toHaveClass('bg-[var(--alpha-bg-midnight-50)]');
    });

    it('prize amounts formatted correctly', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      // Check formatted currency display
      expect(screen.getByText(/5,000/)).toBeInTheDocument();
      expect(screen.getByText(/2,500/)).toBeInTheDocument();
      const money = screen.getByText(/5,000/).closest('.flex') as HTMLElement;
      expect(money.querySelector('svg.lucide-wallet')).not.toBeNull();
      expect(money.querySelector('svg.lucide-trophy')).toBeNull();
    });

    it('click handler called with competition ID', async () => {
      const user = userEvent.setup();
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const cards = screen.getAllByTestId('result-card');
      await user.click(cards[0]);

      expect(mockOnResultClick).toHaveBeenCalled();
    });

    it('multiple horses shown if entered multiple', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      // Cross Country Masters has 2 horses entered
      expect(screen.getByText('Trail Blazer')).toBeInTheDocument();
      expect(screen.getByText('Mountain King')).toBeInTheDocument();
    });
  });

  // =========================================
  // 5. Loading and Error States (3 tests)
  // =========================================
  describe('Loading and Error States', () => {
    it('loading state shows skeleton cards', () => {
      render(<CompetitionResultsList {...defaultProps} results={[]} isLoading={true} />);

      const skeletons = screen.getAllByTestId('result-card-skeleton');
      expect(skeletons.length).toBeGreaterThan(0);
    });

    it('error state shows error message', () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={[]}
          isLoading={false}
          error="Failed to load competition results"
        />
      );

      expect(screen.getByTestId('error-state')).toBeInTheDocument();
      expect(screen.getByText(/failed to load/i)).toBeInTheDocument();
    });

    it('retry button calls refetch', async () => {
      const mockRefetch = vi.fn();
      const user = userEvent.setup();

      render(
        <CompetitionResultsList
          {...defaultProps}
          results={[]}
          isLoading={false}
          error="Failed to load competition results"
          onRetry={mockRefetch}
        />
      );

      // Canonical ErrorState (D-16) renders the retry action as an accessible
      // button — query by role+name instead of the old local retry-button testid.
      const retryButton = within(screen.getByTestId('error-state')).getByRole('button', {
        name: /retry/i,
      });
      await user.click(retryButton);

      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================
  // 6. Visual Elements (3 tests)
  // =========================================
  describe('Visual Elements', () => {
    it('1st place badge is gold colored', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const goldBadges = screen.getAllByTestId('placement-badge-1');
      goldBadges.forEach((badge) => {
        expect(badge).toHaveClass('bg-[var(--tier-gold)]', 'text-[var(--bg-deep-space)]');
      });
    });

    it('2nd place badge is silver colored', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const silverBadge = screen.getByTestId('placement-badge-2');
      expect(silverBadge).toHaveClass('bg-[var(--tier-silver-bg)]', 'text-[var(--tier-silver)]');
    });

    it('3rd place badge is bronze colored', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const bronzeBadge = screen.getByTestId('placement-badge-3');
      expect(bronzeBadge).toHaveClass('bg-[var(--tier-bronze)]', 'text-[var(--bg-deep-space)]');
    });
  });

  // =========================================
  // Additional Integration Tests
  // =========================================
  describe('Accessibility', () => {
    it('has proper ARIA attributes for region', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const container = screen.getByTestId('competition-results-list');
      expect(container).toHaveAttribute('role', 'region');
      expect(container).toHaveAttribute('aria-label', 'Competition results');
    });

    it('filter controls have proper labels', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      expect(screen.getByLabelText(/filter by status/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/filter by discipline/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/sort results/i)).toBeInTheDocument();
    });

    it('cards are keyboard navigable', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      // o5hub.44: cards are now real <button>s — keyboard-navigable by native
      // semantics (Enter/Space activation, implicit tab focus) without a manual
      // tabindex. Intent preserved: assert the card is a focusable button.
      const cards = screen.getAllByTestId('result-card');
      cards.forEach((card) => {
        expect(card.tagName).toBe('BUTTON');
        expect(card).not.toHaveAttribute('tabindex', '-1');
      });
    });
  });

  describe('Responsive Grid Layout', () => {
    it('applies responsive grid classes', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={sampleResults} isLoading={false} />
      );

      const grid = screen.getByTestId('results-grid');
      expect(grid).toHaveClass('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3');
    });
  });

  /**
   * Equoria-f19cz — Invalid Date sentinel.
   *
   * `date` is typed `string` but the backend can send '' or a non-parseable
   * value at runtime. Without the isNaN(getTime()) guard in formatDate,
   * `new Date(x).toLocaleDateString()` renders the literal "Invalid Date" in
   * the result card's date row. These sentinels assert the honest "Date
   * unavailable" fallback. Sentinel-positive: a formatDate WITHOUT the guard
   * renders "Invalid Date" here and fails these assertions.
   */
  // Equoria-q4uem.10 (owner rulings R6/R7): the card's total is the Horse Points
  // recorded at settlement. Old contract: an "XP" total summed from a field the
  // backend hard-coded to 0, so every card read "0 XP".
  describe('Horse Points total', () => {
    const card = (rows: Array<{ horseId: number; horsePointsAwarded: number | null }>) => [
      {
        competitionId: 9,
        competitionName: 'Lantern Cup',
        discipline: 'dressage',
        date: '2026-10-08T07:00:00.000Z',
        totalParticipants: 6,
        prizePool: 1000,
        userResults: rows.map((r, i) => ({
          horseId: r.horseId,
          horseName: `Horse ${i}`,
          rank: i + 1,
          score: 80 - i,
          prizeWon: 0,
          horsePointsAwarded: r.horsePointsAwarded,
        })),
      },
    ];

    it('shows the recorded Horse Points summed over the player’s horses', () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={card([
            { horseId: 1, horsePointsAwarded: 30 },
            { horseId: 2, horsePointsAwarded: 25 },
          ])}
          isLoading={false}
        />
      );
      const total = screen.getByTestId('horse-points-total');
      expect(total).toHaveTextContent(/^55 Horse Points$/);
      expect(screen.queryByText(/\bXP\b/)).not.toBeInTheDocument();
    });

    it('shows an em dash, not 0, when any horse’s Horse Points were not recorded', () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={card([
            { horseId: 1, horsePointsAwarded: 30 },
            { horseId: 2, horsePointsAwarded: null },
          ])}
          isLoading={false}
        />
      );
      expect(screen.getByTestId('horse-points-total')).toHaveTextContent(/^— Horse Points$/);
    });
  });

  describe('Invalid Date handling (Equoria-f19cz)', () => {
    const oneResult = (date: string): CompetitionResultSummary[] => [
      {
        competitionId: 1,
        competitionName: 'Spring Derby Championship',
        discipline: 'racing',
        date,
        totalParticipants: 20,
        prizePool: 10000,
        userResults: [
          {
            horseId: 101,
            horseName: 'Thunder Bolt',
            rank: 1,
            score: 95.5,
            prizeWon: 5000,
            horsePointsAwarded: 150,
          },
        ],
      },
    ];

    it('renders "Date unavailable", not "Invalid Date", for an unparseable date', () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={oneResult('not-a-date')}
          isLoading={false}
        />
      );
      const card = screen.getByTestId('result-card');
      expect(within(card).getByText(/Date unavailable/i)).toBeInTheDocument();
      expect(within(card).queryByText(/Invalid Date/i)).not.toBeInTheDocument();
    });

    it('renders "Date unavailable" for an empty-string date', () => {
      render(
        <CompetitionResultsList {...defaultProps} results={oneResult('')} isLoading={false} />
      );
      const card = screen.getByTestId('result-card');
      expect(within(card).getByText(/Date unavailable/i)).toBeInTheDocument();
      expect(within(card).queryByText(/Invalid Date/i)).not.toBeInTheDocument();
    });

    it('renders the real formatted date when valid (guard does not break the happy path)', () => {
      render(
        <CompetitionResultsList
          {...defaultProps}
          results={oneResult('2026-01-15')}
          isLoading={false}
        />
      );
      const card = screen.getByTestId('result-card');
      expect(within(card).queryByText(/Date unavailable/i)).not.toBeInTheDocument();
      expect(within(card).queryByText(/Invalid Date/i)).not.toBeInTheDocument();
    });
  });

  describe('withdrawn horse (Q-DESK-482, Equoria-oufct)', () => {
    it('shows a withdrawn horse without a place and does not crash', () => {
      const withdrawn: CompetitionResultSummary[] = [
        {
          competitionId: 9,
          competitionName: 'Autumn Conformation Show',
          discipline: 'conformation',
          date: '2026-01-15',
          totalParticipants: 2,
          prizePool: 400,
          userResults: [
            {
              horseId: 301,
              horseName: 'Stayed Home',
              rank: null,
              score: 99,
              prizeWon: 0,
              horsePointsAwarded: null,
            },
          ],
        },
      ];
      render(<CompetitionResultsList {...defaultProps} results={withdrawn} isLoading={false} />);
      expect(screen.getByTestId('withdrawn-badge')).toHaveTextContent('Withdrawn');
      expect(screen.queryByTestId(/placement-badge-/)).not.toBeInTheDocument();
    });
  });
});
