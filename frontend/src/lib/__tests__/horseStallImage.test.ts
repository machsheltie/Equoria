/**
 * The stall picture chooser (Equoria-mz0at.1), checked against the real picture
 * files: every painted portrait has a transparent cut-out, and every form a
 * stored imageUrl can take leads to a cut-out that exists or to the stand-in.
 * It also looks inside each cut-out: the horse is whole and nothing else is left.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getHorseImage } from '../breed-images';
import { getHorseStallImage, getStallStandIn, stallStandIns } from '../horseStallImage';
import approvedShapes from './horseCutOutShapes.json';
import { readWebpAlpha, type AlphaPicture } from './webpAlpha';

const publicFolder = join(process.cwd(), 'public');
const breeds = '/images/breeds';
const saddlebreds = `${breeds}/american_saddlebred`;

const pictures = (folder: string, endings: RegExp) =>
  readdirSync(join(publicFolder, folder)).filter((file) => endings.test(file));
const withoutEnding = (file: string) => file.replace(/\.[a-z]+$/, '');

const coatPortraits = pictures(saddlebreds, /\.webp$/);
const breedPictures = pictures(breeds, /\.(webp|png|jpg)$/);

/** True when a WebP file carries an alpha channel (VP8X header, alpha flag). */
function isTransparentWebp(url: string): boolean {
  const bytes = readFileSync(join(publicFolder, url));
  return bytes.toString('latin1', 12, 16) === 'VP8X' && (bytes[20] & 0x10) !== 0;
}

describe('cut-outs on disk', () => {
  it('covers all 94 Saddlebred portraits and all 9 breed pictures', () => {
    expect(coatPortraits).toHaveLength(94);
    expect(breedPictures).toHaveLength(9);
    expect(pictures(`${saddlebreds}/cutout`, /./).sort()).toEqual([...coatPortraits].sort());
    expect(pictures(`${breeds}/cutout`, /./).sort()).toEqual(
      breedPictures.map((file) => `${withoutEnding(file)}.webp`).sort()
    );
  });

  it.each([
    ...coatPortraits.map((file) => [`${saddlebreds}/${file}`, `${saddlebreds}/cutout/${file}`]),
    ...breedPictures.map((file) => [
      `${breeds}/${file}`,
      `${breeds}/cutout/${withoutEnding(file)}.webp`,
    ]),
  ])('%s has its own transparent cut-out', (portrait, cutOut) => {
    expect(getHorseStallImage(portrait, 'American Saddlebred')).toEqual({
      kind: 'cutOut',
      src: cutOut,
    });
    expect(isTransparentWebp(cutOut)).toBe(true);
  });
});

/** A pixel counts as horse when it is more than 30% solid. */
const isHorse = (value: number) => value > 76;

/** How many horse pixels lie in each tenth of the picture, from ears to hooves. */
function measureShape({ width, height, alpha }: AlphaPicture): number[] {
  const tenths = new Array<number>(10).fill(0);
  alpha.forEach((value, i) => {
    if (isHorse(value)) tenths[Math.floor((Math.floor(i / width) * 10) / height)]++;
  });
  return tenths;
}

/** Clear pixels between the horse and each edge of the picture. */
function measureMargins({ width, height, alpha }: AlphaPicture) {
  const found = { top: height, bottom: height, left: width, right: width };
  alpha.forEach((value, i) => {
    if (!isHorse(value)) return;
    const x = i % width;
    const y = Math.floor(i / width);
    found.top = Math.min(found.top, y);
    found.bottom = Math.min(found.bottom, height - 1 - y);
    found.left = Math.min(found.left, x);
    found.right = Math.min(found.right, width - 1 - x);
  });
  return found;
}

