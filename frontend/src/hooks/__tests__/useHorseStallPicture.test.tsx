/**
 * Which picture stands in the stall and what the player is told about it
 * (Equoria-mz0at.12). Rulings: a breed that is painted, but not in this horse's
 * color, shows the breed's picture with a line saying it stands in (Q-DESK-1051
 * A); a breed that is not painted leaves the stall empty (Q-DESK-984 C).
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises these changes: one transparent picture per color.
 * Old contract: goldenbay1.webp was on white and its cut-out stood in the stall; an Adaev without a picture had
 * an empty stall. New: goldenbay.webp stands there itself, and the breeds painted in every color have a breed picture.
 */

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useHorseStallPicture } from '../useHorseStallPicture';

const ownPortrait = '/images/breeds/american_saddlebred/goldenbay.webp';
const saddlebredCutOut = '/images/breeds/cutout/american_saddlebred.webp';
const standInNote = "This picture stands in until this horse's own portrait is painted.";
const notPaintedNote = "This horse's portrait is still being painted.";

function stallPicture(imageUrl: string | null, breed: string | null) {
  return renderHook(({ url, name }) => useHorseStallPicture(url, name), {
    initialProps: { url: imageUrl, name: breed },
  });
}

describe('useHorseStallPicture', () => {
  it("shows a horse's own portrait and says nothing about it", () => {
    const { result } = stallPicture(ownPortrait, 'American Saddlebred');
    expect(result.current).toMatchObject({ src: ownPortrait, state: 'ownPortrait', note: null });
  });

  it.each([null, '/images/samplehorse.JPG', '/uploads/horse-42.png'])(
    "shows the breed's picture, and says it stands in, when the horse has none of its own (%j)",
    (imageUrl) => {
      const { result } = stallPicture(imageUrl, 'American Saddlebred');
      expect(result.current).toMatchObject({
        src: saddlebredCutOut,
        state: 'breedPicture',
        note: standInNote,
      });
    }
  );

  it.each([
    'Shire',
    'New Altai',
    'Hackney Horse',
    'Anglo-Arabian',
    'Friesian Sporthorse',
    '',
    null,
  ])('leaves the stall empty for a breed with no painting, never another breed (%j)', (breed) => {
    const { result } = stallPicture('/images/samplehorse.JPG', breed);
    expect(result.current).toMatchObject({ src: null, state: 'none', note: notPaintedNote });
  });

  it.each([
    ['Adaev', '/images/breeds/adaev/standardbay.webp'],
    ['Akhal-Teke', '/images/breeds/akhal-teke/standardbay.webp'],
    ['hackney pony', '/images/breeds/hackneyPony/standardbay.webp'],
  ])("shows a %s with no picture of its own the breed's, and says it stands in", (breed, src) => {
    const { result } = stallPicture(null, breed);
    expect(result.current).toMatchObject({ src, state: 'breedPicture', note: standInNote });
  });

  it.each([
    [ownPortrait, 'American Saddlebred'],
    [null, 'Friesian'],
  ])('empties the stall and says so when the picture will not load (%j)', (imageUrl, breed) => {
    const { result } = stallPicture(imageUrl, breed);
    act(() => result.current.onError());
    expect(result.current).toMatchObject({
      src: null,
      state: 'failed',
      note: "This horse's picture did not load.",
    });
    // Nothing is left to fail, so a late second error changes nothing.
    act(() => result.current.onError());
    expect(result.current.state).toBe('failed');
  });

  it("does not carry one horse's failure to the next", () => {
    const { result, rerender } = stallPicture(ownPortrait, 'American Saddlebred');
    act(() => result.current.onError());
    rerender({ url: null, name: 'Friesian' });
    expect(result.current).toMatchObject({
      src: '/images/breeds/cutout/friesian.webp',
      state: 'breedPicture',
    });
  });
});
