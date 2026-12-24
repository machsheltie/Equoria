/**
 * The stall (Equoria-mz0at.12): room and horse are separate, layers over the
 * horse share its box, the order is the one a keyboard and a screen reader
 * follow, and an empty stall is still a stall.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useHorseStallPicture } from '@/hooks/useHorseStallPicture';
import { HorseStall, StallPictureNote } from '../HorseStall';

const backLink = { to: '/stable', label: 'Back to Horse List' };
const cutOut = '/images/breeds/cutout/friesian.webp';

type StallProps = React.ComponentProps<typeof HorseStall>;

interface StallProbeProps extends Partial<StallProps> {
  name?: string;
  unnamed?: boolean;
  young?: boolean;
  breed?: string;
  imageUrl?: string;
}

/** The stall as the page puts it together, with the real picture hook. */
function StallProbe({
  name = 'Moonflower',
  unnamed = false,
  young = false,
  breed = 'Friesian',
  imageUrl,
  ...props
}: StallProbeProps) {
  const picture = useHorseStallPicture(imageUrl, breed);
  return (
    <MemoryRouter>
      <HorseStall
        horse={{ name, unnamed, young, picture, noteId: 'note' }}
        backLink={backLink}
        {...props}
      />
      {/* An empty stall says it itself, where the horse would stand. */}
      {picture.src && <StallPictureNote id="note" picture={picture} />}
    </MemoryRouter>
  );
}

const stallOf = (container: HTMLElement) => container.querySelector('.horse-stall') as HTMLElement;

describe('HorseStall', () => {
  it('keeps the room and the horse apart, and only the horse is announced', () => {
    const { container } = render(<StallProbe />);
    const horse = screen.getByRole('img', { name: 'Moonflower' });
    expect(horse).toHaveAttribute('src', cutOut);
    const painting = container.querySelector('.horse-stall__painting') as HTMLElement;
    expect(painting).toHaveAttribute('aria-hidden', 'true');
    expect(painting).not.toContainElement(horse);
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it("ties the line about a stand-in to the horse's picture", () => {
    render(<StallProbe />);
    expect(screen.getByRole('img')).toHaveAccessibleDescription(
      "This picture stands in until this horse's own portrait is painted."
    );
  });

  it("says nothing about a horse's own portrait", () => {
    render(
      <StallProbe
        breed="American Saddlebred"
        imageUrl="/images/breeds/american_saddlebred/goldenbay.webp"
      />
    );
    expect(screen.queryByTestId('stall-picture-note')).toBeNull();
    expect(screen.getByRole('img')).not.toHaveAttribute('aria-describedby');
  });

  it('puts a layer in the same box as the horse, after it', () => {
    render(
      <StallProbe horseLayers={<div className="horse-stall__layer" data-testid="tack-overlay" />} />
    );
    const horse = screen.getByRole('img');
    const overlay = screen.getByTestId('tack-overlay');
    expect(overlay.parentElement).toBe(horse.parentElement);
    expect(horse.nextElementSibling).toBe(overlay);
  });

  it('empties the stall when the picture will not load, layers and all', () => {
    const { container } = render(
      <StallProbe horseLayers={<div data-testid="tack-overlay" />} door={<p>Plate</p>} />
    );
    fireEvent.error(screen.getByRole('img'));
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByTestId('tack-overlay')).toBeNull();
    expect(screen.getByTestId('stall-picture-note')).toHaveTextContent(
      "This horse's picture did not load."
    );
    expect(screen.getByText('Plate')).toBeInTheDocument();
  });

  it('stands empty for a breed with no painting, and while there is no horse at all', () => {
    const { container, unmount } = render(<StallProbe breed="Shire" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('stall-picture-note')).toHaveTextContent(
      "This horse's portrait is still being painted."
    );
    unmount();

    const empty = render(<StallProbe horse={null} />);
    expect(empty.container.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Horse List' })).toHaveAttribute(
      'href',
      '/stable'
    );
  });

  it('says why it is empty where the horse would stand', () => {
    const { container } = render(<StallProbe breed="Shire" />);
    expect(container.querySelector('.horse-stall__scene')).toContainElement(
      screen.getByTestId('stall-picture-note')
    );
  });

  it('reads back link, horse, rosettes, door, buttons, in that order', () => {
    const { container } = render(
      <StallProbe
        rosettes={<i data-part="rosettes" />}
        door={<i data-part="door" />}
        actions={<i data-part="actions" />}
      />
    );
    const parts = [...stallOf(container).querySelectorAll('a, img, [data-part]')].map(
      (part) => part.getAttribute('data-part') ?? part.tagName
    );
    expect(parts).toEqual(['A', 'IMG', 'rosettes', 'door', 'actions']);
  });

  it('leaves no empty wrapper for a door or buttons that are not there', () => {
    const { container } = render(<StallProbe />);
    expect(container.querySelector('.horse-stall__actions')).toBeNull();
    expect(container.querySelector('.horse-stall__door')).toBeNull();
  });

  it('stands a foal smaller, and names an unnamed one for a screen reader', () => {
    const { container } = render(<StallProbe name="unnamed" unnamed young />);
    expect(container.querySelector('.horse-stall__horse--young')).not.toBeNull();
    expect(screen.getByRole('img')).toHaveAccessibleName('A horse who has not been named yet');
  });

  it('sends the return state along when the back link is followed', () => {
    function Landing() {
      return <p>{JSON.stringify(useLocation().state)}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/horses/1']}>
        <Routes>
          <Route
            path="/horses/1"
            element={
              <HorseStall horse={null} backLink={{ ...backLink, state: { rosterPlace: 'kept' } }} />
            }
          />
          <Route path="/stable" element={<Landing />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('link', { name: 'Back to Horse List' }));
    expect(screen.getByText('{"rosterPlace":"kept"}')).toBeInTheDocument();
  });
});
