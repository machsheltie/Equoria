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
import paintedHairGaps from './horseCutOutGaps.json';
import approvedShapes from './horseCutOutShapes.json';
import { readWebpAlpha, type AlphaPicture } from './webpAlpha';

const publicFolder = join(process.cwd(), 'public');
const breeds = '/images/breeds';
const saddlebreds = `${breeds}/american_saddlebred`;
const saddlebredCutOuts = `${breeds}/coatCutOuts/american_saddlebred`;

const pictures = (folder: string, endings: RegExp) =>
  readdirSync(join(publicFolder, folder)).filter((file) => endings.test(file));
const withoutEnding = (file: string) => file.replace(/\.[a-z]+$/, '');

/** The breeds with a painting for each coat color: folder, how many paintings. */
const paintedBreeds: [folder: string, paintings: number][] = [
  ['/images/breeds/american_saddlebred', 92],
  ['/images/breeds/morgan', 89],
  ['/images/breeds/adaev', 67],
  ['/images/breeds/abyssinian', 46],
  ['/images/breeds/abacoBarb', 20],
  ['/images/breeds/abaga', 9],
];
const coatFolders = paintedBreeds.map(([folder]) => folder.slice(breeds.length + 1));
/** Every coat portrait, as folder/file. */
const coatPortraits = coatFolders.flatMap((folder) =>
  pictures(`${breeds}/${folder}`, /\.webp$/).map((file) => `${folder}/${file}`)
);
const breedPictures = pictures(breeds, /\.(webp|png|jpg)$/);

/** True when a WebP file carries an alpha channel (VP8X header, alpha flag). */
function isTransparentWebp(url: string): boolean {
  const bytes = readFileSync(join(publicFolder, url));
  return bytes.toString('latin1', 12, 16) === 'VP8X' && (bytes[20] & 0x10) !== 0;
}

