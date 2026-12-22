/**
 * Picks the horse picture that stands in the painted stall on the horse page
 * (Equoria-mz0at.1).
 *
 * The stall needs a horse with no background, so every painted portrait has a
 * transparent copy: a breed picture in the `cutout` folder beside it, a coat
 * portrait in `coatCutOuts/<its folder>`, because a portrait folder holds only the
 * paintings themselves (coatImages.test.mjs). The stored imageUrl never
 * changes: the copy is found from the portrait's file name. Each copy is trimmed
 * to six clear pixels round the horse, so in every one the lowest hoof stands six
 * pixels above the bottom edge.
 *
 * Roster cards and shops keep using getHorseImage.
 */
import { getHorseImage, resolveBreedCategory, type BreedCategory } from './breed-images';

type HorseBreed = string | { id?: number; name?: string; description?: string } | null | undefined;

export type HorseStallImage =
  | { kind: 'cutOut'; src: string }
  /** `src: null` means the stall stays empty. */
  | { kind: 'standIn'; src: string | null };

/**
 * THE ONE VALUE TO CHANGE when Stacey answers Q-DESK-984: what stands in the
 * stall for a horse that has no cut-out. `null` leaves the stall empty; a
 * picture path per body shape puts that shape there. (The category-*.svg files
 * are not usable here: they have a solid background and words baked in.)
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
 * Coat portraits with a cut-out: folder -> portrait name -> how many numbered
 * files it has (name1 ... nameN). Names are the files' own, misspelling included.
 */
const saddlebredCutOuts: Record<string, number> = {
  amberchampagne: 2,
  ambercreamchampagne: 2,
  bloodbay: 2,
  buttermilkbuckskin: 2,
  chocolatepalomino: 2,
  classicbuckskin: 2,
  classiccreamchampagne: 2,
  classicpalomino: 2,
  classsicchampagne: 2,
  compounddominantwhite: 1,
  copperbay: 2,
  cremello: 2,
  dapplegrey: 2,
  darkchestnut: 2,
  darkpalomino: 2,
  darksealbrown: 2,
  dominantwhite: 2,
  fadingblack: 2,
  fleabittengrey: 2,
  goldchampagne: 2,
  goldcreamchampagne: 2,
  goldenbay: 2,
  goldenbuckskin: 2,
  goldenchestnut: 2,
  goldenpalomino: 2,
  ivorychampagne: 2,
  lightchestnut: 2,
  lightdapplegrey: 2,
  lightpalomino: 2,
  lightsealbrown: 2,
  liverchestnut: 2,
  mahoganybay: 2,
  nonfadingblack: 2,
  perlino: 2,
  redchestnut: 2,
  rosegrey: 5,
  sablechampagne: 2,
  sablecreamchampagne: 1,
  sealbuckskin: 1,
  sealperlino: 2,
  sealskin: 2,
  smokyblack: 2,
  smokycream: 2,
  standardbay: 2,
  steelgrey: 2,
  whitegrey: 2,
  wildbay: 2,
};
const coatCutOuts = new Map([['/images/breeds/american_saddlebred/', saddlebredCutOuts]]);

function hasCoatCutOut(folder: string, file: string): boolean {
  const match = /^([a-z]+)([1-9]\d*)$/.exec(file);
  const portraits = coatCutOuts.get(folder);
  if (!match || !portraits) return false;
  return Number(match[2]) <= (portraits[match[1]] ?? 0);
}

/** The cut-out made from this portrait, or null when it has none. */
function findCutOut(portraitUrl: string): string | null {
  // Only the path matters: drop a site address in front and a ?query or #hash behind.
  const path = portraitUrl
    .trim()
    .replace(/^(?:https?:)?\/\/[^/]+/i, '')
    .replace(/[?#].*$/, '');
  const match = /^\/?images\/breeds\/(?:([a-z_]+)\/)?([a-z0-9_]+)\.(?:webp|png|jpe?g)$/i.exec(path);
  if (!match) return null;

  const folder = match[1]?.toLowerCase();
  const file = match[2].toLowerCase();
  if (folder === undefined) {
    const cutOut = `${breedFolder}cutout/${file}.webp`;
    return breedCutOuts.has(cutOut) ? cutOut : null;
  }
  const coatFolder = `${breedFolder}${folder}/`;
  return hasCoatCutOut(coatFolder, file)
    ? `${breedFolder}coatCutOuts/${folder}/${file}.webp`
    : null;
}

/** What stands in the stall when there is no cut-out, or when one fails to load. */
export function getStallStandIn(breed: HorseBreed): HorseStallImage {
  const breedName = typeof breed === 'string' ? breed : breed?.name;
  return { kind: 'standIn', src: stallStandIns[resolveBreedCategory(breedName)] };
}

/**
 * The picture for a horse in its stall: the cut-out of the same portrait the
 * roster shows, or the stand-in when that portrait has no cut-out.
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
