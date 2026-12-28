/**
 * The stall picture chooser (Equoria-mz0at.1), checked against the real picture
 * files: every horse picture is transparent, and every form a stored imageUrl can
 * take leads to a picture that exists or to the stand-in.
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises these changes: "we are just
 * going to have 1 variety of each horses named color instead of 2 ... I need them to
 * remain with transparent backgrounds."
 * Old contract: a color had one or more numbered portraits on white (nonfadingblack1.webp),
 * each with a transparent copy in coatCutOuts for the stall. New: one transparent picture
 * per color (nonfadingblack.webp), which every page shows.
 *
 * Stacey 2026-12-28 (Equoria-gfhcu): ten more breeds are painted. Old contract: they had the
 * silhouette of their body type (the Curly and the Cream Draft their old breed picture). New: each
 * has a breed picture from its colors.
 *
 * The checks that look inside each cut-out (the horse is whole and nothing else
 * is left) are in horseCutOuts.part<n>.test.ts.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getBreedColorPicture, getHorseImage } from '../breed-images';
import { getHorseStallImage, getStallStandIn, stallStandIns } from '../horseStallImage';
import { readWebpAlpha, type AlphaPicture } from './webpAlpha';
import {
  approvedCutOutShapes,
  breedPictures,
  breeds,
  colorFolders,
  colorPictures,
  countSeeThroughInside,
  cutOutParts,
  isQuarters,
  measureTailGaps,
  seeThroughLimit,
  hairGaps,
  paintedBreeds,
  pictures,
  publicFolder,
  saddlebreds,
  tailGaps,
  withoutEnding,
} from './horseCutOutChecks';

/** True when a WebP file carries an alpha channel (VP8X header, alpha flag) and its top row is clear. */
function isTransparentWebp(url: string): boolean {
  const bytes = readFileSync(join(publicFolder, url));
  if (bytes.toString('latin1', 12, 16) !== 'VP8X' || (bytes[20] & 0x10) === 0) return false;
  const { width, alpha } = readWebpAlpha(bytes);
  return alpha.subarray(0, width).every((value) => value === 0);
}

const readColorPicture = (file: string) =>
  readWebpAlpha(readFileSync(join(publicFolder, `${breeds}/${file}`)));

/**
 * The picture with a clear square (or, given a tallness, a rectangle) cut in solid horse,
 * its corner at these shares of the picture.
 */
function withHole(
  picture: AlphaPicture,
  across: number,
  down: number,
  size: number,
  tall = size
): AlphaPicture {
  const { width, height } = picture;
  const [left, top] = [Math.round(width * across), Math.round(height * down)];
  const alpha = picture.alpha.slice();
  for (let y = top; y < top + tall; y++) {
    for (let x = left; x < left + size; x++) {
      expect(alpha[y * width + x]).toBeGreaterThanOrEqual(204);
      alpha[y * width + x] = 0;
    }
  }
  return { ...picture, alpha };
}

/** Every breed in the game, by its data file. */
const breedNames = readdirSync(join(process.cwd(), '../backend/data/breeds'))
  .filter((file) => file.endsWith('.txt'))
  .map((file) => file.slice(0, -'.txt'.length));

describe('pictures on disk', () => {
  it.each(paintedBreeds)('%s has one picture per color', (folder, paintings) => {
    const files = pictures(folder, /./);
    expect(files).toHaveLength(paintings);
    // A second picture of a color has a number (bloodbay2.webp) or another ending.
    expect(files.filter((file) => !/^[a-z]+\.webp$/.test(file))).toEqual([]);
    expect(files.filter((file) => file.includes('sealskin'))).toEqual([]);
  });

  it('covers all 9 breed pictures, and every painted breed is checked here', () => {
    const folders = readdirSync(join(publicFolder, breeds), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => name);
    expect(folders.sort()).toEqual([...colorFolders, 'cutout'].sort());
    expect(breedPictures).toHaveLength(9);
    expect(pictures(`${breeds}/cutout`, /./).sort()).toEqual(
      breedPictures.map((file) => `${withoutEnding(file)}.webp`).sort()
    );
  });

  it.each([
    ...colorPictures.map((file) => [`${breeds}/${file}`, `${breeds}/${file}`]),
    ...breedPictures.map((file) => [
      `${breeds}/${file}`,
      `${breeds}/cutout/${withoutEnding(file)}.webp`,
    ]),
  ])('%s stands in the stall on a transparent background', (portrait, cutOut) => {
    expect(getHorseStallImage(portrait, 'American Saddlebred')).toEqual({
      kind: 'cutOut',
      src: cutOut,
    });
    expect(isTransparentWebp(cutOut)).toBe(true);
  });
});

