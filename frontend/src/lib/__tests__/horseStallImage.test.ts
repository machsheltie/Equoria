/**
 * The stall picture chooser (Equoria-mz0at.1), checked against the real picture
 * files: every painted portrait has a transparent cut-out, and every form a
 * stored imageUrl can take leads to a cut-out that exists or to the stand-in.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getHorseImage } from '../breed-images';
import { getHorseStallImage, getStallStandIn, stallStandIns } from '../horseStallImage';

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
