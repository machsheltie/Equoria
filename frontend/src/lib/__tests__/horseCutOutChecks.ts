/**
 * The picture-by-picture checks on the horse pictures with no background, and the
 * list of pictures they run over (Equoria-mz0at.1): every breed's color pictures, and
 * the cut-outs of the breed pictures. Decoding every painting is slow, so the
 * checks are dealt out over horseCutOuts.part<n>.test.ts, which can run side by
 * side and in different CI shards (Equoria-orvio). Every picture is still
 * checked once, under the same test names as when this was one file.
 * horseStallImage.test.ts fails if a part file goes missing.
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises the changes to these
 * checks: "we are just going to have 1 variety of each horses named color instead of 2
 * ... I need them to remain with transparent backgrounds."
 * Old contract: a portrait on white (morgan/bloodbay1.webp) and a cut-out of it
 * (coatCutOuts/morgan/bloodbay1.webp), made here by taking the white away.
 * New: one picture per color (morgan/bloodbay.webp), transparent as she painted it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import paintedHairGaps from './horseCutOutGaps.json';
import approvedShapes from './horseCutOutShapes.json';
import paintedTailGaps from './horseTailGaps.json';
import { readWebpAlpha, type AlphaPicture } from './webpAlpha';

export const publicFolder = join(process.cwd(), 'public');
export const breeds = '/images/breeds';
export const saddlebreds = `${breeds}/american_saddlebred`;

export const pictures = (folder: string, endings: RegExp) =>
  readdirSync(join(publicFolder, folder)).filter((file) => endings.test(file));
export const withoutEnding = (file: string) => file.replace(/\.[a-z]+$/, '');

/**
 * The breeds with a picture for each coat color: folder, how many pictures. None has a
 * Sealskin picture: that color is Seal Buckskin (owner ruling 2026-12-23).
 */
export const paintedBreeds: [folder: string, paintings: number][] = [
  ['/images/breeds/abacoBarb', 25],
  ['/images/breeds/abaga', 8],
  ['/images/breeds/abyssinian', 66],
  ['/images/breeds/adaev', 66],
  ['/images/breeds/aegidienberger', 80],
  ['/images/breeds/akhal-teke', 45],
  ['/images/breeds/albanian', 27],
  ['/images/breeds/altai', 38],
  ['/images/breeds/alterReal', 27],
  ['/images/breeds/altwurttemberger', 27],
  ['/images/breeds/americanBashkirCurly', 115],
  ['/images/breeds/americanBelgianDraft', 25],
  ['/images/breeds/americanCreamDraft', 2],
  ['/images/breeds/americanIndianHorse', 115],
  ['/images/breeds/americanMiniatureHorse', 100],
  ['/images/breeds/americanPaintHorse', 148],
  ['/images/breeds/americanQuarterHorse', 148],
  ['/images/breeds/american_saddlebred', 72],
  ['/images/breeds/hackneyPony', 21],
  ['/images/breeds/morgan', 80],
];
export const colorFolders = paintedBreeds.map(([folder]) => folder.slice(breeds.length + 1));
/** Every color picture, as folder/file. */
export const colorPictures = colorFolders.flatMap((folder) =>
  pictures(`${breeds}/${folder}`, /\.webp$/).map((file) => `${folder}/${file}`)
);
export const breedPictures = pictures(breeds, /\.(webp|png|jpg)$/);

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

/**
 * Horse pixels that do not touch the horse itself: bits of ground or paper. The tip of
 * a painted hair counts as touching when the hair fades to more than 10% on the way.
 */
function countLoosePixels(picture: AlphaPicture): number {
  const { alpha } = picture;
  const sizes = findPieces(picture, (at) => alpha[at] > 25, true).map(
    (piece) => piece.filter((at) => isHorse(alpha[at])).length
  );
  return total(sizes) - Math.max(0, ...sizes);
}

/** In front of the tail and above the knees: the ears, head, neck, chest and body. */
const isFrontHalf = ({ width, height }: AlphaPicture, at: number) =>
  at % width > width * 0.36 && at < width * height * 0.7;

/**
 * The quarters, behind the front half and above the knees: rump, buttock, thigh and
 * tail. Ground shows between the tail and the buttock: see tailGaps.
 */
export const isQuarters = ({ width, height }: AlphaPicture, at: number) =>
  at % width <= width * 0.36 && at < width * height * 0.7;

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

/** Of the pixels that are not clear, the share that is solid. */
function measureSolidShare({ alpha }: AlphaPicture): number {
  const seen = alpha.filter((value) => value > 25);
  return seen.filter((value) => !isPartlySolid(value)).length / seen.length;
}

