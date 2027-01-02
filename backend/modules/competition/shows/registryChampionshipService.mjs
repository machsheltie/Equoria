/**
 * Opens the month's Registry Championships, one for each breed that has the field (Equoria-2xni0.6).
 *
 * Owner rulings: once a month, "for each breed where five different players own a horse that could
 * enter in the same age class" (Q-DESK-1082 B), on the month's first Monday (Q-DESK-1245 A).
 *
 * "Could enter" is the horse's breed registry, its Conformation rank and its age, by the rules its
 * entry meets, and a player who is not banned: a banned account is refused on every request
 * (authenticateToken), so it could not enter. A frozen player still counts toward the five,
 * because a freeze ends. Health, the groom and the player's coins change from day to day and are
 * not looked at.
 *
 * A call later in the same week is a catch-up. It opens what an earlier call could not, and counts
 * again, so it also opens a breed that has come to five players since Monday; that show still gets
 * its seven days. A show that has opened stays, whoever owns the horses or is banned afterwards.
 *
 * Each show is stored as any major event is (majorEventService.mjs): once for its key, whatever its
 * name or status, in a short transaction of its own.
 *
 * Nothing calls this yet: Equoria-2xni0.8 does, with the first Monday.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { retirementAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { liveAgeBelowClauses } from '../../../utils/horseAge.mjs';
import { isInBreedRegistry } from '../../horses/index.mjs';
import { bannedUserIds } from '../../staff/index.mjs';
import { conformationClassOnShowNight } from '../rules/conformationClassRules.mjs';
import {
  majorEventClosesAt,
  registryChampionshipOf,
  registryChampionshipRanks,
  registryChampionshipsOpenIn,
} from '../rules/majorEventRules.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';
import { openMissingEvents } from './majorEventService.mjs';

/** Q-DESK-1082 B: this many different players, in one age class. */
const playersNeeded = 5;

/**
 * The breeds with enough players for a show that opens now, lowest id first.
 *
 * @param {Date} now
 * @returns {Promise<Array<{ id: number, name: string }>>}
 */
async function breedsWithAField(now) {
  const { scopeKey, ranks } = registryChampionshipRanks;
  const horses = await prisma.horse.findMany({
    where: {
      userId: { not: null },
      breedId: { not: null },
      prestigeRanks: { some: { scopeKey, rank: { in: [...ranks] } } },
      OR: liveAgeBelowClauses(retirementAgeYears, now),
    },
    select: {
      userId: true,
      breedId: true,
      colorGenotype: true,
      age: true,
      dateOfBirth: true,
      breed: { select: { name: true } },
    },
  });
  const banned = await bannedUserIds(
    prisma,
    horses.map(({ userId }) => userId),
  );
  const closeDate = majorEventClosesAt(now);
  const breeds = new Map();
  for (const horse of horses.filter(h => !banned.has(h.userId) && isInBreedRegistry(h))) {
    const { breedId: id, breed, userId } = horse;
    const { key } = conformationClassOnShowNight(horse, closeDate, now);
    const found = breeds.get(id) ?? { id, name: breed.name, playersOfClass: new Map() };
    found.playersOfClass.set(key, (found.playersOfClass.get(key) ?? new Set()).add(userId));
    breeds.set(id, found);
  }
  return [...breeds.values()]
    .filter(({ playersOfClass }) =>
      [...playersOfClass.values()].some(players => players.size >= playersNeeded),
    )
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.id - b.id);
}

/**
 * Open whichever of this game week's Registry Championships are not there yet; nothing in a week
 * that does not begin with the month's first Monday. Safe to run at any time, any number of times,
 * and at once with another run.
 *
 * @param {{ now?: Date, firstMonday: Date|null }} options - now: one fixed moment for the whole
 *   run, for tests; left out, the real clock is read for each show. firstMonday: the first Monday
 *   that counts; null for not set, and then nothing opens
 * @returns {Promise<{ weekStart: Date, opened: object[] }>} the shows this run opened
 * @throws {AggregateError} after every breed was tried, naming each show that did not open
 */
export async function openRegistryChampionships({ now, firstMonday }) {
  const clock = () => now ?? new Date();
  const startedAt = clock();
  const weekStart = startOfShowWeek(startedAt);
  if (!registryChampionshipsOpenIn(weekStart, firstMonday)) {
    return { weekStart, opened: [] };
  }
  const breeds = await breedsWithAField(startedAt);
  const events = breeds.map(breed => registryChampionshipOf({ weekStart, breed }));
  const opened = await openMissingEvents(events, { clock, called: 'Registry Championships' });
  return { weekStart, opened };
}
