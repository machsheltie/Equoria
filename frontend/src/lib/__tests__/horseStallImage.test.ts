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

/** Horse pixels that do not touch the horse itself: bits of ground or paper. */
function countLoosePixels({ width, height, alpha }: AlphaPicture): number {
  const seen = new Uint8Array(alpha.length);
  let all = 0;
  let largest = 0;
  for (let start = 0; start < alpha.length; start++) {
    if (seen[start] || !isHorse(alpha[start])) continue;
    const waiting = [start];
    seen[start] = 1;
    let size = 0;
    while (waiting.length) {
      const at = waiting.pop() as number;
      size++;
      const x = at % width;
      const y = Math.floor(at / width);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (seen[next] || !isHorse(alpha[next])) continue;
          seen[next] = 1;
          waiting.push(next);
        }
      }
    }
    all += size;
    largest = Math.max(largest, size);
  }
  return all - largest;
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
