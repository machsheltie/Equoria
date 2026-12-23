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
import {
  getBreedPainting,
  getHorseImage,
  resolveBreedCategory,
  type BreedCategory,
} from './breed-images';

type HorseBreed = string | { id?: number; name?: string; description?: string } | null | undefined;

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

/** Portrait name -> how many numbered files it has (name1 ... nameN). */
type CoatPortraits = Record<string, number>;

/** One breed's coat portraits: the names with one file each, and those with several. */
function coatPortraits(oneEach: string, several: CoatPortraits = {}): CoatPortraits {
  return {
    ...Object.fromEntries(
      oneEach
        .trim()
        .split(/\s+/)
        .map((name) => [name, 1])
    ),
    ...several,
  };
}

/** Coat portraits with a cut-out, by portrait folder. */
const coatCutOuts = new Map<string, CoatPortraits>([
  [
    '/images/breeds/american_saddlebred',
    coatPortraits(
      `
    standardbay mahoganybay goldenbay bloodbay copperbay honeybay wildbay
    standardchestnut redchestnut darkchestnut liverchestnut lightchestnut goldenchestnut
    nonfadingblack fadingblack smokyblack
    goldenbuckskin classicbuckskin buttermilkbuckskin copperbuckskin sealbuckskin wildbuckskin
    classicpalomino goldenpalomino lightpalomino darkpalomino chocolatepalomino isabellapalomino
    cremello perlino sealperlino wildperlino smokycream
    standardsealbrown darksealbrown lightsealbrown blacksealbrown mahoganysealbrown
    chocolatesealbrown sealskin
    goldchampagne classicchampagne amberchampagne wildamberchampagne sablechampagne
    goldcreamchampagne classiccreamchampagne ambercreamchampagne wildambercreamchampagne
    sablecreamchampagne ivorychampagne
    silverbay silverblack silverbuckskin silverseal silversmokyblack silverperlino
    silversmokycream silveramberchampagne silverclassicchampagne silversablechampagne
    silverambercreamchampagne silverclassiccreamchampagne silversablecreamchampagne
    silverivorychampagne
    compounddominantwhite
    `,
      {
        dapplegrey: 4,
        lightdapplegrey: 4,
        fleabittengrey: 4,
        whitegrey: 4,
        rosegrey: 6,
        steelgrey: 2,
        dominantwhite: 2,
      }
    ),
  ],
  [
    '/images/breeds/morgan',
    coatPortraits(
      `
    bloodbay copperbay goldenbay honeybay mahoganybay
    standardbay wildbay fadingblack nonfadingblack buttermilkbuckskin
    classicbuckskin copperbuckskin goldenbuckskin sealbuckskin wildbuckskin
    darkchestnut goldenchestnut lightchestnut liverchestnut redchestnut
    standardchestnut cremello perlino sealperlino sealskin
    smokyblack smokycream wildperlino baydun cremellodun
    dunalino dunskin grulla perlinodun reddun
    sealbrowndunskin sealdun smokycreamdun smokygrulla fleabittengrey
    lightdapplegrey rosegrey steelgrey whitegrey
    baydunroan bayroan blueroan buckskinroan grullaroan
    palominoroan perlinoroan reddunroan redroan sealbrownroan
    blacksealbrown chocolatesealbrown darksealbrown lightsealbrown mahoganysealbrown
    standardsealbrown silverbay silverbaydun silverblack silverbuckskin
    silverdapplegrulla silverdunskin silvergrulla silverperlino silverseal
    silversealbrowndun silversmokyblack silversmokycream
    `,
      {
        dapplegrey: 2,
        chocolatepalomino: 2,
        classicpalomino: 3,
        darkpalomino: 2,
        goldenpalomino: 2,
        isabellapalomino: 2,
        lightpalomino: 2,
        silverbayroan: 2,
        silverblueroan: 2,
      }
    ),
  ],
  [
    '/images/breeds/adaev',
    coatPortraits(`
    bloodbay copperbay goldenbay honeybay mahoganybay
    standardbay wildbay fadingblack nonfadingblack buttermilkbuckskin
    classicbuckskin copperbuckskin goldenbuckskin sealbuckskin wildbuckskin
    darkchestnut goldenchestnut lightchestnut liverchestnut redchestnut
    standardchestnut cremello perlino sealperlino sealskin
    smokyblack smokycream wildperlino baydun cremellodun
    dunalino dunskin grulla perlinodun reddun
    sealbrowndunskin sealdun smokycreamdun smokygrulla dapplegrey
    fleabittengrey lightdapplegrey rosegrey steelgrey whitegrey
    chocolatepalomino classicpalomino darkpalomino goldenpalomino isabellapalomino
    lightpalomino baydunroan bayroan blueroan buckskinroan
    grullaroan palominoroan perlinoroan reddunroan redroan
    sealbrownroan blacksealbrown chocolatesealbrown darksealbrown lightsealbrown
    mahoganysealbrown standardsealbrown
    `),
  ],
  [
    '/images/breeds/abyssinian',
    coatPortraits(`
    bloodbay copperbay goldenbay honeybay mahoganybay
    standardbay wildbay fadingblack nonfadingblack buttermilkbuckskin
    classicbuckskin copperbuckskin goldenbuckskin sealbuckskin wildbuckskin
    darkchestnut goldenchestnut lightchestnut liverchestnut redchestnut
    standardchestnut cremello perlino sealperlino sealskin
    smokyblack smokycream wildperlino baydun cremellodun
    dunalino dunskin grulla perlinodun reddun
    sealbrowndunskin sealdun smokycreamdun smokygrulla dapplegrey
    fleabittengrey lightdapplegrey rosegrey steelgrey whitegrey
    chocolatepalomino classicpalomino darkpalomino goldenpalomino isabellapalomino
    lightpalomino baydunroan bayroan blueroan buckskinroan
    grullaroan palominoroan perlinoroan reddunroan redroan
    sealbrownroan blacksealbrown chocolatesealbrown darksealbrown lightsealbrown
    mahoganysealbrown standardsealbrown
    `),
  ],
  [
    '/images/breeds/abacoBarb',
    coatPortraits(`
    bloodbay copperbay goldenbay honeybay mahoganybay
    standardbay wildbay fadingblack nonfadingblack darkchestnut
    goldenchestnut lightchestnut liverchestnut redchestnut standardchestnut
    bayroan blueroan redroan sealbrownroan blacksealbrown
    chocolatesealbrown darksealbrown lightsealbrown mahoganysealbrown standardsealbrown
    `),
  ],
  [
    '/images/breeds/abaga',
    coatPortraits(`
    fadingblack nonfadingblack sealskin blacksealbrown chocolatesealbrown
    darksealbrown lightsealbrown mahoganysealbrown standardsealbrown
    `),
  ],
]);

/** The portrait folder at this path, whatever its capitals: a stored URL may differ. */
function findCoatFolder(folder: string): string | undefined {
  return [...coatCutOuts.keys()].find((path) => path.toLowerCase() === folder.toLowerCase());
}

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

  const folder = match[1];
  const file = match[2].toLowerCase();
  if (folder === undefined) {
    const cutOut = `${breedFolder}cutout/${file}.webp`;
    return breedCutOuts.has(cutOut) ? cutOut : null;
  }
  const coatFolder = findCoatFolder(`${breedFolder}${folder}`);
  return coatFolder && hasCoatCutOut(coatFolder, file)
    ? `${coatFolder.replace(breedFolder, `${breedFolder}coatCutOuts/`)}/${file}.webp`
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

/** True when the picture is this horse's own coat, not a picture of its breed. */
export function isOwnPortrait(image: HorseStallImage): boolean {
  return image.kind === 'cutOut' && image.src.startsWith(`${breedFolder}coatCutOuts/`);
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