describe('cut-outs on disk', () => {
  it.each(paintedBreeds)('covers every %s portrait', (folder, paintings) => {
    const portraits = pictures(folder, /./);
    expect(portraits).toHaveLength(paintings);
    const cutOuts = pictures(folder.replace(breeds, `${breeds}/coatCutOuts`), /./);
    expect(cutOuts.sort()).toEqual(portraits.sort());
  });

  it('covers all 9 breed pictures, and every painted breed is checked here', () => {
    expect(pictures(`${breeds}/coatCutOuts`, /./).sort()).toEqual([...coatFolders].sort());
    expect(breedPictures).toHaveLength(9);
    expect(pictures(`${breeds}/cutout`, /./).sort()).toEqual(
      breedPictures.map((file) => `${withoutEnding(file)}.webp`).sort()
    );
  });

  it.each([
    ...coatPortraits.map((file) => [`${breeds}/${file}`, `${breeds}/coatCutOuts/${file}`]),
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

/** In front of the tail and above the knees: the ears, head, neck, chest and body. */
const isFrontHalf = ({ width, height }: AlphaPicture, at: number) =>
  at % width > width * 0.36 && at < width * height * 0.7;

/** The same picture with the horse facing right, as the Saddlebreds do. */
function facingRight(picture: AlphaPicture, facesLeft: boolean): AlphaPicture {
  if (!facesLeft) return picture;
  const { width, alpha } = picture;
  const flipped = alpha.map((_, at) => alpha[at - (at % width) + width - 1 - (at % width)]);
  return { ...picture, alpha: flipped };
}

/** Every group of see-through pixels shut in by horse on all sides. */
function findHoles(picture: AlphaPicture): number[][] {
  // The first piece is the surroundings: every picture starts with a clear corner.
  return findPieces(picture, (at) => !isHorse(picture.alpha[at]), false).slice(1);
}

/**
 * See-through pixels shut in by horse in the front half. The paintings have no
 * gap there: the tail and the legs, which do have gaps, are left out.
 */
function countHolesInFront(picture: AlphaPicture, holes = findHoles(picture)): number {
  return total(holes.map((hole) => hole.filter((at) => isFrontHalf(picture, at)).length));
}

/** Neither clear (10% or less) nor solid (80% or more). */
const isPartlySolid = (value: number) => value > 25 && value < 204;

/**
 * Pixels in the middle of a partly solid patch: they and all 8 round them are
 * neither clear nor solid. A clean painted edge is one or two pixels soft, so it
 * has none; a washed-out ear, or an outline that is only half there, is full of them.
 */
function findWashedOut({ width, height, alpha }: AlphaPicture): number[] {
  const found: number[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let soft = true;
      for (let ny = y - 1; soft && ny <= y + 1; ny++) {
        for (let nx = x - 1; soft && nx <= x + 1; nx++) {
          soft = isPartlySolid(alpha[ny * width + nx]);
        }
      }
      if (soft) found.push(y * width + x);
    }
  }
  return found;
}

/** Partly solid pixels inside the ears: more than 2 pixels away from anything clear. */
function countSoftInsideEars({ width, height, alpha }: AlphaPicture): number {
  let count = 0;
  for (let at = 0; at < Math.floor(height * 0.07) * width; at++) {
    if (!isPartlySolid(alpha[at])) continue;
    const x = at % width;
    const y = Math.floor(at / width);
    let deep = true;
    for (let by = -2; deep && by <= 2; by++) {
      for (let bx = -2; deep && bx <= 2; bx++) {
        const clear = (alpha[(y + by) * width + x + bx] ?? 0) <= 25;
        deep = !clear || x + bx < 0 || x + bx >= width;
      }
    }
    if (deep) count++;
  }
  return count;
}

/**
 * Bites out of the ears, largest first: narrow see-through places that
 * a round brush 9 pixels wide cannot reach from outside, holes included.
 */
function findEarBites(picture: AlphaPicture): number[][] {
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
  return findPieces(picture, missed, true).sort((a, b) => b.length - a.length);
}

/**
 * The narrow corner between the two ears: open to the sky, with an ear on both
 * sides of it. A bite out of an ear lies inside that ear or on its outer side.
 */
function isNotchBetweenEars({ width, alpha }: AlphaPicture, bite: number[]): boolean {
  const horseAt = (at: number) => isHorse(alpha[at]);
  const openAbove = bite.some((at) => {
    for (let above = at; above >= 0; above -= width) if (horseAt(above)) return false;
    return true;
  });
  // Halfway up the ears the two of them stand apart, with sky in between.
  const x = bite.reduce((sum, at) => sum + (at % width), 0) / bite.length;
  const row = Math.max(6, Math.floor(Math.min(...bite) / width) - 8) * width;
  const left = Array.from({ length: Math.floor(x) }, (_, i) => row + i).some(horseAt);
  const right = Array.from({ length: width - Math.ceil(x) }, (_, i) => row + Math.ceil(x) + i);
  return openAbove && left && right.some(horseAt);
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
      ...coatPortraits.map((file) => `coatCutOuts/${file}`),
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
 * damage that was already there. The rules below do not depend on them. Their
 * limits come from the first 94 Saddlebred portraits, which were painted on plain white
 * and are whole and crisp, and they are the same for every picture.
 */
describe('every horse is whole and solid', () => {
  /** Holes and bites: whole ears show no more than 8 pixels, damaged ones 14 to 17. */
  const holeLimit = 12;
  /** The portraits have at most 7 washed-out pixels in the front half, 193 with tail and legs. */
  const washedOutInFrontLimit = 12;
  const washedOutLimit = 220;
  /** The portraits have at most 23 partly solid pixels inside their ears. */
  const softEarLimit = 30;

  function expectSolid(picture: AlphaPicture) {
    const washedOut = findWashedOut(picture);
    const inFront = washedOut.filter((at) => isFrontHalf(picture, at));
    expect.soft(inFront.length, 'washed out in the front half').toBeLessThan(washedOutInFrontLimit);
    expect.soft(washedOut.length, 'washed out anywhere').toBeLessThan(washedOutLimit);
    expect.soft(countSoftInsideEars(picture), 'soft inside the ears').toBeLessThan(softEarLimit);
  }

  /**
   * Where a painting has loose locks of mane or forelock, the ground shows through
   * between them: horseCutOutGaps.json names a point in each such gap. They were
   * looked at beside the paintings; any other hole is damage.
   */
  const hairGaps: Record<string, number[][]> = paintedHairGaps;

  it('names hair gaps only for pictures that exist', () => {
    expect(Object.keys(hairGaps).filter((file) => !coatPortraits.includes(file))).toEqual([]);
  });

  it.each(coatPortraits)('coat portrait %s', (file) => {
    const picture = readWebpAlpha(
      readFileSync(join(publicFolder, `${breeds}/coatCutOuts/${file}`))
    );
    expectSolid(picture);
    const named = (hairGaps[file] ?? []).map(([x, y]) => y * picture.width + x);
    const isPainted = (piece: number[]) => named.some((at) => piece.includes(at));
    const holes = findHoles(picture);
    const bites = findEarBites(picture);
    const open = named.filter((at) => [...holes, ...bites].some((piece) => piece.includes(at)));
    expect.soft(open, 'named gaps that are open').toEqual(named);
    const unpainted = holes.filter((hole) => !isPainted(hole));
    expect.soft(countHolesInFront(picture, unpainted)).toBeLessThan(holeLimit);
    const damage = bites.filter((bite) => !isPainted(bite) && !isNotchBetweenEars(picture, bite));
    expect.soft(damage[0]?.length ?? 0, 'bite out of an ear').toBeLessThan(holeLimit);
  });

  /**
   * The breed pictures differ in pose, so the places where the painted field
   * really shows through are named: a point inside each, looked up in the painting.
   * `gaps` are shut in by horse; a `notch` is the narrow corner between the two ears.
   */
  type Point = [x: number, y: number];
  const breedPoses: Record<string, { facesLeft: boolean; gaps: Point[]; notch?: Point }> = {
    'american_bashkir_curly.webp': {
      facesLeft: true,
      gaps: [
        [54, 104],
        [45, 158],
        [978, 600],
        [1107, 659],
        [984, 666],
        [381, 991],
      ],
    },
    'american_cream_draft.webp': { facesLeft: true, gaps: [] },
    'american_saddlebred.webp': {
      facesLeft: false,
      gaps: [
        [124, 313],
        [103, 470],
        [550, 667],
        [562, 740],
      ],
    },
    'arabian.webp': {
      facesLeft: true,
      gaps: [
        [829, 469],
        [242, 354],
        [953, 486],
        [951, 515],
        [942, 607],
      ],
      notch: [125, 39],
    },
    'friesian.webp': {
      facesLeft: false,
      gaps: [
        [751, 78],
        [136, 612],
        [583, 657],
        [127, 681],
      ],
    },
    'lusitano.webp': {
      facesLeft: true,
      gaps: [
        [832, 543],
        [326, 847],
      ],
    },
    'morgan.webp': {
      facesLeft: true,
      gaps: [
        [741, 461],
        [289, 732],
      ],
    },
    'thoroughbred.webp': {
      facesLeft: false,
      gaps: [
        [853, 235],
        [874, 247],
        [84, 474],
      ],
    },
    'warmblood.webp': {
      facesLeft: false,
      gaps: [
        [90, 481],
        [10, 638],
        [549, 655],
        [559, 737],
      ],
    },
  };

  it.each(breedPictures.map(withoutEnding))('breed picture %s', (breed) => {
    const { facesLeft, gaps, notch } = breedPoses[`${breed}.webp`];
    const picture = readWebpAlpha(
      readFileSync(join(publicFolder, `${breeds}/cutout/${breed}.webp`))
    );
    const turned = facingRight(picture, facesLeft);
    expectSolid(turned);

    const pixelAt = ([x, y]: Point) => y * picture.width + x;
    const gapPixels = gaps.map(pixelAt);
    const holes = findHoles(picture);
    const unpainted = holes.filter((hole) => !gapPixels.some((at) => hole.includes(at)));
    expect.soft(holes.length - unpainted.length, 'painted gaps that are open').toBe(gaps.length);
    const places = unpainted
      .filter((hole) => hole.length >= holeLimit)
      .map((hole) => [hole[0] % picture.width, Math.floor(hole[0] / picture.width), hole.length]);
    expect.soft(places, 'holes that are not in the painting: x, y, pixels').toEqual([]);
    const small = facesLeft
      ? unpainted.map((hole) =>
          hole.map((at) => at - (at % picture.width) + picture.width - 1 - (at % picture.width))
        )
      : unpainted;
    expect.soft(countHolesInFront(turned, small)).toBeLessThan(holeLimit);

    const bites = findEarBites(picture).filter((bite) => !notch || !bite.includes(pixelAt(notch)));
    expect.soft(bites[0]?.length ?? 0, 'bite out of an ear').toBeLessThan(holeLimit);
  });
});

describe('getHorseStallImage: every stored form', () => {
  const blackCutOut = { kind: 'cutOut', src: `${saddlebredCutOuts}/nonfadingblack1.webp` };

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
