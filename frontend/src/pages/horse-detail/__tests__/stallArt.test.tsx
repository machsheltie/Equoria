/**
 * The one place that knows the stall's art files (Equoria-mz0at.3). Until a
 * painting is there the stall is drawn; every file named must be what it says.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StallPainting } from '../HorseStall';
import { stallArt, type StallArtPicture } from '../stallArt';
import { Rosette } from '../StallRosettes';

const drawnParts = '.horse-stall__window, .horse-stall__gate, .horse-stall__lantern';

const paintings = {
  wide: { src: '/images/test-wide.webp', width: 1600, height: 900 },
  tablet: { src: '/images/test-tablet.webp', width: 1200, height: 900 },
  phone: { src: '/images/test-phone.webp', width: 900, height: 1200 },
};

describe('StallPainting', () => {
  it('is one decorative picture, cut for each screen, with none of the drawn room', () => {
    const { container } = render(<StallPainting paintings={paintings} />);
    expect(container.querySelectorAll('picture')).toHaveLength(1);
    const [wide, tablet, ...rest] = container.querySelectorAll('source');
    expect(rest).toEqual([]);
    expect(wide).toHaveAttribute('media', '(min-width: 64rem)');
    expect(wide).toHaveAttribute('srcset', paintings.wide.src);
    expect(tablet).toHaveAttribute('media', '(min-width: 40rem)');
    expect(tablet).toHaveAttribute('srcset', paintings.tablet.src);
    expect(container.querySelector('img')).toHaveAttribute('src', paintings.phone.src);
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector(drawnParts)).toBeNull();
    expect(container.querySelector('.horse-stall__drawn')).toBeNull();
  });

  it('draws the room, and asks for no picture, until there is a painting', () => {
    const { container } = render(<StallPainting paintings={null} />);
    expect(container.querySelectorAll(drawnParts)).toHaveLength(3);
    expect(container.querySelector('img, picture, source')).toBeNull();
  });
});

describe('Rosette', () => {
  it('keeps the count as live text on a painted ribbon', () => {
    const art = { src: '/images/test-blue.webp', width: 120, height: 200 };
    const { container } = render(<Rosette color="blue" count={4} art={art} />);
    expect(container.querySelector('img')).toHaveAttribute('src', art.src);
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
    expect(container.querySelector('.stall-rosette__pleats')).toBeNull();
    expect(screen.getByTestId('stall-rosette-blue')).toHaveTextContent(/^4$/);
  });
});

describe('stallArt', () => {
  it('names only WebP files that are there, of the size it says, the paintings light', () => {
    const named = Object.entries(stallArt).flatMap(([set, pictures]) =>
      Object.values((pictures ?? {}) as Record<string, StallArtPicture>).map((art) => ({
        set,
        ...art,
      }))
    );
    for (const { set, src, width, height } of named) {
      const file = path.resolve(process.cwd(), 'public', src.slice(1));
      expect(existsSync(file), src).toBe(true);
      const bytes = readFileSync(file);
      expect(bytes.toString('latin1', 0, 4) + bytes.toString('latin1', 8, 12), src).toBe(
        'RIFFWEBP'
      );
      expect(webpSize(bytes), src).toEqual([width, height]);
      if (set === 'paintings') expect(statSync(file).size, src).toBeLessThanOrEqual(180 * 1024);
    }
  });

  it('reads the size of a plain and a transparent WebP', () => {
    const cutOut = readFileSync(
      path.resolve(process.cwd(), 'public/images/breeds/cutout/friesian.webp')
    );
    const scene = readFileSync(
      path.resolve(process.cwd(), 'public/images/stable/barn-with-rider.webp')
    );
    expect(webpSize(scene)).toEqual([853, 444]);
    expect(webpSize(cutOut).every((side) => side > 100)).toBe(true);
  });
});

/** Width and height of a WebP: plain, lossless, or with transparency. */
function webpSize(bytes: Buffer): [number, number] {
  const kind = bytes.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}