/** True when `wanted` says yes to a pixel at most `reach` rows and columns away. */
function hasNear(
  { width, height }: AlphaPicture,
  at: number,
  reach: number,
  wanted: (at: number) => boolean
): boolean {
  const x = at % width;
  const y = Math.floor(at / width);
  for (let ny = Math.max(0, y - reach); ny <= Math.min(height - 1, y + reach); ny++)
    for (let nx = Math.max(0, x - reach); nx <= Math.min(width - 1, x + reach); nx++)
      if (wanted(ny * width + nx)) return true;
  return false;
}

/** The most see-through pixels a part of a picture may hold, the ground at the tail apart. */
export const seeThroughLimit = 25;

/**
 * Pixels of `part` of the picture that are not solid and lie more than 8 pixels inside
 * the horse: a see-through body. A gap between locks of hair lies at the outline, so
 * this holds for the named gaps too.
 */
function findSeeThroughInside(picture: AlphaPicture, part: typeof isFrontHalf): Set<number> {
  const { alpha } = picture;
  // The first piece is the surroundings: every picture starts with a clear corner.
  const outside = new Set(findPieces(picture, (at) => !isHorse(alpha[at]), false)[0]);
  const found = new Set<number>();
  alpha.forEach((value, at) => {
    if (value >= 204 || !part(picture, at) || outside.has(at)) return;
    if (!hasNear(picture, at, 8, (near) => outside.has(near))) found.add(at);
  });
  return found;
}

export const countSeeThroughInside = (picture: AlphaPicture, part = isFrontHalf) =>
  findSeeThroughInside(picture, part).size;

/** A see-through place: the first pixel of its top row, and how many pixels it has. */
type Gap = [x: number, y: number, pixels: number];

/**
 * The see-through places in the quarters of a picture that has seeThroughLimit or more
 * see-through pixels there, from top to bottom. `places` are those of 5 pixels or more,
 * `specks` the pixels in the smaller ones. `squat` are the places that are not at least
 * one and a half times as tall as they are wide on average: a square or round hole.
 * `deep` are the places that start more than 0.2 of the width in, inside the horse.
 */
export function measureTailGaps(picture: AlphaPicture) {
  const { width } = picture;
  const seen = findSeeThroughInside(picture, isQuarters);
  if (seen.size < seeThroughLimit) return { places: [], squat: [], deep: [], specks: seen.size };
  const pieces = findPieces(picture, (at) => seen.has(at), true);
  const large = pieces.filter((piece) => piece.length >= 5);
  const place = (piece: number[]): Gap => {
    const first = Math.min(...piece);
    return [first % width, Math.floor(first / width), piece.length];
  };
  const isSquat = (piece: number[]) => {
    const rows = new Set(piece.map((at) => Math.floor(at / width))).size;
    return rows * rows < 1.5 * piece.length;
  };
  const places = large.map(place);
  return {
    places,
    squat: large.filter(isSquat).map(place),
    deep: places.filter(([x]) => x > width * 0.2),
    specks: seen.size - total(large.map((piece) => piece.length)),
  };
}

