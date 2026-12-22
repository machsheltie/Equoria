/**
 * New riders in the shared riders-for-hire pool (Equoria-cs5sh.4; owner rulings Q-DESK-873 B
 * and Q-DESK-979 A: 20 waiting, 5 of each personality).
 *
 * A new rider is a pool row nobody has ever hired (`hiredAt` NULL). Hiring one makes its
 * replacement, of the same personality, in the hire's own transaction
 * (riderFreeAgentController.mjs), so the number waiting never drops. A rider let go and
 * waiting again is extra: hiring it adds nobody.
 *
 * LOCKS. createNewcomerTx only inserts rows nobody else can see yet, so it waits for no one
 * and can run last in any transaction. fillRiderPool takes one advisory lock of its own and
 * no row lock. It needs none against a hire: the hired rider leaves and its replacement
 * arrives in one commit, and the count is one statement, so it sees both or neither.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';
import { newRidersPerPersonality, riderPersonalities } from '../config/riderConfig.mjs';
import { riderFreeAgentWhere } from './riderFreeAgentPool.mjs';
import {
  drawRiderStartAge,
  ensureRiderRetirementSchedule,
} from './riderRetirementScheduleService.mjs';

/** The pool's riders nobody has ever hired. */
export const riderNewcomerWhere = Object.freeze({ ...riderFreeAgentWhere, hiredAt: null });

// Cron jobs lock on their own names in the same key space (utils/cronLock.mjs), and hold
// that lock while their work runs in another transaction. A cron job named exactly this
// would make the fill it runs wait for itself.
const fillLockKey = jobNameToLockKey('riderPool:newcomers');

// An empty pool takes about 160 short queries, and a second fill also waits for the first:
// more than Prisma's default 5 seconds may allow.
const fillTimeoutMs = 30 * 1000;

const firstNames = Object.freeze([
  'Alex',
  'Jordan',
  'Casey',
  'Morgan',
  'Riley',
  'Avery',
  'Quinn',
  'Sage',
  'Blake',
  'Cameron',
  'Dakota',
  'Emery',
  'Finley',
  'Harper',
  'Hayden',
  'Jamie',
  'Kendall',
  'Logan',
  'Parker',
  'Peyton',
  'Reese',
  'River',
  'Rowan',
  'Skyler',
  'Taylor',
  'Drew',
  'Ellis',
  'Kai',
  'Remy',
  'Shay',
]);

const lastNames = Object.freeze([
  'Anderson',
  'Brooks',
  'Carter',
  'Davis',
  'Evans',
  'Foster',
  'Garcia',
  'Harris',
  'Johnson',
  'Kelly',
  'Lewis',
  'Miller',
  'Nelson',
  'Parker',
  'Roberts',
  'Smith',
  'Taylor',
  'Turner',
  'Walker',
  'Wilson',
  'Young',
  'Adams',
  'Baker',
  'Clark',
  'Cooper',
  'Edwards',
  'Fisher',
  'Green',
  'Hall',
  'Hill',
  'King',
  'Lee',
  'Moore',
  'Phillips',
  'Reed',
  'Scott',
]);

const pickOne = list => list[Math.floor(Math.random() * list.length)];

export const generateFirstName = () => pickOne(firstNames);
export const generateLastName = () => pickOne(lastNames);

// Every new rider is a Rookie, so every bio is a newcomer's, and none names a discipline
// (q283: disciplines are learned through growth).
export function generateBio(firstName) {
  const bios = [
    `${firstName} is new to competitive riding but brings natural talent and enthusiasm.`,
    `Fresh from training, ${firstName} is eager to prove themselves on the circuit.`,
  ];
  return bios[Math.floor(Math.random() * bios.length)];
}

/** A name no rider waiting in the pool has; any name once every pair is taken. */
async function drawNewcomerNameTx(tx) {
  const waiting = await tx.rider.findMany({
    where: riderFreeAgentWhere,
    select: { firstName: true, lastName: true },
  });
  const taken = new Set(waiting.map(rider => `${rider.firstName} ${rider.lastName}`));
  const free = firstNames.flatMap(firstName =>
    lastNames
      .filter(lastName => !taken.has(`${firstName} ${lastName}`))
      .map(lastName => ({ firstName, lastName })),
  );
  return free.length > 0
    ? pickOne(free)
    : { firstName: generateFirstName(), lastName: generateLastName() };
}

/**
 * Put one new rider in the pool: a Rookie of `personality`, 18-25, with its hidden
 * retirement age and its hidden growth items, all in the caller's transaction.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {{ personality: string }} params
 * @returns {Promise<number>} the new rider's id, and nothing else about it
 */
export async function createNewcomerTx(tx, { personality }) {
  const { firstName, lastName } = await drawNewcomerNameTx(tx);
  const { id } = await tx.rider.create({
    data: {
      firstName,
      lastName,
      personality,
      starLevel: 'rookie',
      bio: generateBio(firstName),
      startAge: drawRiderStartAge(),
      userId: null,
      freeAgentSince: new Date(),
      hiredAt: null,
    },
    select: { id: true },
  });
  await ensureRiderRetirementSchedule(tx, id);
  await ensureGrowthProfileTx(tx, 'rider', id);
  return id;
}

/**
 * Top the pool up to `newRidersPerPersonality` new riders of each personality. Never
 * removes one. Two fills at once make no more than one would: the second waits for the
 * first to commit, then counts.
 *
 * @returns {Promise<number>} how many riders it made
 */
export async function fillRiderPool() {
  const made = await prisma.$transaction(
    async tx => {
      // $executeRaw: the lock function returns void, which $queryRaw cannot read.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${fillLockKey}::bigint)`;
      // A statement of its own, so it sees what the fill it waited for committed.
      const groups = await tx.rider.groupBy({
        by: ['personality'],
        where: riderNewcomerWhere,
        _count: { _all: true },
      });
      const waiting = new Map(groups.map(group => [group.personality, group._count._all]));
      let created = 0;
      for (const personality of riderPersonalities) {
        for (let n = waiting.get(personality) ?? 0; n < newRidersPerPersonality; n += 1) {
          await createNewcomerTx(tx, { personality });
          created += 1;
        }
      }
      return created;
    },
    { timeout: fillTimeoutMs },
  );
  logger.info(`[riderPoolNewcomers] Added ${made} new riders to the pool`);
  return made;
}
