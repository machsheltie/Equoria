/**
 * The Hall of Fame's archway (Equoria-r7nhc.2): the newest horse stands in it,
 * the words are on the slate sill under it and never on the painting, and it is
 * lit and in its place before anything has been read.
 */

import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import { ArchView, HallArchway } from '../HallArchway';
import { hallArt } from '../hallArt';

const moonflower: HallOfFameInductee = {
  horseId: 700,
  horseName: 'Moonflower',
  breedName: 'Friesian',
  ownerName: 'stacey',
  imageUrl: null,
  inductedAt: '2026-11-02T03:00:00.000Z',
};

const standInLine = "This picture stands in until this horse's own portrait is painted.";
const unpaintedLine = "This horse's portrait is still being painted.";
const failedLine = "This horse's picture did not load.";
const emptyLine = 'No one has earned the right to be in the Hall of Fame yet.';

const archway = (props: Partial<React.ComponentProps<typeof HallArchway>>) => (
  <MemoryRouter>
    <HallArchway reading={false} {...props} />
  </MemoryRouter>
);

const sceneIn = (container: HTMLElement) =>
  container.querySelector('.hall-archway__scene') as HTMLElement;
const sillIn = (container: HTMLElement) =>
  container.querySelector('.hall-archway__sill') as HTMLElement;
/** The horse's own picture; the valley behind it is a picture too. */
const horseIn = (container: HTMLElement) =>
  container.querySelector('.hall-portrait img') as HTMLImageElement | null;
const starIn = (container: HTMLElement) => container.querySelector('.hall-portrait svg');

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('HallArchway with the newest horse', () => {
  it('names the horse, its breed, its owner and the Eastern day it joined', () => {
    const { container } = render(archway({ newest: moonflower }));
    expect(screen.getByRole('region', { name: 'Hall of Fame Horses' })).toBeInTheDocument();
    const sill = sillIn(container);
    expect(within(sill).getByText('Newest to join')).toBeInTheDocument();
    expect(within(sill).getByRole('heading', { name: 'Moonflower' })).toBeInTheDocument();
    expect(sill).toHaveTextContent('Friesian · owned by stacey');
    // 3:00 in the morning on November 2 by London time is still November 1 in the game.
    expect(sill).toHaveTextContent('Joined November 1, 2026');
  });

  // A machine set to Eastern time would hide a date read in the machine's own zone.
  it.each(['UTC', 'Asia/Tokyo', 'Pacific/Honolulu'])(
    'gives the Eastern day on a machine set to %s',
    async (zone) => {
      vi.stubEnv('TZ', zone);
      vi.resetModules();
      const { joinedLine } = await import('../hallWords');
      expect(joinedLine('2026-11-02T03:00:00.000Z')).toBe('Joined November 1, 2026');
      expect(joinedLine('2026-11-02T06:00:00.000Z')).toBe('Joined November 2, 2026');
    }
  );

  it('has one link, the name, to the horse as it is today', () => {
    render(archway({ newest: moonflower }));
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Moonflower' })).toHaveAttribute('href', '/horses/700');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('puts the crest it is given beside the owner', () => {
    const { container } = render(
      archway({ newest: moonflower, crest: <span data-testid="crest" /> })
    );
    expect(sillIn(container)).toContainElement(screen.getByTestId('crest'));
  });

  it('leaves out a breed or an owner it does not know', () => {
    const { container, rerender } = render(
      archway({ newest: { ...moonflower, breedName: null, ownerName: null } })
    );
    expect(sillIn(container)).not.toHaveTextContent('·');
    expect(sillIn(container)).not.toHaveTextContent('owned by');
    rerender(archway({ newest: { ...moonflower, breedName: null } }));
    expect(sillIn(container)).toHaveTextContent('owned by stacey');
    expect(sillIn(container)).not.toHaveTextContent('·');
  });

  it('says on the sill, not on the painting, that the breed picture stands in', () => {
    const { container } = render(archway({ newest: moonflower }));
    expect(horseIn(container)).toHaveAttribute('src', '/images/breeds/cutout/friesian.webp');
    expect(horseIn(container)).toHaveAttribute('alt', '');
    expect(horseIn(container)).not.toHaveAttribute('loading', 'lazy');
    expect(sillIn(container)).toContainElement(screen.getByText(standInLine));
    expect(sceneIn(container)).toHaveTextContent(/^$/);
  });

  it("says nothing about a horse's own portrait", () => {
    const { container } = render(
      archway({
        newest: {
          ...moonflower,
          breedName: 'American Saddlebred',
          imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
        },
      })
    );
    expect(horseIn(container)).toHaveAttribute(
      'src',
      '/images/breeds/american_saddlebred/goldenbay.webp'
    );
    expect(sillIn(container)).not.toHaveTextContent(/portrait|picture/);
  });

  it('shows the star for an unpainted breed, its line on the sill and not on the painting', () => {
    const { container } = render(archway({ newest: { ...moonflower, breedName: 'Shire' } }));
    expect(horseIn(container)).toBeNull();
    expect(starIn(container)).toBeInTheDocument();
    expect(sillIn(container)).toContainElement(screen.getByText(unpaintedLine));
    expect(sceneIn(container)).toHaveTextContent(/^$/);
  });

  it('shows the star when the picture fails, and the next horse shows its own', () => {
    const { container, rerender } = render(archway({ newest: moonflower }));
    fireEvent.error(horseIn(container) as HTMLImageElement);
    expect(horseIn(container)).toBeNull();
    expect(starIn(container)).toBeInTheDocument();
    expect(sillIn(container)).toContainElement(screen.getByText(failedLine));

    rerender(archway({ newest: { ...moonflower, horseId: 701, breedName: 'Arabian' } }));
    expect(horseIn(container)).toHaveAttribute('src', '/images/breeds/cutout/arabian.webp');
    expect(starIn(container)).toBeNull();
    expect(screen.queryByText(failedLine)).toBeNull();
  });
});

