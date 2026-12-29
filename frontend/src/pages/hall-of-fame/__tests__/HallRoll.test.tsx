/**
 * The Hall of Fame engraved roll (Equoria-r7nhc.3): newest year open, earlier
 * years in native <details> opened by keyboard, singular vs plural horse count,
 * no pictures, and hof-inductee-{horseId} once per horse.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import type { HallRollYear } from '../hallRecord';
import { HallRoll } from '../HallRoll';

function makeHorse(
  horseId: number,
  inductedAt: string,
  overrides: Partial<HallOfFameInductee> = {}
): HallOfFameInductee {
  return {
    horseId,
    horseName: `Horse ${horseId}`,
    breedName: 'Morgan',
    ownerName: 'june',
    imageUrl: '/images/breeds/cutout/morgan.webp',
    inductedAt,
    ...overrides,
  };
}

function makeYears(): HallRollYear[] {
  return [
    {
      year: '2026',
      horses: [
        makeHorse(300, '2026-08-01T16:00:00.000Z', {
          horseName: 'Northwind',
          breedName: 'Thoroughbred',
          ownerName: 'rowan',
        }),
        makeHorse(299, '2026-07-25T16:00:00.000Z', { horseName: 'Cedar' }),
      ],
    },
    {
      year: '2025',
      horses: Array.from({ length: 52 }, (_, i) => makeHorse(250 - i, '2025-06-01T16:00:00.000Z')),
    },
    {
      year: '2024',
      horses: [
        makeHorse(100, '2024-01-01T05:00:00.000Z', {
          horseName: 'First Light',
          breedName: null,
          ownerName: 'stacey',
        }),
      ],
    },
  ];
}

function renderRoll(
  years: readonly HallRollYear[],
  crestFor?: React.ComponentProps<typeof HallRoll>['crestFor']
) {
  return render(
    <MemoryRouter>
      <HallRoll years={years} crestFor={crestFor} />
    </MemoryRouter>
  );
}

describe('HallRoll', () => {
  it('renders nothing when there are no roll years', () => {
    const { container } = renderRoll([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the newest year open and earlier years as closed native details with exact counts', () => {
    const { container } = renderRoll(makeYears());
    expect(screen.getByRole('region', { name: 'The Roll' })).toBeInTheDocument();

    // Newest year is open outside any <details>.
    const northwind = screen.getByTestId('hof-inductee-300');
    expect(northwind.closest('details')).toBeNull();
    expect(within(northwind).getByRole('link', { name: 'Northwind' })).toHaveAttribute(
      'href',
      '/horses/300'
    );
    expect(northwind).toHaveTextContent('Thoroughbred · owned by rowan');
    expect(northwind).toHaveTextContent('Joined August 1, 2026');

    // Earlier years are native <details>, closed by default.
    const details = Array.from(container.querySelectorAll('details'));
    expect(details).toHaveLength(2);
    expect(details[0]).not.toHaveAttribute('open');
    expect(details[1]).not.toHaveAttribute('open');
    expect(details[0].querySelector('summary')).toHaveTextContent('2025 · 52 horses');
    expect(details[1].querySelector('summary')).toHaveTextContent('2024 · 1 horse');

    // No pictures on the engraved roll.
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.querySelectorAll('.hall-portrait')).toHaveLength(0);

    // Every horse carries its test id once.
    const allIds = screen.getAllByTestId(/^hof-inductee-/);
    expect(allIds).toHaveLength(55);
  });

  it('uses native details whose summaries are reached by Tab and toggle open', async () => {
    const user = userEvent.setup();
    const { container } = renderRoll(makeYears());

    const details2025 = container.querySelectorAll('details')[0];
    const summary2025 = details2025.firstElementChild as HTMLElement;
    const details2024 = container.querySelectorAll('details')[1];
    const summary2024 = details2024.firstElementChild as HTMLElement;

    expect(summary2025.tagName).toBe('SUMMARY');
    expect(summary2024.tagName).toBe('SUMMARY');

    // Tab moves from the last link of the open year directly onto the earlier year's summary.
    const lastOpenLink = screen.getByRole('link', { name: 'Cedar' });
    lastOpenLink.focus();
    await user.tab();
    expect(summary2025).toHaveFocus();

    // Native <summary> handles Enter/Space in real browsers; jsdom does not synthesize
    // that UA activation, so verify the key events stay unblocked (no preventDefault).
    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      cancelable: true,
      bubbles: true,
    });
    const spaceEvent = new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true });
    summary2025.dispatchEvent(enterEvent);
    summary2025.dispatchEvent(spaceEvent);
    expect(enterEvent.defaultPrevented).toBe(false);
    expect(spaceEvent.defaultPrevented).toBe(false);

    // Activation toggles open and closed (real browsers fire the same toggle for Enter/Space).
    await user.click(summary2025);
    expect(details2025).toHaveAttribute('open');
    await user.click(summary2025);
    expect(details2025).not.toHaveAttribute('open');

    await user.click(summary2024);
    expect(details2024).toHaveAttribute('open');
    expect(within(details2024).getByRole('link', { name: 'First Light' })).toHaveAttribute(
      'href',
      '/horses/100'
    );
    expect(within(details2024).getByTestId('hof-inductee-100')).toHaveTextContent(
      'Joined January 1, 2024'
    );
  });

  it('renders a crest only when the page supplies a match', () => {
    const years = makeYears();
    const { rerender } = renderRoll(years);
    expect(screen.queryByTestId(/^crest-/)).toBeNull();

    rerender(
      <MemoryRouter>
        <HallRoll
          years={years}
          crestFor={(horse) =>
            horse.ownerName === 'rowan' ? <span data-testid={`crest-${horse.horseId}`} /> : null
          }
        />
      </MemoryRouter>
    );
    expect(screen.getByTestId('crest-300')).toBeInTheDocument();
    expect(screen.queryByTestId('crest-299')).toBeNull();
  });
});
