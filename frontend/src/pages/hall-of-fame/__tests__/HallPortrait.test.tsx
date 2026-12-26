/**
 * The horse picture used all over the Hall of Fame (Equoria-r7nhc.2): the
 * horse, or a gilt star when there is no picture. It never holds words, because
 * it stands on a painting; the parent says what the player should know.
 */

import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useHorseStallPicture } from '@/hooks/useHorseStallPicture';
import { HallPortrait } from '../HallPortrait';

interface ProbeProps {
  breed?: string;
  imageUrl?: string | null;
  lazy?: boolean;
}

/** The portrait with the real picture hook, as each parent uses it. */
function Probe({ breed = 'Friesian', imageUrl = null, lazy }: ProbeProps) {
  return <HallPortrait picture={useHorseStallPicture(imageUrl, breed)} lazy={lazy} />;
}

const imgIn = (container: HTMLElement) => container.querySelector('img');
const starIn = (container: HTMLElement) => container.querySelector('svg');

describe('HallPortrait', () => {
  it('shows the breed picture with empty alt text, because the name stands beside it', () => {
    const { container } = render(<Probe />);
    expect(imgIn(container)).toHaveAttribute('src', '/images/breeds/cutout/friesian.webp');
    expect(imgIn(container)).toHaveAttribute('alt', '');
    expect(starIn(container)).toBeNull();
    expect(container).toHaveTextContent(/^$/);
  });

  it("shows the horse's own coat when it is painted", () => {
    const { container } = render(
      <Probe
        breed="American Saddlebred"
        imageUrl="/images/breeds/american_saddlebred/goldenbay.webp"
      />
    );
    expect(imgIn(container)).toHaveAttribute(
      'src',
      '/images/breeds/american_saddlebred/goldenbay.webp'
    );
  });

  it('shows the star, without words, for a breed that is not painted yet', () => {
    const { container } = render(<Probe breed="Shire" />);
    expect(imgIn(container)).toBeNull();
    expect(starIn(container)).toHaveAttribute('aria-hidden', 'true');
    expect(container).toHaveTextContent(/^$/);
  });

  it('turns to the star when a picture fails, and the next horse starts clean', () => {
    const { container, rerender } = render(<Probe breed="Friesian" />);
    fireEvent.error(imgIn(container) as HTMLImageElement);
    expect(imgIn(container)).toBeNull();
    expect(starIn(container)).toBeInTheDocument();

    rerender(<Probe breed="Arabian" />);
    expect(imgIn(container)).toHaveAttribute('src', '/images/breeds/cutout/arabian.webp');
    expect(starIn(container)).toBeNull();
  });

  it('waits to load only where it is asked to', () => {
    const { container, rerender } = render(<Probe />);
    expect(imgIn(container)).not.toHaveAttribute('loading', 'lazy');
    rerender(<Probe lazy />);
    expect(imgIn(container)).toHaveAttribute('loading', 'lazy');
  });
});
