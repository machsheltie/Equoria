/**
 * Picks the horse picture that stands in the painted stall on the horse page
 * (Equoria-mz0at.1).
 *
 * The stall needs a horse with no background. A color picture has none already, so
 * it stands there itself (Equoria-6877c). A breed picture is a painted scene with a
 * transparent copy in the `cutout` folder beside it. The stored imageUrl never
 * changes. Every one is trimmed to six clear pixels round the horse, so the lowest
 * hoof stands six pixels above the bottom edge.
 *
 * Roster cards and shops keep using getHorseImage.
 */
import {
  getBreedPainting,
  getHorseImage,
  resolveBreedCategory,
  type BreedCategory,
} from './breed-images';

/** A horse's breed as the pictures take it: its name, or the breed object. */
export type HorseBreed =
  | string
  | { id?: number; name?: string; description?: string }
  | null
  | undefined;

export type HorseStallImage =
  | { kind: 'cutOut'; src: string }
  /** `src: null` means the stall stays empty. */
  | { kind: 'standIn'; src: string | null };

/**
 * What stands in the stall for a horse that has no cut-out. Stacey chose an
 * empty stall (Q-DESK-984 C), so every body shape is `null`. (The category-*.svg
 * files are not usable here: they have a solid background and words baked in.)
 */
export const stallStandIns: Record<BreedCategory, string | null> = {
  draft: null,
  pony: null,
  gaited: null,
  sport: null,
  light: null,
};

const breedFolder = '/images/breeds/';

/** The breed pictures' cut-outs. */
const breedCutOuts = new Set([
  '/images/breeds/cutout/american_bashkir_curly.webp',
  '/images/breeds/cutout/american_cream_draft.webp',
  '/images/breeds/cutout/american_saddlebred.webp',
  '/images/breeds/cutout/arabian.webp',
  '/images/breeds/cutout/friesian.webp',
  '/images/breeds/cutout/lusitano.webp',
  '/images/breeds/cutout/morgan.webp',
  '/images/breeds/cutout/thoroughbred.webp',
  '/images/breeds/cutout/warmblood.webp',
]);

/**
 * A breed's color picture: /images/breeds/<breed folder>/<color>.webp, or null for
 * any other address. There is one per color, so its name has no number. Only the
 * path matters: a site address in front and a ?query or #hash behind are dropped.
 */
export function findColorPicture(url: string | null | undefined): string | null {
  const path = pathOf(url ?? '');
  const match = /^\/?images\/breeds\/([a-z_-]+)\/([a-z]+)\.(?:webp|png|jpe?g)$/i.exec(path);
  return match && match[1] !== 'cutout' ? `${breedFolder}${match[1]}/${match[2]}.webp` : null;
}

function pathOf(url: string): string {
  return url
    .trim()
    .replace(/^(?:https?:)?\/\/[^/]+/i, '')
    .replace(/[?#].*$/, '');
}

/** This picture with no background, or null when there is no such copy. */
function findCutOut(url: string): string | null {
  const colorPicture = findColorPicture(url);
  if (colorPicture) return colorPicture;
  const match = /^\/?images\/breeds\/([a-z0-9_]+)\.(?:webp|png|jpe?g)$/i.exec(pathOf(url));
  if (!match) return null;
  const cutOut = `${breedFolder}cutout/${match[1].toLowerCase()}.webp`;
  return breedCutOuts.has(cutOut) ? cutOut : null;
}

/** What stands in the stall when there is no cut-out, or when one fails to load. */
export function getStallStandIn(breed: HorseBreed): HorseStallImage {
  const breedName = typeof breed === 'string' ? breed : breed?.name;
  return { kind: 'standIn', src: stallStandIns[resolveBreedCategory(breedName)] };
}

/**
 * The picture for a horse in its stall: her own color picture, else the cut-out of
 * the picture the roster shows, or the stand-in when there is none.
 *
 * @param imageUrl - the horse's stored portrait URL, in any form
 * @param breed    - the horse's breed name or breed object
 */
export function getHorseStallImage(
  imageUrl: string | null | undefined,
  breed: HorseBreed
): HorseStallImage {
  const storedUrl = imageUrl?.trim();
  const breedName = (typeof breed === 'string' ? breed : breed?.name)?.trim();
  const stored = storedUrl ? findCutOut(storedUrl) : null;
  if (stored) return { kind: 'cutOut', src: stored };

  // Without a breed name getHorseImage would answer with some other breed's picture.
  const cutOut = breedName ? findCutOut(getHorseImage(storedUrl, breedName)) : null;
  return cutOut ? { kind: 'cutOut', src: cutOut } : getStallStandIn(breedName);
}

/**
 * The cut-out of the painting of exactly this breed, or null when the breed has
 * not been painted: the stall then stays empty (Q-DESK-984 C) instead of showing
 * a horse of another breed.
 */
export function getBreedCutOut(breedName: string | null | undefined): string | null {
  const painting = getBreedPainting(breedName);
  return painting ? findCutOut(painting) : null;
}