describe('HallArchway with no horse', () => {
  it("says today's sentence when no one has joined yet", () => {
    const { container } = render(archway({ newest: null }));
    expect(screen.getByRole('heading', { name: 'Hall of Fame Horses' })).toBeInTheDocument();
    expect(sillIn(container)).toContainElement(screen.getByText(emptyLine));
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('Newest to join')).toBeNull();
    expect(container.querySelector('.hall-portrait')).toBeNull();
    expect(sceneIn(container)).toHaveTextContent(/^$/);
  });

  it('is lit, empty and silent while the Hall is being read', () => {
    const { container } = render(archway({ reading: true }));
    expect(screen.getByRole('heading', { name: 'Hall of Fame Horses' })).toBeInTheDocument();
    expect(container.querySelector('.hall-archway__light')).toBeInTheDocument();
    expect(sillIn(container)).toHaveTextContent(/^$/);
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.querySelector('.hall-portrait')).toBeNull();
  });

  it('keeps the same light and view when the horse arrives, so neither starts again', () => {
    const { container, rerender } = render(archway({ reading: true }));
    const light = container.querySelector('.hall-archway__light');
    const view = sceneIn(container).querySelector('img');
    rerender(archway({ newest: moonflower }));
    expect(container.querySelector('.hall-archway__light')).toBe(light);
    expect(sceneIn(container).querySelector('img')).toBe(view);
  });
});

describe('ArchView', () => {
  it('draws the arch over the valley until the arch is painted', () => {
    const { container } = render(<ArchView painting={null} />);
    expect(container.querySelector('.hall-archway__drawn img')).toHaveAttribute(
      'src',
      hallArt.valley.src
    );
    expect(container.querySelector('source')).toBeNull();
  });

  it('is one decorative picture, cut for each screen, once it is painted', () => {
    const wide = { src: '/images/test-wide.webp', width: 1600, height: 1200 };
    const phone = { src: '/images/test-phone.webp', width: 900, height: 1200 };
    const { container } = render(<ArchView painting={{ wide, phone }} />);
    expect(container.querySelector('.hall-archway__drawn')).toBeNull();
    expect(container.querySelector('source')).toHaveAttribute('srcset', wide.src);
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.querySelector('img')).toHaveAttribute('src', phone.src);
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
  });
});
