/**
 * CompetitionFilters Component Tests
 *
 * Tests cover:
 * - Rendering all filter controls (discipline, date range, entry fee)
 * - Filter state management and callbacks
 * - URL query parameter integration
 * - Clear filters functionality
 * - Accessibility compliance
 *
 * Story 5-1: Competition Entry System - Task 2
 * Target: 20 tests
 *
 * NOTE: Test relocated from frontend/src/components/__tests__/CompetitionFilters.test.tsx
 * to this directory to match component relocation to competition/ subdirectory.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CompetitionFilters from '../CompetitionFilters';
import { DISCIPLINES } from '@/lib/utils/training-utils';

describe('CompetitionFilters', () => {
  // Default props for testing
  const defaultProps = {
    disciplineFilter: 'all' as const,
    dateRangeFilter: 'all' as const,
    entryFeeFilter: 'all' as const,
    onDisciplineChange: vi.fn(),
    onDateRangeChange: vi.fn(),
    onEntryFeeChange: vi.fn(),
    onClearFilters: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders filter container with correct data-testid', () => {
      render(<CompetitionFilters {...defaultProps} />);
      const container = screen.getByTestId('competition-filters');
      expect(container).toBeInTheDocument();
    });

    it('renders discipline dropdown with all 24 options plus "All"', () => {
      render(<CompetitionFilters {...defaultProps} />);
      const select = screen.getByTestId('filter-discipline');
      expect(select).toBeInTheDocument();

      // Owner ruling 2026-10-21: Pleasure Driving is the 24th discipline. Old contract: 23.
      // Should have 25 options (24 disciplines + "All")
      const options = select.querySelectorAll('option');
      expect(options).toHaveLength(25);

      // First option should be "All Disciplines"
      expect(options[0].textContent).toBe('All Disciplines');

      // Should include all disciplines
      DISCIPLINES.forEach((discipline) => {
        expect(screen.getByRole('option', { name: discipline.name })).toBeInTheDocument();
      });
    });

    it('renders all filter sections with proper labels', () => {
      render(<CompetitionFilters {...defaultProps} />);

      // Check for filter sections
      expect(screen.getByText('Discipline')).toBeInTheDocument();
      expect(screen.getByText('Date Range')).toBeInTheDocument();
      // Q-DESK-919 B: the unit is in the heading, since the buttons stay short.
      expect(screen.getByText('Entry Fee (EQ)')).toBeInTheDocument();
      expect(screen.getByText('Prize (EQ)')).toBeInTheDocument();

      // Check for clear button
      expect(screen.getByTestId('filter-clear')).toBeInTheDocument();
    });
  });

  describe('Discipline Filter', () => {
    it('shows selected discipline from props', () => {
      render(<CompetitionFilters {...defaultProps} disciplineFilter="dressage" />);
      const select = screen.getByTestId('filter-discipline') as HTMLSelectElement;
      expect(select.value).toBe('dressage');
    });

    it('calls onDisciplineChange when discipline is selected', async () => {
      const onDisciplineChange = vi.fn();
      render(<CompetitionFilters {...defaultProps} onDisciplineChange={onDisciplineChange} />);

      const select = screen.getByTestId('filter-discipline');
      await userEvent.selectOptions(select, 'racing');

      expect(onDisciplineChange).toHaveBeenCalledWith('racing');
    });

    // Equoria-esz55: competition bible vol 13 [LOCKED] — the discipline filter is
    // one flat list, never grouped (old contract: grouped by category in optgroups).
    it('lists every discipline in one flat list, never grouped', () => {
      render(<CompetitionFilters {...defaultProps} />);
      const select = screen.getByTestId('filter-discipline');

      expect(select.querySelectorAll('optgroup')).toHaveLength(0);
      const options = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
      expect(options).toEqual(['All Disciplines', ...DISCIPLINES.map((d) => d.name)]);
    });

    it('resets to "All Disciplines" when cleared', async () => {
      const onDisciplineChange = vi.fn();
      render(<CompetitionFilters {...defaultProps} onDisciplineChange={onDisciplineChange} />);

      const select = screen.getByTestId('filter-discipline');
      await userEvent.selectOptions(select, 'all');

      expect(onDisciplineChange).toHaveBeenCalledWith('all');
    });

    it('handles discipline with special characters correctly', async () => {
      const onDisciplineChange = vi.fn();
      render(<CompetitionFilters {...defaultProps} onDisciplineChange={onDisciplineChange} />);

      const select = screen.getByTestId('filter-discipline');
      await userEvent.selectOptions(select, 'show-jumping');

      expect(onDisciplineChange).toHaveBeenCalledWith('show-jumping');
    });
  });

  describe('Date Range Filter', () => {
    it('highlights active date range filter', () => {
      render(<CompetitionFilters {...defaultProps} dateRangeFilter="week" />);

      const weekButton = screen.getByTestId('filter-date-week');
      expect(weekButton).toHaveClass(
        'bg-[var(--celestial-primary-fill)]',
        'text-[var(--text-primary)]'
      );

      // Other buttons should not be active
      const allButton = screen.getByTestId('filter-date-all');
      expect(allButton).not.toHaveClass('bg-[var(--celestial-primary-fill)]');
    });

    it('calls onDateRangeChange when filter clicked', async () => {
      const onDateRangeChange = vi.fn();
      render(<CompetitionFilters {...defaultProps} onDateRangeChange={onDateRangeChange} />);

      const monthButton = screen.getByTestId('filter-date-month');
      await userEvent.click(monthButton);

      expect(onDateRangeChange).toHaveBeenCalledWith('month');
    });

    it('renders all 4 date range options', () => {
      render(<CompetitionFilters {...defaultProps} />);

      expect(screen.getByTestId('filter-date-all')).toBeInTheDocument();
      expect(screen.getByTestId('filter-date-today')).toBeInTheDocument();
      expect(screen.getByTestId('filter-date-week')).toBeInTheDocument();
      expect(screen.getByTestId('filter-date-month')).toBeInTheDocument();
    });
  });

  describe('Entry Fee Filter', () => {
    it('highlights active entry fee filter', () => {
      render(<CompetitionFilters {...defaultProps} entryFeeFilter="free" />);

      const freeButton = screen.getByTestId('filter-fee-free');
      expect(freeButton).toHaveClass(
        'bg-[var(--celestial-primary-fill)]',
        'text-[var(--text-primary)]'
      );

      // Other buttons should not be active
      const allButton = screen.getByTestId('filter-fee-all');
      expect(allButton).not.toHaveClass('bg-[var(--celestial-primary-fill)]');
    });

    it('calls onEntryFeeChange when filter clicked', async () => {
      const onEntryFeeChange = vi.fn();
      render(<CompetitionFilters {...defaultProps} onEntryFeeChange={onEntryFeeChange} />);

      const under100Button = screen.getByTestId('filter-fee-under100');
      await userEvent.click(under100Button);

      expect(onEntryFeeChange).toHaveBeenCalledWith('under100');
    });

    it('renders all 5 entry fee options', () => {
      render(<CompetitionFilters {...defaultProps} />);

      expect(screen.getByTestId('filter-fee-all')).toBeInTheDocument();
      expect(screen.getByTestId('filter-fee-free')).toBeInTheDocument();
      expect(screen.getByTestId('filter-fee-under100')).toBeInTheDocument();
      expect(screen.getByTestId('filter-fee-range')).toBeInTheDocument();
      expect(screen.getByTestId('filter-fee-over500')).toBeInTheDocument();
    });
  });

  // Equoria-esz55: bible vol 13 [LOCKED] — filters are Discipline, Level, Entry Fee,
  // Prize and Run Date. The prize is always 10x the entry fee (owner ruling
  // 2026-10-23), so the prize buckets are the entry-fee buckets times ten.
  describe('Prize Filter', () => {
    it('renders the prize options in EQ', () => {
      render(<CompetitionFilters {...defaultProps} />);
      for (const value of ['all', 'none', 'under1000', 'range', 'over5000']) {
        expect(screen.getByTestId(`filter-prize-${value}`)).toBeInTheDocument();
      }
      expect(screen.getByTestId('filter-prize-range')).toHaveAttribute(
        'aria-label',
        '1,000 to 5,000 EQ'
      );
    });

    it('calls onPrizeChange with the chosen bucket and marks it pressed', async () => {
      const onPrizeChange = vi.fn();
      render(
        <CompetitionFilters
          {...defaultProps}
          prizeFilter="over5000"
          onPrizeChange={onPrizeChange}
        />
      );
      expect(screen.getByTestId('filter-prize-over5000')).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(screen.getByTestId('filter-prize-under1000'));
      expect(onPrizeChange).toHaveBeenCalledWith('under1000');
    });

    it('a chosen prize enables Clear Filters', () => {
      render(<CompetitionFilters {...defaultProps} prizeFilter="none" />);
      expect(screen.getByTestId('filter-clear')).not.toBeDisabled();
    });
  });

  describe('Unentered Only Filter (Equoria-c9tbd)', () => {
    it('renders the Unentered Only toggle with aria-pressed state and calls callback', async () => {
      const onUnenteredOnlyChange = vi.fn();
      render(
        <CompetitionFilters
          {...defaultProps}
          unenteredOnly={false}
          onUnenteredOnlyChange={onUnenteredOnlyChange}
        />
      );

      const toggle = screen.getByTestId('filter-unentered-only');
      expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await userEvent.click(toggle);
      expect(onUnenteredOnlyChange).toHaveBeenCalledWith(true);
    });

    it('enables Clear Filters when Unentered Only is active', () => {
      render(<CompetitionFilters {...defaultProps} unenteredOnly={true} />);
      expect(screen.getByTestId('filter-unentered-only')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('filter-clear')).not.toBeDisabled();
    });
  });

  describe('Clear Button', () => {
    it('is disabled when no filters are active', () => {
      render(<CompetitionFilters {...defaultProps} />);

      const clearButton = screen.getByTestId('filter-clear');
      expect(clearButton).toBeDisabled();
    });

    it('is enabled when at least one filter is active', () => {
      render(<CompetitionFilters {...defaultProps} disciplineFilter="racing" />);

      const clearButton = screen.getByTestId('filter-clear');
      expect(clearButton).not.toBeDisabled();
    });

    it('calls onClearFilters when clicked', async () => {
      const onClearFilters = vi.fn();
      render(
        <CompetitionFilters
          {...defaultProps}
          disciplineFilter="racing"
          onClearFilters={onClearFilters}
        />
      );

      const clearButton = screen.getByTestId('filter-clear');
      await userEvent.click(clearButton);

      expect(onClearFilters).toHaveBeenCalled();
    });
  });

  describe('Responsive Design', () => {
    it('applies responsive grid classes', () => {
      render(<CompetitionFilters {...defaultProps} />);
      const container = screen.getByTestId('competition-filters');

      // Responsive grid layout: the authored auto-fit grid (Equoria-icj63) replaced
      // the fixed md:grid-cols-4 / lg:grid-cols-5 columns that clipped the select labels.
      const gridContainer = container.querySelector('.competition-filters__grid');
      expect(gridContainer).not.toBeNull();
    });
  });

  describe('Accessibility', () => {
    it('has proper ARIA attributes for all controls', () => {
      render(<CompetitionFilters {...defaultProps} dateRangeFilter="week" />);

      // Select should have aria-label
      const select = screen.getByTestId('filter-discipline');
      expect(select).toHaveAttribute('aria-label', 'Filter by discipline');

      // Active buttons should have aria-pressed
      const weekButton = screen.getByTestId('filter-date-week');
      expect(weekButton).toHaveAttribute('aria-pressed', 'true');

      // Inactive buttons should have aria-pressed false
      const todayButton = screen.getByTestId('filter-date-today');
      expect(todayButton).toHaveAttribute('aria-pressed', 'false');

      // Clear button should have aria-label
      const clearButton = screen.getByTestId('filter-clear');
      expect(clearButton).toHaveAttribute('aria-label', 'Clear all filters');
    });

    it('supports keyboard navigation', async () => {
      render(<CompetitionFilters {...defaultProps} />);

      const select = screen.getByTestId('filter-discipline');
      const firstButton = screen.getByTestId('filter-date-all');

      // Tab to select
      select.focus();
      expect(document.activeElement).toBe(select);

      // Tab to button
      await userEvent.tab();
      expect(document.activeElement).toBe(firstButton);
    });
  });
});