/** Pixels that are not quite clear with no horse beside them: haze, or the edge of a box. */
function countHaze(picture: AlphaPicture): number {
  const { alpha } = picture;
  let count = 0;
  alpha.forEach((value, at) => {
    if (value > 0 && !hasNear(picture, at, 2, (near) => isHorse(alpha[near]))) count++;
  });
  return count;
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
export const approvedCutOutShapes: Record<string, number[]> = approvedShapes;

/**
 * The approved shapes above were measured from the cut-outs, so they cannot see
 * damage that was already there. The rules below do not depend on them. For the breed
 * pictures their limits come from the first 94 Saddlebred portraits, which were painted
 * on plain white and are whole and crisp.
 *
 * The color pictures have rules of their own for softness (Equoria-6877c). Those first
 * limits measured what taking the white away had damaged. Her redone art is transparent
 * already, with manes and tails that end in fine, half-clear hair, so soft edges are the
 * painting there, not damage. What must still never happen is a horse the wall shows
 * through, or a haze round it. Their limits come from measuring all 489 pictures
 * (2026-12-23); the worst picture is named beside each.
 */

/**
 * Where a painting has loose locks of mane or forelock, the ground shows through
 * between them: horseCutOutGaps.json names a point in each such gap. A script listed
 * them from the pictures; they were not each compared with a painting by eye. Any
 * other hole is damage.
 */
export const hairGaps: Record<string, number[][]> = paintedHairGaps;

/**
 * Where the tail hangs clear of the buttock, the ground shows between them, and between
 * its locks. horseTailGaps.json holds what measureTailGaps finds in each picture, to the
 * pixel, so a new hole fails even where it joins a gap that is listed. All 220 pictures
 * in it were looked at on a bright ground on 2026-12-23 (Abaga: 2026-12-25): the ground shows only at the
 * tail. The real gaps are tall and narrow (the widest for its height is 1.8), so a square
 * or round hole fails even if somebody lists it, and so does a place that starts more than
 * 0.2 of the width in (the furthest real one starts at 0.198). A failure here means: look
 * at the picture on a bright ground first. Only when a picture is redone on purpose and the
 * ground shows only at its tail, update its line.
 */
export const tailGaps: Record<string, number[][]> = paintedTailGaps;

/** Ends every tail-gap failure message. */
const lookFirst = 'look at the picture on a bright ground first, see tailGaps';

/**
 * How many part files share the pictures between them. Twenty more breeds' worth of files came in
 * on 2026-12-28 (Equoria-gfhcu), so there are more parts, each about as long as before.
 */
export const cutOutParts = 27;

/** The checks for part `part` (1 to cutOutParts): every cutOutParts-th picture. */
export function describeCutOutPart(part: number) {
  const ofPart = <T>(all: T[]) => all.filter((_, i) => i % cutOutParts === part - 1);

  describe('every cut-out holds the whole horse and nothing else', () => {
    const slack = 25;
    const shapes = approvedCutOutShapes;

    it.each(ofPart(Object.entries(shapes)))('%s', (file, approved) => {
      const picture = readWebpAlpha(readFileSync(join(publicFolder, breeds, file)));
      const changed = measureShape(picture).map((pixels, tenth) => pixels - approved[tenth]);
      expect(changed.filter((difference) => Math.abs(difference) > slack)).toEqual([]);
      expect(measureMargins(picture)).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });
      expect(countLoosePixels(picture)).toBeLessThan(20);
    });
  });

  describe('every horse is whole and solid', () => {
    /** Holes and bites: whole ears show no more than 8 pixels, damaged ones 14 to 17. */
    const holeLimit = 12;
    /** The portraits have at most 7 washed-out pixels in the front half, 193 with tail and legs. */
    const washedOutInFrontLimit = 12;
    const washedOutLimit = 220;
    /** The portraits have at most 23 partly solid pixels inside their ears. */
    const softEarLimit = 30;

    /** The breed pictures' limits, unless the caller has others. */
    function expectSolid(
      picture: AlphaPicture,
      limits = { inFront: washedOutInFrontLimit, anywhere: washedOutLimit, ears: softEarLimit }
    ) {
      const washedOut = findWashedOut(picture);
      const inFront = washedOut.filter((at) => isFrontHalf(picture, at));
      expect.soft(inFront.length, 'washed out in the front half').toBeLessThan(limits.inFront);
      expect.soft(washedOut.length, 'washed out anywhere').toBeLessThan(limits.anywhere);
      expect.soft(countSoftInsideEars(picture), 'soft inside the ears').toBeLessThan(limits.ears);
    }

    it.each(ofPart(colorPictures))('color picture %s', (file) => {
      const picture = readWebpAlpha(readFileSync(join(publicFolder, `${breeds}/${file}`)));
      // 96.56% (abacoBarb/fadingblack.webp); half of the pictures have 97.8% or more.
      expect.soft(measureSolidShare(picture), 'solid share').toBeGreaterThan(0.96);
      // 17 pixels (aegidienberger/silverblack.webp), and none more than 12 pixels deep.
      expect.soft(countSeeThroughInside(picture), 'see-through body').toBeLessThan(seeThroughLimit);
      const { places, squat, deep, specks } = measureTailGaps(picture);
      expect
        .soft(places, `see-through quarters: x, y, pixels; ${lookFirst}`)
        .toEqual(tailGaps[file] ?? []);
      expect.soft(squat, `holes, not gaps at the tail; ${lookFirst}`).toEqual([]);
      expect.soft(deep, `gaps that start inside the horse; ${lookFirst}`).toEqual([]);
      // 24 pixels (abyssinian/buckskinroan.webp).
      expect.soft(specks, 'see-through specks in the quarters').toBeLessThan(seeThroughLimit);
      expect.soft(countHaze(picture), 'haze round the horse').toBe(0);
      // 356 (aegidienberger/silversmokycream.webp), 2191 (aegidienberger/silverbayroan.webp)
      // and 41 (aegidienberger/goldenbuckskin.webp): long loose hair, over the ears as well.
      expectSolid(picture, { inFront: 400, anywhere: 2400, ears: 50 });
      const named = (hairGaps[file] ?? []).map(([x, y]) => y * picture.width + x);
      const isPainted = (piece: number[]) => named.some((at) => piece.includes(at));
      const holes = findHoles(picture);
      const bites = findEarBites(picture);
      const open = named.filter((at) => [...holes, ...bites].some((piece) => piece.includes(at)));
      expect.soft(open, 'named gaps that are open').toEqual(named);
      // A single clear pixel is light between two hairs.
      const unpainted = holes.filter((hole) => hole.length > 1 && !isPainted(hole));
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

    it.each(ofPart(breedPictures.map(withoutEnding)))('breed picture %s', (breed) => {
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

      const bites = findEarBites(picture).filter(
        (bite) => !notch || !bite.includes(pixelAt(notch))
      );
      expect.soft(bites[0]?.length ?? 0, 'bite out of an ear').toBeLessThan(holeLimit);
    });
  });
}