/** Groups of touching pixels: every pixel `belongs` says yes to, split into its separate pieces. */
function findPieces(
  { width, height }: AlphaPicture,
  belongs: (at: number) => boolean,
  cornersTouch: boolean
): number[][] {
  const seen = new Uint8Array(width * height);
  const pieces: number[][] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !belongs(start)) continue;
    const piece = [start];
    seen[start] = 1;
    for (let done = 0; done < piece.length; done++) {
      const x = piece[done] % width;
      const y = Math.floor(piece[done] / width);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (seen[next] || !belongs(next)) continue;
          if (!cornersTouch && nx !== x && ny !== y) continue;
          seen[next] = 1;
          piece.push(next);
        }
      }
    }
    pieces.push(piece);
  }
  return pieces;
}

const total = (sizes: number[]) => sizes.reduce((sum, size) => sum + size, 0);

/** Horse pixels that do not touch the horse itself: bits of ground or paper. */
function countLoosePixels(picture: AlphaPicture): number {
  const sizes = findPieces(picture, (at) => isHorse(picture.alpha[at]), true).map((p) => p.length);
  return total(sizes) - Math.max(0, ...sizes);
}

/**
 * See-through pixels shut in by horse on all sides, in the front of a Saddlebred
 * above the knees. The paintings have no gap there: the tail and the legs, which
 * do have gaps, are left out.
 */
function countHolesInFront(picture: AlphaPicture): number {
  const { width, height, alpha } = picture;
  const holes = findPieces(picture, (at) => !isHorse(alpha[at]), false).slice(1); // the first is the surroundings
  const inFront = (at: number) => at % width > width * 0.36 && at < width * height * 0.7;
  return total(holes.map((hole) => hole.filter(inFront).length));
}

/**
 * Bites out of the ears, in pixels, largest first: narrow see-through places that
 * a round brush 9 pixels wide cannot reach from outside, holes included.
 */
function measureEarBites(picture: AlphaPicture): number[] {
  const { width, height, alpha } = picture;
  const ears = Math.floor(height * 0.07);
  const brush: number[][] = [];
  for (let y = -4; y <= 4; y++)
    for (let x = -4; x <= 4; x++) if (x * x + y * y <= 20) brush.push([x, y]);
  const horseAt = (x: number, y: number) =>
    x >= 0 && x < width && y >= 0 && isHorse(alpha[y * width + x]);
  const reached = new Uint8Array(width * height);
  for (let y = -4; y < ears + 4; y++) {
    for (let x = -4; x < width + 4; x++) {
      if (brush.some(([bx, by]) => horseAt(x + bx, y + by))) continue;
      for (const [bx, by] of brush) {
        if (x + bx >= 0 && x + bx < width && y + by >= 0) reached[(y + by) * width + x + bx] = 1;
      }
    }
  }
  const missed = (at: number) => at < ears * width && !reached[at] && !isHorse(alpha[at]);
  return findPieces(picture, missed, true)
    .map((piece) => piece.length)
    .sort((a, b) => b - a);
}

/**
 * horseCutOutShapes.json holds the measured shape of the cut-outs that were
 * compared with their paintings by eye. A hoof, a leg or a strand of tail that
 * goes missing changes its tenth by more than the slack. When a picture is
 * redone on purpose, compare it with its painting again, then update its line.
 */
describe('every cut-out holds the whole horse and nothing else', () => {
  const slack = 25;
  const shapes: Record<string, number[]> = approvedShapes;

  it('has an approved shape for each cut-out and no others', () => {
    const files = [
      ...pictures(`${saddlebreds}/cutout`, /./).map((file) => `american_saddlebred/cutout/${file}`),
      ...pictures(`${breeds}/cutout`, /./).map((file) => `cutout/${file}`),
    ];
    expect(Object.keys(shapes).sort()).toEqual(files.sort());
  });

  it.each(Object.entries(shapes))('%s', (file, approved) => {
    const picture = readWebpAlpha(readFileSync(join(publicFolder, breeds, file)));
    const changed = measureShape(picture).map((pixels, tenth) => pixels - approved[tenth]);
    expect(changed.filter((difference) => Math.abs(difference) > slack)).toEqual([]);
    expect(measureMargins(picture)).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });
    expect(countLoosePixels(picture)).toBeLessThan(20);
  });
});

