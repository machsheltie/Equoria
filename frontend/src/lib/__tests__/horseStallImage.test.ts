/**
 * The stall picture chooser (Equoria-mz0at.1), checked against the real picture
 * files: every painted portrait has a transparent cut-out, and every form a
 * stored imageUrl can take leads to a cut-out that exists or to the stand-in.
 * The checks that look inside each cut-out (the horse is whole and nothing else
 * is left) are in horseCutOuts.part<n>.test.ts.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getHorseImage } from '../breed-images';
import { getHorseStallImage, getStallStandIn, stallStandIns } from '../horseStallImage';
import {
  approvedCutOutShapes,
  breedPictures,
  breeds,
  coatFolders,
  coatPortraits,
  cutOutParts,
  hairGaps,
  paintedBreeds,
  pictures,
  publicFolder,
  saddlebredCutOuts,
  saddlebreds,
  withoutEnding,
} from './horseCutOutChecks';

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

describe('every cut-out holds the whole horse and nothing else', () => {
  it('has an approved shape for each cut-out and no others', () => {
    const files = [
      ...coatPortraits.map((file) => `coatCutOuts/${file}`),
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
    expect(Object.keys(hairGaps).filter((file) => !coatPortraits.includes(file))).toEqual([]);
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