describe('every cut-out holds the whole horse and nothing else', () => {
  it('has an approved shape for each cut-out and no others', () => {
    const files = [
      ...colorPictures,
      ...pictures(`${breeds}/cutout`, /./).map((file) => `cutout/${file}`),
    ];
    expect(Object.keys(approvedCutOutShapes).sort()).toEqual(files.sort());
  });

  it('has a test file for every part of the pictures', () => {
    const folder = join(process.cwd(), 'src/lib/__tests__');
    const parts = Array.from({ length: cutOutParts }, (_, i) => i + 1);
    const found = readdirSync(folder).filter((file) =>
      /^horseCutOuts\.part\d+\.test\.ts$/.test(file)
    );
    expect(found.sort()).toEqual(parts.map((part) => `horseCutOuts.part${part}.test.ts`).sort());
    for (const part of parts) {
      const text = readFileSync(join(folder, `horseCutOuts.part${part}.test.ts`), 'utf8');
      expect(text).toContain(`describeCutOutPart(${part});`);
    }
  });
});

describe('every horse is whole and solid', () => {
  it('names hair gaps only for pictures that exist', () => {
    expect(Object.keys(hairGaps).filter((file) => !colorPictures.includes(file))).toEqual([]);
    expect(Object.keys(tailGaps).filter((file) => !colorPictures.includes(file))).toEqual([]);
  });

  // Equoria-emwin: the see-through check stopped at the front half.
  it('counts a see-through patch planted in a real rump', () => {
    const picture = readWebpAlpha(
      readFileSync(join(publicFolder, `${breeds}/morgan/bloodbay.webp`))
    );
    const { width, height } = picture;
    const [left, top] = [Math.round(width * 0.27), Math.round(height * 0.42)];
    const alpha = picture.alpha.slice();
    for (let y = top; y < top + 30; y++) {
      for (let x = left; x < left + 30; x++) {
        expect(alpha[y * width + x]).toBeGreaterThanOrEqual(204);
        alpha[y * width + x] = 128;
      }
    }
    expect(countSeeThroughInside(picture, isQuarters)).toBeLessThan(seeThroughLimit);
    expect(countSeeThroughInside({ ...picture, alpha }, isQuarters)).toBeGreaterThanOrEqual(900);
  });

  // Equoria-emwin, review 1: the nearest fifth holds the buttock too, and was not checked.
  it('counts a clear hole cut in a real buttock', () => {
    const picture = readColorPicture('adaev/buckskinroan.webp');
    const holed = withHole(picture, 0.15, 0.38, 40);
    const before = countSeeThroughInside(picture, isQuarters);
    expect(countSeeThroughInside(holed, isQuarters) - before).toBeGreaterThanOrEqual(1600);
  });

  // The picture with the most ground at its tail, so the longest list to hide behind.
  it.each([
    ['in the buttock', 0.15, 0.38, 40],
    ['lower, in the thigh', 0.18, 0.5, 40],
    ['that joins the gap at the tail', 0.114, 0.42, 40],
    ['of only 6 by 6 pixels', 0.18, 0.45, 6],
  ])('the listed tail gaps do not excuse a new hole %s', (_, across, down, size) => {
    const file = 'adaev/buckskinroan.webp';
    const picture = readColorPicture(file);
    expect(measureTailGaps(picture)).toMatchObject({ places: tailGaps[file], squat: [] });
    const holed = measureTailGaps(withHole(picture, across, down, size));
    expect(holed.places).not.toEqual(tailGaps[file]);
  });

  it('a square hole fails even if it is listed as a tail gap', () => {
    const holed = withHole(readColorPicture('adaev/buckskinroan.webp'), 0.18, 0.45, 40);
    expect(measureTailGaps(holed).squat).toHaveLength(1);
  });

  // Equoria-hjk6x: a tall hole is not squat, so its place has to give it away.
  it('a tall hole inside the horse fails even if it is listed as a tail gap', () => {
    const picture = readColorPicture('adaev/buckskinroan.webp');
    expect(measureTailGaps(picture).deep).toEqual([]);
    const holed = measureTailGaps(withHole(picture, 0.24, 0.45, 25, 50));
    expect(holed.squat).toEqual([]);
    expect(holed.deep).toEqual([[Math.round(picture.width * 0.24), expect.any(Number), 1250]]);
  });
});

