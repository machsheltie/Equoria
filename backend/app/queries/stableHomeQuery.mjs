/**
 * What Stable Home shows of the player's own horses (application query layer;
 * Equoria-7ho8q.3; owner ruling Q-DESK-848 A).
 *
 * `openings`: the three stall openings. Last night's standouts first, ranked by the
 * total Horse Points each horse earned that night (stored on the result, never worked
 * out again), ties by best placing, then name. A night runs from the most recent 3:00 AM
 * Eastern, when the night shows run, until the next. Spare openings go to residents:
 * other horses of hers, picked once per Eastern day, with no rank and no points.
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
 * The number of database reads does not depend on the size of the stable. The result
 * read names its columns: `scoreInputs` is staff-only and never leaves the database.
 */
import { createHash } from 'node:crypto';
import prisma from '../../../packages/database/prismaClient.mjs';
import { msPerHour } from '../../constants/time.mjs';
import { getHorseAgeYears, liveHorseSex } from '../../utils/horseAge.mjs';
import {
  gameDateKey,
  gameDateParts,
  gameDayIndex,
  startOfGameDayIndex,
} from '../../utils/gameTime.mjs';
import { getPendingStudRequestsForDams, mareBreedingRefusal } from '../../modules/horses/index.mjs';
import { competitionDisciplines } from '../../modules/competition/index.mjs';

const openingCount = 3;

/** The Eastern hour the night shows run (services/jobs/nightlyShowExecutionJob.mjs). */
const nightShowsHour = 3;

const horseSelect = Object.freeze({
  id: true,
  name: true,
  sex: true,
  age: true,
  dateOfBirth: true,
  imageUrl: true,
  breedId: true,
  breed: { select: { name: true } },
  // What the mare-side breeding rules read.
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

/**
 * The most recent 3:00 AM Eastern at or before `now`. Counted back from the midnight
 * that ends the day: the clocks change at 2:00, so 3:00 to midnight is always 21 hours.
 *
 * @param {Date} now
 * @returns {Date}
 */
export function lastNightStart(now) {
  const day = gameDayIndex(now) - (gameDateParts(now).hour < nightShowsHour ? 1 : 0);
  return new Date(startOfGameDayIndex(day + 1).getTime() - (24 - nightShowsHour) * msPerHour);
}

/** Her horses that placed last night, best first: `{ horse, points, bestPlacement }`. */
function rankStandouts(horses, results) {
  const horseById = new Map(horses.map(horse => [horse.id, horse]));
  const nightByHorse = new Map();
  for (const { horseId, placement, horsePointsAwarded } of results) {
    const horse = horseById.get(horseId);
    if (!horse) {
      continue; // sold since: the opening would lead to someone else's horse
    }
    const night = nightByHorse.get(horseId) ?? { horse, points: 0, bestPlacement: placement };
    night.points += horsePointsAwarded ?? 0;
    night.bestPlacement = Math.min(night.bestPlacement, placement);
    nightByHorse.set(horseId, night);
  }
  return [...nightByHorse.values()].sort(
    (a, b) =>
      b.points - a.points ||
      a.bestPlacement - b.bestPlacement ||
      a.horse.name.localeCompare(b.horse.name, 'en') ||
      a.horse.id - b.horse.id,
  );
}

/** `horses` in an order that is random from day to day but the same all Eastern day. */
function shuffledForDay(horses, now) {
  const day = gameDateKey(now);
  const drawOf = ({ id }) => createHash('sha256').update(`${day}:${id}`).digest('hex');
  return horses
    .map(horse => ({ horse, draw: drawOf(horse) }))
    .sort((a, b) => (a.draw < b.draw ? -1 : 1))
    .map(({ horse }) => horse);
}

function openingOf(horse, now, { rank = null, points = null } = {}) {
  return {
    id: horse.id,
    name: horse.name,
    sex: liveHorseSex(horse, now),
    age: getHorseAgeYears(horse.dateOfBirth, now),
    breed: horse.breed?.name ?? null,
    imageUrl: horse.imageUrl ?? null,
    rank,
    points,
  };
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
 * @returns {Promise<{ openings: object[], breedableMareIds: number[], enteredShows: object[] }>}
 */
export async function getStableHome(userId, now = new Date(), client = prisma) {
  const [horses, results, enteredShows] = await Promise.all([
    client.horse.findMany({ where: { userId }, orderBy: { id: 'asc' }, select: horseSelect }),
    client.competitionResult.findMany({
      where: {
        entrantUserId: userId,
        runDate: { gte: lastNightStart(now), lte: now },
        placement: { not: null }, // a withdrawn entry has a result row but no placing
      },
      select: { horseId: true, placement: true, horsePointsAwarded: true },
    }),
    enteredShowsOf(userId, client),
  ]);

  const standouts = rankStandouts(horses, results).slice(0, openingCount);
  const standoutIds = new Set(standouts.map(({ horse }) => horse.id));
  const residents = shuffledForDay(
    horses.filter(horse => !standoutIds.has(horse.id)),
    now,
  ).slice(0, openingCount - standouts.length);

  return {
    openings: [
      ...standouts.map(({ horse, points }, i) => openingOf(horse, now, { rank: i + 1, points })),
      ...residents.map(horse => openingOf(horse, now)),
    ],
    breedableMareIds: await breedableMareIdsOf(horses, now, client),
    enteredShows,
  };
}
