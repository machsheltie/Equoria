/**
 * What the stable page reads of the player's own stable beside the horse list
 * (application query layer; Equoria-7ho8q.3, Q-DESK-1108 A).
 *
 * `breedableMareIds`: her mares that pass every mare-side breeding rule now and are not
 * held by a pending stud request (S-Q4).
 *
 * `enteredShows` (Equoria-7ho8q.6.2, the Almanac of the Q-DESK-1108 page): every show not
 * yet run that she has entered, soonest first, with how many horses she entered. Only an
 * `open` show has not run; a show held for broken data is `closed`. The entry is the
 * entrant's even after the horse is sold (q256), and goes with a deleted horse.
 * `runDate` is the stored instant when entries close. The show runs at the next 3:00 AM
 * Eastern, on the day scheduledRunDayIndex gives (competition/rules/conformationShowRules).
 *
 * The number of database reads does not depend on the size of the stable.
 */
import prisma from '../../../packages/database/prismaClient.mjs';
import { getPendingStudRequestsForDams, mareBreedingRefusal } from '../../modules/horses/index.mjs';
import { competitionDisciplines } from '../../modules/competition/index.mjs';

/** What the mare-side breeding rules read. */
const horseSelect = Object.freeze({
  id: true,
  name: true,
  sex: true,
  dateOfBirth: true,
  breedId: true,
  breed: { select: { name: true } },
  healthStatus: true,
  lastFedDate: true,
  hungerSince: true,
  lastVettedDate: true,
  lastBredDate: true,
  inFoalSinceDate: true,
});

/** The show types a player knows by their own name; any other show goes by its discipline. */
const showTypeNames = new Map([
  ['conformation', 'Conformation Show'],
  ['parade', 'Parade'],
]);

const spellingKey = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const disciplineBySpelling = new Map(competitionDisciplines.map(name => [spellingKey(name), name]));

/** What the player reads for a show's discipline; never a stored code (Equoria-bdpvw). */
function disciplineNameOf({ showType, discipline }) {
  return (
    showTypeNames.get(showType) ??
    disciplineBySpelling.get(spellingKey(discipline)) ??
    'Another Discipline'
  );
}

async function breedableMareIdsOf(horses, now, client) {
  const mares = horses.filter(horse => {
    const refusal = mareBreedingRefusal(horse, now);
    if (refusal?.kind === 'server') {
      // The breed data did not load: an error, never "no breedable mares".
      throw new Error(refusal.message);
    }
    return refusal === null;
  });
  const pendingByDam = await getPendingStudRequestsForDams(
    mares.map(mare => mare.id),
    client,
  );
  return mares.filter(mare => !pendingByDam.has(mare.id)).map(mare => mare.id);
}

/** One database statement, whatever the number of horses or shows. */
async function enteredShowsOf(userId, client) {
  const shows = await client.show.findMany({
    where: { status: 'open', entries: { some: { userId } } },
    orderBy: [{ runDate: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      discipline: true,
      showType: true,
      runDate: true,
      _count: { select: { entries: { where: { userId } } } },
    },
  });
  return shows.map(show => ({
    showId: show.id,
    name: show.name,
    discipline: disciplineNameOf(show),
    showType: show.showType,
    runDate: show.runDate,
    horseCount: show._count.entries,
  }));
}

/**
 * @param {string} userId - the signed-in player
 * @param {Date} [now]
 * @param {object} [client] - a Prisma client
 * @returns {Promise<{ breedableMareIds: number[], enteredShows: object[] }>}
 */
export async function getStableHome(userId, now = new Date(), client = prisma) {
  const [horses, enteredShows] = await Promise.all([
    client.horse.findMany({ where: { userId }, orderBy: { id: 'asc' }, select: horseSelect }),
    enteredShowsOf(userId, client),
  ]);
  return { breedableMareIds: await breedableMareIdsOf(horses, now, client), enteredShows };
}
