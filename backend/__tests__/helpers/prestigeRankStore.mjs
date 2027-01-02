/**
 * Stored Prestige results and ranks for the suites that need a real career in the database
 * (Equoria-jyf8c.5). Each result handed to seedLedger becomes one ledger row of the horse at a
 * finished show of its own, written straight into the ledger and never judged: what a horse looks
 * like when its shows settled before ranks existed.
 */

import { randomBytes } from 'node:crypto';
import prisma from '../../../packages/database/prismaClient.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { createTestHorse } from './createTestHorse.mjs';
import { createCleanupTracker } from './failLoudCleanup.mjs';

const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const tag = () => randomBytes(5).toString('hex');

/** For afterEach: a leak fails the suite long before it troubles the machine. */
export function checkMemory() {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
}

/**
 * Write `results` as the horse's next ledger rows, in the order given.
 *
 * @param {string} prefix - TestFixture-... name prefix of the shows
 * @param {number[]} showIds - the suite's shows; deleting them deletes the rows
 * @param {number} horseId
 * @param {Array<{ showType: string, discipline: string, eventClass: string,
 *   prestigeOccurrenceKey: string|null, placement: number, prestigeValid: boolean, points: number,
 *   settledAt: Date }>} results
 * @returns {Promise<number[]>} the ids of the ledger rows
 */
export async function seedLedger(prefix, showIds, horseId, results) {
  const run = tag();
  const shows = await prisma.show.createManyAndReturn({
    data: results.map(({ showType, discipline, settledAt }, index) => ({
      name: `${prefix}-seed-${run}-${index}`,
      discipline,
      showType,
      entryFee: 0,
      levelMin: 1,
      levelMax: 1,
      prize: 0,
      runDate: settledAt,
      status: 'completed',
    })),
    select: { id: true, name: true },
  });
  showIds.push(...shows.map(({ id }) => id));
  const showIdOf = new Map(shows.map(({ id, name }) => [name, id]));
  await prisma.horsePrestigeEvent.createMany({
    data: results.map((row, index) => ({
      horseId,
      showId: showIdOf.get(`${prefix}-seed-${run}-${index}`),
      discipline: row.discipline,
      showType: row.showType,
      eventClass: row.eventClass,
      eventLevel: 1,
      fieldSize: 5,
      distinctOwnerCount: row.prestigeValid ? 5 : 4,
      placement: row.placement,
      prestigeValid: row.prestigeValid,
      placementBase: 0,
      levelWeight: 1,
      eventClassWeight: 1,
      basePrestige: row.points,
      repeatWinBonus: 0,
      streakBefore: 0,
      streakAfter: 0,
      prestigeAwarded: row.points,
      rulesVersion: 'seeded',
      settledAt: row.settledAt,
      prestigeOccurrenceKey: row.prestigeOccurrenceKey && `${row.prestigeOccurrenceKey}/${run}`,
    })),
  });
  const rows = await prisma.horsePrestigeEvent.findMany({
    where: { horseId },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  return rows.slice(-results.length).map(({ id }) => id);
}

/** The horse's stored ranks, whole, in the order they were written. */
export const ranksOf = horseId =>
  prisma.horsePrestigeRank.findMany({ where: { horseId }, orderBy: { id: 'asc' } });

/** The same, as `scope rank`. */
export const rankNamesOf = async horseId =>
  (await ranksOf(horseId)).map(r => `${r.scopeKey} ${r.rank}`);

/** What a rank says, without when it was written, when its owner was told and under which number. */
export const factsOf = ranks =>
  ranks.map(({ id: _id, createdAt: _createdAt, ownerToldAt: _ownerToldAt, ...facts }) => facts);

/** Players with horses for a suite that runs no shows. @param {string} prefix - TestFixture-... */
export function createPrestigeStable(prefix) {
  const ids = { user: [], horse: [], show: [] };

  async function makePlayer() {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `TFjyf8c5-${tag()}`,
        email: `${prefix}-${tag()}@test.local`,
        password: 'irrelevant-hash',
        firstName: 'Prestige',
        lastName: 'Owner',
      },
    });
    ids.user.push(user.id);
    return user;
  }

  const makeHorse = owner =>
    createTestHorse(
      prisma,
      {
        name: `${prefix}-${tag()}`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(7),
        age: 7,
        userId: owner.id,
      },
      ids.horse,
    );

  const seed = (horse, ...results) => seedLedger(prefix, ids.show, horse.id, results);

  async function cleanup() {
    const tracker = createCleanupTracker();
    const byId = list => ({ where: { id: { in: list } } });
    tracker.add(() => prisma.show.deleteMany(byId(ids.show)), 'show'); // ledger rows go with it
    tracker.add(() => prisma.horse.deleteMany(byId(ids.horse)), 'horse'); // ranks go with it
    tracker.add(() => prisma.user.deleteMany(byId(ids.user)), 'user');
    await tracker.run();
  }

  return { ids, makePlayer, makeHorse, seed, cleanup };
}
