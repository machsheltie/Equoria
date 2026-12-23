/**
 * Tests for ConformationScoreCard Component
 *
 * Tests cover:
 * - Score display rendering (numeric + progress bar) in a ledger row
 * - Quality rating badges in the rating-ladder colours (Equoria-oxbda)
 * - Breed comparison display and logic
 * - Click/keyboard interactions
 * - Accessibility (ARIA labels, keyboard nav)
 * - Responsive hover effects
 *
 * Story 3-5: Conformation Scoring UI - Task 2
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ConformationScoreCard from '../ConformationScoreCard';

describe('ConformationScoreCard', () => {
  const defaultProps = {
    region: 'head',
    score: 85,
  };

  describe('Basic Rendering', () => {
    it('should render region name correctly', () => {
      render(<ConformationScoreCard {...defaultProps} />);
      expect(screen.getByText('Head')).toBeInTheDocument();
    });

    it('should render numeric score', () => {
      render(<ConformationScoreCard {...defaultProps} />);
      expect(screen.getByText('85')).toBeInTheDocument();
      expect(screen.getByText('/100')).toBeInTheDocument();
    });

    it('should capitalize region names', () => {
      render(<ConformationScoreCard region="neck" score={75} />);
      expect(screen.getByText('Neck')).toBeInTheDocument();
    });

    // Old contract: a score box (Tailwind 'border rounded-lg p-4' on a navy
    // fill). Owner ruling Q-DESK-922 (Equoria-mz0at.7): the horse page shows
    // ledger rows in authored CSS, not score boxes.
    it('should render as a ledger row', () => {
      const { container } = render(<ConformationScoreCard {...defaultProps} />);
      const card = container.firstChild as HTMLElement;
      expect(card).toHaveClass('horse-page-ledger__row', 'horse-body-row');
    });

    it('should apply custom className', () => {
      const { container } = render(
        <ConformationScoreCard {...defaultProps} className="custom-class" />
      );
      const card = container.firstChild as HTMLElement;
      expect(card).toHaveClass('custom-class');
    });

    it('should render data-testid for the card', () => {
      render(<ConformationScoreCard {...defaultProps} />);
      expect(screen.getByTestId('conformation-score-card-head')).toBeInTheDocument();
    });
  });

  // Old contract: Excellent emerald, Very Good gold, Good amber, Average slate,
  // Fair orange, Poor rose (raw Tailwind palette classes). Owner request
  // 2026-10-29 (Equoria-oxbda): the words read as a hierarchy — Poor red, Fair
  // orange, Average yellow, Good green, Very Good blue, Excellent purple —
  // through the Celestial Night --conformation-rating-* tokens. Old class
  // contract: those tokens through Tailwind arbitrary classes. Q-DESK-922
  // (Equoria-mz0at.7): one authored class per rating word; horseBody.css gives
  // each its token.
  describe('Quality Rating Badge', () => {
    it.each([
      [95, 'Excellent', 'excellent'],
      [85, 'Very Good', 'very-good'],
      [75, 'Good', 'good'],
      [65, 'Average', 'average'],
      // Owner ruling q251 (Equoria-y8vg9): the 50-59 band reads "Fair".
      [55, 'Fair', 'fair'],
      [40, 'Poor', 'poor'],
    ])('a score of %i reads %s in its own rating colour', (score, word, token) => {
      render(<ConformationScoreCard region="head" score={score} />);
      const badge = screen.getByTestId('quality-badge-head');
      expect(badge).toHaveTextContent(word);
      expect(badge).toHaveClass('horse-body-word', 'horse-body-rating--' + token);
    });
  });

  describe('Progress Bar', () => {
    it('should render progress bar with correct width', () => {
      render(<ConformationScoreCard region="head" score={75} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveStyle({ width: '75%' });
    });

    it('should render progress bar at 0% for score 0', () => {
      render(<ConformationScoreCard region="head" score={0} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveStyle({ width: '0%' });
    });

    it('should render progress bar at 100% for score 100', () => {
      render(<ConformationScoreCard region="head" score={100} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveStyle({ width: '100%' });
    });

    it('should have correct ARIA attributes', () => {
      render(<ConformationScoreCard region="head" score={85} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveAttribute('aria-valuenow', '85');
      expect(progressBar).toHaveAttribute('aria-valuemin', '0');
      expect(progressBar).toHaveAttribute('aria-valuemax', '100');
    });

    // Owner request 2026-10-29 (Equoria-oxbda): the bar takes its word's colour.
    it('fills the bar purple for an Excellent score', () => {
      render(<ConformationScoreCard region="head" score={95} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveClass('horse-body-rating--excellent');
    });

    it('fills the bar red for a Poor score', () => {
      render(<ConformationScoreCard region="head" score={40} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveClass('horse-body-rating--poor');
    });
  });

  describe('Breed Comparison', () => {
    it('should not show comparison when showComparison is false', () => {
      render(
        <ConformationScoreCard region="head" score={85} breedAverage={80} showComparison={false} />
      );
      expect(screen.queryByTestId('breed-comparison-head')).not.toBeInTheDocument();
    });

    it('should not show comparison when breedAverage is undefined', () => {
      render(<ConformationScoreCard region="head" score={85} showComparison={true} />);
      expect(screen.queryByTestId('breed-comparison-head')).not.toBeInTheDocument();
    });

    it('should show "Above Average" when score exceeds breed average', () => {
      render(
        <ConformationScoreCard region="head" score={90} breedAverage={80} showComparison={true} />
      );
      expect(screen.getByTestId('breed-comparison-head')).toHaveTextContent('Above Average');
      expect(screen.getByTestId('breed-comparison-head')).toHaveTextContent('(+10.0)');
    });

    it('should show "Below Average" when score is below breed average', () => {
      render(
        <ConformationScoreCard region="head" score={70} breedAverage={80} showComparison={true} />
      );
      expect(screen.getByTestId('breed-comparison-head')).toHaveTextContent('Below Average');
      expect(screen.getByTestId('breed-comparison-head')).toHaveTextContent('(-10.0)');
    });

    it('should show "Average" when scores are within 2 points', () => {
      render(
        <ConformationScoreCard region="head" score={81} breedAverage={80} showComparison={true} />
      );
      expect(screen.getByTestId('breed-comparison-head')).toHaveTextContent('Average');
      expect(screen.getByTestId('breed-comparison-head')).not.toHaveTextContent('(+');
    });

    // Old contract: text-emerald-400 and text-rose-400. Q-DESK-922
    // (Equoria-mz0at.7): the horse page's authored good and danger tones.
    it('should apply the good tone for Above Average', () => {
      render(
        <ConformationScoreCard region="head" score={90} breedAverage={80} showComparison={true} />
      );
      expect(screen.getByTestId('breed-comparison-head')).toHaveClass('horse-page-tone--good');
    });

    it('should apply the danger tone for Below Average', () => {
      render(
        <ConformationScoreCard region="head" score={70} breedAverage={80} showComparison={true} />
      );
      expect(screen.getByTestId('breed-comparison-head')).toHaveClass('horse-page-tone--danger');
    });

    it('should show breed average when comparison is not enabled', () => {
      render(<ConformationScoreCard region="head" score={85} breedAverage={80} />);
      expect(screen.getByTestId('breed-average-head')).toHaveTextContent('Breed avg: 80/100');
    });
  });

  describe('Click Interactions', () => {
    it('should call onRegionClick when card is clicked', async () => {
      const handleClick = vi.fn();
      const user = userEvent.setup();
      render(<ConformationScoreCard {...defaultProps} onRegionClick={handleClick} />);

      const card = screen.getByTestId('conformation-score-card-head');
      await user.click(card);

      expect(handleClick).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledWith('head');
    });

    it('should not call onRegionClick when not provided', async () => {
      const user = userEvent.setup();
      render(<ConformationScoreCard {...defaultProps} />);

      const card = screen.getByTestId('conformation-score-card-head');
      await user.click(card);

      // Should not throw error
      expect(card).toBeInTheDocument();
    });

    // Old contract: Tailwind 'cursor-pointer'. Q-DESK-922 (Equoria-mz0at.7):
    // an authored class on a row that can be clicked.
    it('should mark the row interactive when onRegionClick is provided', () => {
      const handleClick = vi.fn();
      render(<ConformationScoreCard {...defaultProps} onRegionClick={handleClick} />);
      const card = screen.getByTestId('conformation-score-card-head');
      expect(card).toHaveClass('horse-body-row--interactive');
    });

    it('should not mark the row interactive when onRegionClick is not provided', () => {
      render(<ConformationScoreCard {...defaultProps} />);
      const card = screen.getByTestId('conformation-score-card-head');
      expect(card).not.toHaveClass('horse-body-row--interactive');
    });
  });

  describe('Keyboard Interactions', () => {
    it('should call onRegionClick when Enter key is pressed', async () => {
      const handleClick = vi.fn();
      const user = userEvent.setup();
      render(<ConformationScoreCard {...defaultProps} onRegionClick={handleClick} />);

      const card = screen.getByTestId('conformation-score-card-head');
      // Native <button> activates on Enter via real user keyboard semantics
      card.focus();
      await user.keyboard('{Enter}');

      expect(handleClick).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledWith('head');
    });

    it('should call onRegionClick when Space key is pressed', async () => {
      const handleClick = vi.fn();
      const user = userEvent.setup();
      render(<ConformationScoreCard {...defaultProps} onRegionClick={handleClick} />);

      const card = screen.getByTestId('conformation-score-card-head');
      card.focus();
      await user.keyboard(' ');

      expect(handleClick).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledWith('head');
    });

    it('should not call onRegionClick for other keys', () => {
      const handleClick = vi.fn();
      render(<ConformationScoreCard {...defaultProps} onRegionClick={handleClick} />);

      const card = screen.getByTestId('conformation-score-card-head');
      fireEvent.keyDown(card, { key: 'Tab' });
      fireEvent.keyDown(card, { key: 'Escape' });

      expect(handleClick).not.toHaveBeenCalled();
    });

    it('should be focusable when onRegionClick is provided', () => {
      const handleClick = vi.fn();
      render(<ConformationScoreCard {...defaultProps} onRegionClick={handleClick} />);
      const card = screen.getByTestId('conformation-score-card-head');
      // Native <button> elements are focusable without an explicit tabIndex.
      // Component now renders a real <button> when clickable; readonly stays a <div>.
      expect(card.tagName).toBe('BUTTON');
    });

    it('should not be focusable when onRegionClick is not provided', () => {
      render(<ConformationScoreCard {...defaultProps} />);
      const card = screen.getByTestId('conformation-score-card-head');
      expect(card).not.toHaveAttribute('tabIndex');
      // Read-only mode renders a <div>, not a button (so not in default tab order)
      expect(card.tagName).toBe('DIV');
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA label', () => {
      render(<ConformationScoreCard region="head" score={85} />);
      const card = screen.getByTestId('conformation-score-card-head');
      expect(card).toHaveAttribute('aria-label', 'Head conformation score: 85/100, Very Good');
    });

    it('should have button role when clickable', () => {
      const handleClick = vi.fn();
      render(<ConformationScoreCard {...defaultProps} onRegionClick={handleClick} />);
      const card = screen.getByTestId('conformation-score-card-head');
      // Native <button> tag has implicit role='button' — no explicit attribute needed.
      expect(card.tagName).toBe('BUTTON');
    });

    it('should not have button role when not clickable', () => {
      render(<ConformationScoreCard {...defaultProps} />);
      const card = screen.getByTestId('conformation-score-card-head');
      expect(card).not.toHaveAttribute('role');
      expect(card.tagName).toBe('DIV');
    });

    it('should have accessible progress bar label', () => {
      render(<ConformationScoreCard region="head" score={85} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveAttribute('aria-label', 'Head score progress');
    });
  });

  describe('Tooltip', () => {
    it('should render info icon for region description', () => {
      render(<ConformationScoreCard {...defaultProps} />);
      // Info icon should be in the document
      const infoIcon = screen.getByTestId('conformation-score-card-head').querySelector('svg');
      expect(infoIcon).toBeInTheDocument();
    });

    // The description was hover-only, so a keyboard or phone player could not
    // open it. It now hangs off a focusable control that names it.
    it('should reach the region description from the keyboard', async () => {
      const user = userEvent.setup();
      render(<ConformationScoreCard {...defaultProps} />);

      await user.tab();

      const about = screen.getByRole('button', { name: 'About Head' });
      expect(about).toHaveFocus();
      expect(about).toHaveAccessibleDescription(/facial structure/i);
    });
  });

  describe('Edge Cases', () => {
    it('should handle score of 0', () => {
      render(<ConformationScoreCard region="head" score={0} />);
      expect(screen.getByText('0')).toBeInTheDocument();
      expect(screen.getByText('Poor')).toBeInTheDocument();
    });

    it('should handle score of 100', () => {
      render(<ConformationScoreCard region="head" score={100} />);
      expect(screen.getByText('100')).toBeInTheDocument();
      expect(screen.getByText('Excellent')).toBeInTheDocument();
    });

    it('should round decimal scores for display', () => {
      render(<ConformationScoreCard region="head" score={85.7} />);
      expect(screen.getByText('86')).toBeInTheDocument(); // Math.round(85.7) = 86
    });

    it('should handle different region names', () => {
      const regions = ['head', 'neck', 'shoulder', 'back', 'hindquarters', 'legs', 'hooves'];
      regions.forEach((region) => {
        const { unmount } = render(<ConformationScoreCard region={region} score={75} />);
        expect(screen.getByTestId(`conformation-score-card-${region}`)).toBeInTheDocument();
        unmount();
      });
    });
  });
});

// The description tip can be dismissed without moving the pointer or focus
// (WCAG 1.4.13; Equoria-mz0at.14).
describe('ConformationScoreCard description tip and Escape', () => {
  const tipOf = () => screen.getByRole('button', { name: 'About Head' }).nextElementSibling;

  it('hides the tip on Escape while its button has focus, until focus returns', async () => {
    const user = userEvent.setup();
    render(<ConformationScoreCard region="head" score={85} />);
    await user.tab();
    expect(tipOf()).not.toHaveAttribute('hidden');
    await user.keyboard('{Escape}');
    expect(tipOf()).toHaveAttribute('hidden');
    expect(screen.getByRole('button', { name: 'About Head' })).toHaveFocus();
    await user.tab();
    await user.tab({ shift: true });
    expect(tipOf()).not.toHaveAttribute('hidden');
  });

  it('hides a tip opened by the pointer on Escape, until the pointer returns', async () => {
    const user = userEvent.setup();
    render(<ConformationScoreCard region="head" score={85} />);
    const button = screen.getByRole('button', { name: 'About Head' });
    await user.hover(button);
    await user.keyboard('{Escape}');
    expect(tipOf()).toHaveAttribute('hidden');
    await user.unhover(button);
    await user.hover(button);
    expect(tipOf()).not.toHaveAttribute('hidden');
  });

  it('hides the tip of an interactive row on Escape', async () => {
    const user = userEvent.setup();
    render(<ConformationScoreCard region="head" score={85} onRegionClick={vi.fn()} />);
    await user.tab();
    await user.keyboard('{Escape}');
    expect(screen.getByText(/./, { selector: '[role="tooltip"]' })).toHaveAttribute('hidden');
  });
});

// Pointer and focus each hold the tip open on their own (Equoria-mz0at.14).
describe('ConformationScoreCard description tip held by pointer or focus', () => {
  const aboutHead = () => screen.getByRole('button', { name: 'About Head' });
  const headTip = () => aboutHead().nextElementSibling;
  const twoRegions = () =>
    render(
      <>
        <ConformationScoreCard region="head" score={85} />
        <ConformationScoreCard region="neck" score={70} />
      </>
    );

  it('hides a clicked tip on Escape after the pointer has moved away', async () => {
    const user = userEvent.setup();
    twoRegions();
    await user.click(aboutHead());
    await user.unhover(aboutHead());
    expect(aboutHead()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(headTip()).toHaveAttribute('hidden');
  });

  it('hides a focused tip on Escape after the pointer has passed over it', async () => {
    const user = userEvent.setup();
    twoRegions();
    await user.tab();
    await user.hover(aboutHead());
    await user.unhover(aboutHead());
    await user.keyboard('{Escape}');
    expect(headTip()).toHaveAttribute('hidden');
  });

  it('hides a tip under a resting pointer on Escape after focus has moved on', async () => {
    const user = userEvent.setup();
    twoRegions();
    await user.tab();
    await user.hover(aboutHead());
    await user.tab();
    expect(screen.getByRole('button', { name: 'About Neck' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(headTip()).toHaveAttribute('hidden');
    expect(screen.getByRole('button', { name: 'About Neck' }).nextElementSibling).toHaveAttribute(
      'hidden'
    );
  });
});

// One Escape closes the tip and nothing around it; with no tip open the card
// leaves the key alone (Equoria-mz0at.14).
describe('ConformationScoreCard Escape and what surrounds it', () => {
  const closedAround = vi.fn();
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) closedAround();
  };
  beforeEach(() => {
    closedAround.mockClear();
    document.addEventListener('keydown', closeOnEscape);
  });
  afterEach(() => document.removeEventListener('keydown', closeOnEscape));

  it('keeps the Escape that closes a tip from what surrounds it', async () => {
    const user = userEvent.setup();
    render(<ConformationScoreCard region="head" score={85} />);
    await user.tab();
    await user.keyboard('{Escape}');
    expect(closedAround).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(closedAround).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape alone when no tip is open', async () => {
    const user = userEvent.setup();
    render(<ConformationScoreCard region="head" score={85} />);
    await user.keyboard('{Escape}');
    expect(closedAround).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape alone after a mouse click on an interactive row', async () => {
    const user = userEvent.setup();
    render(<ConformationScoreCard region="head" score={85} onRegionClick={vi.fn()} />);
    await user.click(screen.getByRole('button'));
    await user.unhover(screen.getByRole('button'));
    await user.keyboard('{Escape}');
    expect(closedAround).toHaveBeenCalledTimes(1);
  });
});
