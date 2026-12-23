/**
 * One horse picture for every small frame (Equoria-3tg70): the frame has the
 * paintings' own shape, so the whole horse shows, nose included. jsdom cannot
 * see cropping, so the stylesheet's rules are read as text here; the bead's
 * screenshots are the proof on screen.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HorsePicture } from '../HorsePicture';

const painting = '/images/breeds/morgan/bloodbay.webp';
const css = readFileSync(path.resolve(__dirname, '../horsePicture.css'), 'utf8');
const tokens = readFileSync(path.resolve(__dirname, '../../../styles/tokens.css'), 'utf8');

describe('HorsePicture (Equoria-3tg70)', () => {
  it("shows the horse's own painting in a frame of the named size", () => {
    render(<HorsePicture imageUrl={painting} breed="Morgan" alt="Hollow Lantern" size="card" />);
    const picture = screen.getByRole('img', { name: 'Hollow Lantern' });
    expect(picture).toHaveAttribute('src', painting);
    expect(picture.parentElement).toHaveClass('horse-picture', 'horse-picture--card');
  });

  it("shows the breed's picture when the horse has none of its own", () => {
    render(<HorsePicture imageUrl={null} breed={{ name: 'Morgan' }} alt="Hollow Lantern" />);
    expect(screen.getByRole('img')).toHaveAttribute('src', '/images/breeds/morgan.webp');
  });

  it('gives a horse with no background a wall to stand against, and a painted scene none', () => {
    const { container, rerender } = render(
      <HorsePicture imageUrl={painting} breed="Morgan" alt="" />
    );
    expect(container.querySelector('.horse-picture')).toHaveClass('horse-picture--standing');
    // The breed's own transparent picture too.
    rerender(<HorsePicture imageUrl={null} breed="Hackney Pony" alt="" />);
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/images/breeds/hackneyPony/standardbay.webp'
    );
    expect(container.querySelector('.horse-picture')).toHaveClass('horse-picture--standing');
    rerender(<HorsePicture imageUrl={null} breed="Morgan" alt="" />);
    expect(container.querySelector('.horse-picture')).not.toHaveClass('horse-picture--standing');
    const wall = /\.horse-picture--standing \{[^}]*var\(--horse-picture-wall\)/;
    expect(css).toMatch(wall);
    expect(tokens).toMatch(/--horse-picture-wall:/);
  });

  it('stays out of the way of a screen reader when the name is beside it', () => {
    render(<HorsePicture imageUrl={painting} breed="Morgan" alt="" size="row" />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('falls back to the placeholder once when the picture cannot load', () => {
    render(<HorsePicture imageUrl={painting} breed="Morgan" alt="Hollow Lantern" />);
    const picture = screen.getByRole('img') as HTMLImageElement;
    fireEvent.error(picture);
    expect(picture).toHaveAttribute('src', '/images/horse-placeholder.png');
    // The placeholder failing too must not ask for it again and again.
    picture.src = '/images/horse-placeholder.png?seen';
    fireEvent.error(picture);
    expect(picture).toHaveAttribute('src', '/images/horse-placeholder.png?seen');
  });

  it("keeps the paintings' 4:3 shape and never crops, squashes or rounds to a circle", () => {
    expect(css).toMatch(/aspect-ratio:\s*4 \/ 3/);
    expect(css).toMatch(/object-fit:\s*contain/);
    expect(css).not.toMatch(/object-fit:\s*(cover|fill)|border-radius:\s*(50%|9999px)/);
  });
});
