/**
 * The breed registry books (Equoria-2xni0.1): every breed has one, and a horse is in its own
 * breed's book from birth. No player registers a horse, nothing is paid and nothing is stored
 * (Q-DESK-764 A). Two reads: the books of the breeds a player keeps, and one breed's book.
 *
 * A book's champions are the breed's horses with one of the two highest Conformation titles.
 * The entry is the studbook's, public facts only: the coat genes are read on the server, for the
 * white pattern's word and the Camarillo rule, and never sent. Neither is a breed's own profile.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { findKeysetPage } from '../../../utils/paginationHelper.mjs';
import { camarilloRegistrationStatus } from './camarilloRegistration.mjs';
import { studbookEntryOf } from './horseRouteQueries.mjs';

/**
 * The Conformation titles, highest first. They are competition's (`titleThresholds`), which this
 * module cannot import; backend/__tests__/breedRegistryTitles.test.mjs holds the two lists together.
 */
export const conformationTitlesHighestFirst = Object.freeze([
  'Grand Champion',
  'Champion',
  'Distinguished',
  'Noteworthy',
]);

/** Q-DESK-764: only these two make a horse a champion of its breed. */
export const registryChampionTitles = Object.freeze(conformationTitlesHighestFirst.slice(0, 2));

const championsPerPage = 24;

/** What `isInBreedRegistry` and `studbookEntryOf` read. */
const registryHorseSelect = Object.freeze({
  id: true,
  name: true,
  sex: true,
  age: true,
  dateOfBirth: true,
  breedId: true,
  phenotype: true,
  colorGenotype: true,
  imageUrl: true,
  currentTitle: true,
  breed: { select: { name: true } },
  hallOfFameInduction: { select: { id: true } },
});

/**
 * Whether a horse is in its breed's registry. The one rule for everything a registry does: its
 * book, its breeders' standing and its Registry Championship. A horse without a breed is in none.
 * A Camarillo White Horse that is not white is not registered (Q-DESK-753).
 *
 * @param {{ breedId: number|null, breed: { name: string }|null, colorGenotype: object|null }} horse
 *   all three must have been read: a missing one would let every horse in
 * @returns {boolean}
 */
export function isInBreedRegistry(horse) {
  const { breedId, breed, colorGenotype } = horse;
  if (breedId === undefined || breed === undefined || colorGenotype === undefined) {
    throw new Error('isInBreedRegistry needs breedId, breed and colorGenotype');
  }
  return breedId !== null && camarilloRegistrationStatus(horse) !== 'ineligible';
}

/**
 * Whose registry each of these horses is in, read once for any number of shows (Equoria-2xni0.6).
 * Works with the prisma client or a tx client.
 *
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<(horseId: number) => number|null|undefined>} the breed's id, null for a horse
 *   in no registry, undefined for one that was not read
 */
export async function loadRegistryBreeds(db, horseIds) {
  const horses =
    horseIds.length > 0
      ? await db.horse.findMany({
          where: { id: { in: horseIds } },
          select: {
            id: true,
            breedId: true,
            colorGenotype: true,
            breed: { select: { name: true } },
          },
        })
      : [];
  const breeds = new Map(
    horses.map(horse => [horse.id, isInBreedRegistry(horse) ? horse.breedId : null]),
  );
  return horseId => breeds.get(horseId);
}

/** The higher Conformation title first, then the lowest id. */
function byTitleThenId(a, b) {
  const place = ({ currentTitle }) => {
    const index = conformationTitlesHighestFirst.indexOf(currentTitle);
    return index === -1 ? conformationTitlesHighestFirst.length : index;
  };
  return place(a) - place(b) || a.id - b.id;
}

/**
 * The books of the breeds a player keeps, by breed name, each led by one of their own horses.
 *
 * @param {string} userId
 * @param {{ client?: object }} [options]
 * @returns {Promise<Array<{ id: number, name: string, horse: object }>>} id and name: the breed's
 */
export async function listRegistryBooksOfPlayer(userId, { client = prisma } = {}) {
  const horses = await client.horse.findMany({
    where: { userId, breedId: { not: null } },
    select: registryHorseSelect,
  });
  const byBreed = Map.groupBy(horses.filter(isInBreedRegistry), horse => horse.breedId);
  return [...byBreed]
    .map(([id, own]) => {
      const [leader] = own.toSorted(byTitleThenId);
      return { id, name: leader.breed.name, horse: studbookEntryOf(leader) };
    })
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/**
 * One breed's book: the breed and a page of its champions, Grand Champions first.
 *
 * Sorted by title, never by points: the page marker carries its sort values, so it would tell
 * them. Horses outside the registry are taken out after the page is read and the marker stays
 * that of the last row read, so such a page can be shorter than the others.
 *
 * @param {number} breedId
 * @param {{ cursor?: string|null, client?: object }} [options]
 * @returns {Promise<{ id: number, name: string, description: string|null, champions: object[],
 *   pageInfo: { nextCursor: string|null, hasMore: boolean } }|null>} null: no such breed
 * @throws {InvalidCursorError}
 */
export async function getBreedRegistryBook(breedId, { cursor = null, client = prisma } = {}) {
  const breed = await client.breed.findUnique({
    where: { id: breedId },
    select: { id: true, name: true, description: true },
  });
  if (!breed) {
    return null;
  }
  const { items, pageInfo } = await findKeysetPage(args => client.horse.findMany(args), {
    where: { breedId, currentTitle: { in: [...registryChampionTitles] } },
    // 'Grand Champion' comes after 'Champion' in the alphabet, so descending is highest first.
    sort: [
      { key: 'currentTitle', dir: 'desc', type: 'string' },
      { key: 'id', dir: 'asc', type: 'int' },
    ],
    limit: championsPerPage,
    cursor,
    extra: { select: registryHorseSelect },
  });
  return { ...breed, champions: items.filter(isInBreedRegistry).map(studbookEntryOf), pageInfo };
}