describe('getHorseStallImage: every stored form', () => {
  const blackCutOut = { kind: 'cutOut', src: `${saddlebreds}/nonfadingblack.webp` };

  it.each([
    `${saddlebreds}/nonfadingblack.webp`,
    `${saddlebreds}/nonfadingblack.png`,
    `${saddlebreds}/nonfadingblack.webp?v=2`,
    'images/breeds/american_saddlebred/nonfadingblack.webp',
    `https://playequoria.com${saddlebreds}/nonfadingblack.webp`,
    `  ${saddlebreds}/nonfadingblack.webp `,
  ])('finds the picture for %s', (stored) => {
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
    // A numbered name is from before Equoria-6877c: those files are gone.
    `${saddlebreds}/nonfadingblack1.webp`,
    `${breeds}/cutout/nonfadingblack.webp`,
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
  it.each([
    ['Abaco Barb', 'abacoBarb'],
    ['Abyssinian', 'abyssinian'],
    ['Adaev', 'adaev'],
    ['Aegidienberger', 'aegidienberger'],
    ['Akhal-Teke', 'akhal-teke'],
    ['Alter Real', 'alterReal'],
    ['Hackney Pony', 'hackneyPony'],
    ['Albanian', 'albanian'],
    ['Altai', 'altai'],
    ['Altwürttemberger', 'altwurttemberger'],
    ['American Belgian Draft', 'americanBelgianDraft'],
    ['American Indian Horse', 'americanIndianHorse'],
    ['American Miniature Horse', 'americanMiniatureHorse'],
    ['American Paint Horse', 'americanPaintHorse'],
    ['American Quarter Horse', 'americanQuarterHorse'],
  ])('a breed picture for the %s, and only for it', (breed, folder) => {
    const picture = `${breeds}/${folder}/standardbay.webp`;
    expect(getBreedColorPicture(breed)).toBe(picture);
    expect(getHorseImage(null, breed)).toBe(picture);
    expect(existsSync(join(publicFolder, picture))).toBe(true);
    const others = breedNames.filter((name) => name !== breed);
    expect(others.filter((name) => getHorseImage(null, name) === picture)).toEqual([]);
  });

  // No Abaga carries bay or chestnut: its chooser picture is a seal brown (Equoria-emwin).
  it('a breed picture for the Abaga, which has no Standard Bay', () => {
    const picture = `${breeds}/abaga/standardsealbrown.webp`;
    expect(getBreedColorPicture('Abaga')).toBe(picture);
    expect(getHorseImage(null, 'Abaga')).toBe(picture);
    expect(existsSync(join(publicFolder, picture))).toBe(true);
    const others = breedNames.filter((name) => name !== 'Abaga');
    expect(others.filter((name) => getHorseImage(null, name) === picture)).toEqual([]);
  });

  // These two have an older breed picture, which keeps standing for the breed; the breed
  // chooser shows one of its colors. The Cream Draft is painted in champagnes only.
  it.each([
    ['American Bashkir Curly', 'americanBashkirCurly/standardbay', 'american_bashkir_curly.webp'],
    ['American Cream Draft', 'americanCreamDraft/goldchampagne', 'american_cream_draft.png'],
  ])('a color for the breed chooser, the old breed picture elsewhere: %s', (breed, color, old) => {
    expect(getBreedColorPicture(breed)).toBe(`${breeds}/${color}.webp`);
    expect(existsSync(join(publicFolder, `${breeds}/${color}.webp`))).toBe(true);
    expect(getHorseImage(null, breed)).toBe(`${breeds}/${old}`);
  });

  it('still get the original portraits', () => {
    const portrait = `${saddlebreds}/nonfadingblack.webp`;
    expect(getHorseImage(portrait, 'American Saddlebred')).toBe(portrait);
    expect(getHorseImage(null, 'Friesian')).toBe(`${breeds}/friesian.jpg`);
  });
});