/**
 * The approved shapes above were measured from the cut-outs, so they cannot see
 * damage that was already there. This rule does not depend on them: all 94
 * Saddlebreds are painted in one pose, with solid ears, head, neck and body.
 * White ears once lost the fur inside their outline (14 to 17 pixels a bite);
 * whole ones show no more than 8, plus the real notch between the two ears.
 */
describe('no Saddlebred has a hole in its front half or a bite out of its ears', () => {
  const limit = 12;

  it.each(coatPortraits)('%s', (file) => {
    const picture = readWebpAlpha(
      readFileSync(join(publicFolder, `${saddlebreds}/cutout/${file}`))
    );
    expect.soft(countHolesInFront(picture)).toBeLessThan(limit);
    const [notchBetweenEars, largestBite = 0] = measureEarBites(picture);
    expect.soft(notchBetweenEars).toBeGreaterThan(20);
    expect.soft(largestBite).toBeLessThan(limit);
  });
});

describe('getHorseStallImage: every stored form', () => {
  const blackCutOut = { kind: 'cutOut', src: `${saddlebreds}/cutout/nonfadingblack1.webp` };

  it.each([
    `${saddlebreds}/nonfadingblack1.webp`,
    `${saddlebreds}/nonfadingblack1.png`,
    `${saddlebreds}/nonfadingblack1.webp?v=2`,
    'images/breeds/american_saddlebred/nonfadingblack1.webp',
    `https://playequoria.com${saddlebreds}/nonfadingblack1.webp`,
    `  ${saddlebreds}/nonfadingblack1.webp `,
  ])('finds the cut-out for %s', (stored) => {
    expect(getHorseStallImage(stored, 'American Saddlebred')).toEqual(blackCutOut);
  });

  it.each([null, undefined, '', '  ', '/images/samplehorse.JPG', '/images/samplehorse.jpg'])(
    'uses the breed cut-out when no picture was chosen (%j)',
    (stored) => {
      expect(getHorseStallImage(stored, 'Friesian')).toEqual({
        kind: 'cutOut',
        src: `${breeds}/cutout/friesian.webp`,
      });
      expect(getHorseStallImage(stored, { id: 4, name: 'American Saddlebred' })).toEqual({
        kind: 'cutOut',
        src: `${breeds}/cutout/american_saddlebred.webp`,
      });
      expect(getHorseStallImage(stored, 'Shire')).toEqual(getStallStandIn('Shire'));
    }
  );

  it.each([
    '/uploads/horse-42.png',
    'https://example.com/horse.jpg',
    '/placeholder.svg',
    `${breeds}/category-draft.svg`,
    `${saddlebreds}/nonfadingblack3.webp`,
    `${saddlebreds}/notapainting1.webp`,
    `${saddlebreds}/constructor1.webp`,
  ])('uses the stand-in for a picture with no cut-out: %s', (stored) => {
    expect(getHorseStallImage(stored, 'American Saddlebred')).toEqual(
      getStallStandIn('American Saddlebred')
    );
  });

  it.each([null, undefined, '', { id: 1 }])('never guesses a breed from %j', (breed) => {
    expect(getHorseStallImage(null, breed)).toEqual(getStallStandIn(breed));
  });
});

describe('the stand-in', () => {
  it('comes from the one stand-in table and any picture it names exists', () => {
    expect(getStallStandIn('Shire')).toEqual({ kind: 'standIn', src: stallStandIns.draft });
    expect(getStallStandIn('Shetland Pony')).toEqual({ kind: 'standIn', src: stallStandIns.pony });
    for (const src of Object.values(stallStandIns)) {
      if (src !== null) expect(existsSync(join(publicFolder, src))).toBe(true);
    }
  });
});

describe('roster and shop pictures', () => {
  it('still get the original portraits', () => {
    const portrait = `${saddlebreds}/nonfadingblack1.webp`;
    expect(getHorseImage(portrait, 'American Saddlebred')).toBe(portrait);
    expect(getHorseImage(null, 'Friesian')).toBe(`${breeds}/friesian.jpg`);
  });
});
