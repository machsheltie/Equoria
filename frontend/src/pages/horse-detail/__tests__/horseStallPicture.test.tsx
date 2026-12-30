/**
 * The horse on the straw of Stacey's stall painting (Equoria-jta8l, Q-DESK-1250 A):
 * the horse's own transparent picture, its name on the brass plate, ponies and
 * foals smaller, and an empty stall when there is no picture to show.
 */
import React from 'react';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HorseStallPicture } from '../HorseStallPicture';

type Horse = React.ComponentProps<typeof HorseStallPicture>['horse'];
const day = 86_400_000;
const thunder: Horse = {
  name: 'Thunder',
  breed: 'American Saddlebred',
  imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
  dateOfBirth: new Date(Date.now() - 40 * day).toISOString(),
};
const show = (more: Partial<Horse> = {}) =>
  render(<HorseStallPicture horse={{ ...thunder, ...more }} />);
const scene = () => screen.getByTestId('horse-stall-scene');
const plate = () => screen.queryByTestId('horse-stall-plate');

describe('HorseStallPicture', () => {
  it("stands the horse's own picture on the straw, named once for a screen reader", () => {
    show();
    const pictures = screen.getAllByRole('img');
    expect(pictures).toHaveLength(1);
    expect(pictures[0]).toHaveAccessibleName('Thunder');
    expect(pictures[0]).toHaveAttribute('src', thunder.imageUrl);
    expect(screen.queryByTestId('horse-stall-note')).not.toBeInTheDocument();
  });

  it('letters the name on the brass plate as part of the painting', () => {
    show();
    expect(plate()).toHaveAttribute('data-name', 'Thunder');
    expect(plate()).toHaveAttribute('aria-hidden', 'true');
  });

  it('leaves the plate blank until the horse has a name', () => {
    show({ name: 'unnamed' });
    expect(plate()).not.toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'A horse who has not been named yet' })
    ).toBeInTheDocument();
  });

  it('stands a pony smaller, and a foal of any breed smaller still', () => {
    const { rerender } = show();
    expect(scene()).toHaveAttribute('data-size', 'horse');
    rerender(<HorseStallPicture horse={{ ...thunder, breed: 'Hackney Pony' }} />);
    expect(scene()).toHaveAttribute('data-size', 'pony');
    const dateOfBirth = new Date(Date.now() - 9 * day).toISOString();
    rerender(<HorseStallPicture horse={{ ...thunder, breed: 'Hackney Pony', dateOfBirth }} />);
    expect(scene()).toHaveAttribute('data-size', 'foal');
  });

  it("shows the breed's picture, and says so, while the horse's own color is unpainted", () => {
    show({ breed: 'Thoroughbred', imageUrl: undefined });
    expect(screen.getByRole('img', { name: 'Thunder' })).toHaveAttribute(
      'src',
      '/images/breeds/cutout/thoroughbred.webp'
    );
    expect(screen.getByTestId('horse-stall-note')).toHaveTextContent(
      "This picture stands in until this horse's own portrait is painted."
    );
  });

  it('keeps the stall empty, with the name still on the plate, for a breed with no painting', () => {
    show({ breed: 'Knabstrupper', imageUrl: undefined });
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'An empty horse stall at night' })).toBeInTheDocument();
    expect(screen.getByTestId('horse-stall-note')).toHaveTextContent(
      "This horse's portrait is still being painted."
    );
    expect(plate()).toHaveAttribute('data-name', 'Thunder');
  });

  it('never shows a broken picture: one that fails to load leaves the stall empty', () => {
    show();
    fireEvent.error(screen.getByRole('img', { name: 'Thunder' }));
    expect(screen.queryByRole('img', { name: 'Thunder' })).not.toBeInTheDocument();
    expect(scene().querySelector(`img[src="${thunder.imageUrl}"]`)).toBeNull();
    expect(screen.getByTestId('horse-stall-note')).toHaveTextContent(
      "This horse's picture did not load."
    );
  });

  it('asks for the painting as wide as the card shows it, on a phone and a computer', () => {
    show();
    const painting = scene().querySelector('img[srcset]');
    expect(painting).toHaveAttribute(
      'sizes',
      '(max-width: 767px) 134vw, (max-width: 1215px) calc(100vw - 66px), 1150px'
    );
  });

  it('only asks for pictures the game ships', () => {
    show();
    const asked = [...scene().querySelectorAll('img')].flatMap((img) => [
      img.getAttribute('src') ?? '',
      ...(img.getAttribute('srcset') ?? '').split(',').map((part) => part.trim().split(' ')[0]),
    ]);
    const files = [...new Set(asked.filter(Boolean))];
    expect(files).toHaveLength(4);
    for (const file of files) {
      expect(existsSync(path.resolve(process.cwd(), `public${file}`)), file).toBe(true);
    }
  });
});
