/**
 * The Hall of Fame picture wall (Equoria-r7nhc.3): up to eight horses hanging
 * lazily from the gilt rail. Each horse owns its own picture hook state, and
 * portrait notes stand under the name, never inside the frame.
 */

import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import { HallWall } from '../HallWall';

const standInLine = "This picture stands in until this horse's own portrait is painted.";
const unpaintedLine = "This horse's portrait is still being painted.";
const failedLine = "This horse's picture did not load.";

const horses: HallOfFameInductee[] = [
  {
    horseId: 10,
    horseName: 'Evening Star',
    breedName: 'American Saddlebred',
    ownerName: 'rowan',
    imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
    inductedAt: '2026-10-25T16:00:00.000Z',
  },
  {
    horseId: 9,
    horseName: 'Tamsin',
    breedName: 'Friesian',
    ownerName: 'june',
    imageUrl: null,
    inductedAt: '2026-10-18T16:00:00.000Z',
  },
  {
    horseId: 8,
    horseName: 'Bramble',
    breedName: 'Shire',
    ownerName: 'stacey',
    imageUrl: null,
    inductedAt: '2026-10-11T16:00:00.000Z',
  },
];

function renderWall(
  list: readonly HallOfFameInductee[],
  crestFor?: React.ComponentProps<typeof HallWall>['crestFor']
) {
  return render(
    <MemoryRouter>
      <HallWall horses={list} crestFor={crestFor} />
    </MemoryRouter>
  );
}

describe('HallWall', () => {
  it('renders nothing when there are no wall horses', () => {
    const { container } = renderWall([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each horse once in order with its link, details and Eastern joined date', () => {
    renderWall(horses);
    expect(screen.getByRole('region', { name: 'Along the Wall' })).toBeInTheDocument();

    const entries = screen.getAllByTestId(/^hof-inductee-/);
    expect(entries.map((el) => el.getAttribute('data-testid'))).toEqual([
      'hof-inductee-10',
      'hof-inductee-9',
      'hof-inductee-8',
    ]);

    const first = within(entries[0]);
    expect(first.getByRole('link', { name: 'Evening Star' })).toHaveAttribute('href', '/horses/10');
    expect(entries[0]).toHaveTextContent('American Saddlebred · owned by rowan');
    expect(entries[0]).toHaveTextContent('Joined October 25, 2026');
  });

  it('loads wall pictures lazily with empty alt text', () => {
    const { container } = renderWall(horses);
    const imgs = Array.from(container.querySelectorAll('.hall-portrait img'));
    expect(imgs).toHaveLength(2);
    for (const img of imgs) {
      expect(img).toHaveAttribute('loading', 'lazy');
      expect(img).toHaveAttribute('alt', '');
    }
    expect(imgs[0]).toHaveAttribute('src', '/images/breeds/american_saddlebred/goldenbay.webp');
    expect(imgs[1]).toHaveAttribute('src', '/images/breeds/cutout/friesian.webp');
  });

  it('keeps the star inside the frame and portrait notes outside the frame, under the name', () => {
    renderWall(horses);

    const standIn = screen.getByTestId('hof-inductee-9');
    const standInFrame = standIn.querySelector('.hall-wall__frame') as HTMLElement;
    expect(standInFrame).toHaveTextContent(/^$/);
    expect(standIn).toContainElement(screen.getByText(standInLine));
    expect(standInFrame).not.toContainElement(screen.getByText(standInLine));

    const unpainted = screen.getByTestId('hof-inductee-8');
    const unpaintedFrame = unpainted.querySelector('.hall-wall__frame') as HTMLElement;
    expect(unpaintedFrame.querySelector('img')).toBeNull();
    expect(unpaintedFrame.querySelector('svg')).toBeInTheDocument();
    expect(unpaintedFrame).toHaveTextContent(/^$/);
    expect(unpainted).toContainElement(screen.getByText(unpaintedLine));
    expect(unpaintedFrame).not.toContainElement(screen.getByText(unpaintedLine));

    // Own painted portrait has no extra line.
    const own = screen.getByTestId('hof-inductee-10');
    expect(own).not.toHaveTextContent(/portrait|picture/i);
  });

  it('handles a failed picture per horse without affecting its neighbors', () => {
    renderWall(horses);

    const tamsin = screen.getByTestId('hof-inductee-9');
    const tamsinImg = tamsin.querySelector('.hall-portrait img') as HTMLImageElement;
    fireEvent.error(tamsinImg);

    expect(tamsin.querySelector('.hall-portrait img')).toBeNull();
    expect(tamsin.querySelector('.hall-portrait svg')).toBeInTheDocument();
    expect(within(tamsin).getByText(failedLine)).toBeInTheDocument();

    // Neighbor stays intact.
    const eveningStar = screen.getByTestId('hof-inductee-10');
    expect(eveningStar.querySelector('.hall-portrait img')).toHaveAttribute(
      'src',
      '/images/breeds/american_saddlebred/goldenbay.webp'
    );
    expect(eveningStar).not.toHaveTextContent(failedLine);
  });

  it('shows no crest unless the page supplies a match for that horse', () => {
    const { rerender } = renderWall(horses);
    expect(screen.queryByTestId(/^crest-/)).toBeNull();

    rerender(
      <MemoryRouter>
        <HallWall
          horses={horses}
          crestFor={(horse) =>
            horse.ownerName === 'rowan' ? <span data-testid={`crest-${horse.horseId}`} /> : null
          }
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('crest-10')).toBeInTheDocument();
    expect(screen.queryByTestId('crest-9')).toBeNull();
    expect(screen.queryByTestId('crest-8')).toBeNull();
    expect(screen.getByTestId('hof-inductee-10')).toContainElement(screen.getByTestId('crest-10'));
  });
});
