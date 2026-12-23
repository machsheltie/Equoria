/**
 * New riders in the shared riders-for-hire pool (Equoria-cs5sh.4; owner rulings Q-DESK-873 B
 * and Q-DESK-979 A: 20 waiting, 5 of each personality).
 *
 * A new rider is a pool row nobody has ever hired (`hiredAt` NULL). Hiring one makes its
 * replacement, of the same personality, in the hire's own transaction
 * (riderFreeAgentController.mjs), so the number waiting never drops. A rider let go and
 * waiting again is extra: hiring it adds nobody.
 *
 * Every Monday (Eastern) the new riders who have waited 7 days or more move on and others
 * arrive (rotateRiderPool, Equoria-cs5sh.11). A rider who was let go never moves on.
 *
 * LOCKS. createNewcomerTx only inserts rows nobody else can see yet, so it waits for no one
 * and can run last in any transaction. fillRiderPool takes one advisory lock of its own and
 * no row lock. It needs none against a hire: the hired rider leaves and its replacement
 * arrives in one commit, and the count is one statement, so it sees both or neither.
 * rotateRiderPool takes the same advisory lock, then the rows of the riders it removes. A
 * hire never takes that lock and holds only one rider's row, so the two cannot deadlock:
 * whichever has the row first wins. A removal that waited reads the row again and leaves a
 * hired rider alone; a hire that waited finds no rider and charges nothing.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { gameDayIndex, startOfGameDayIndex, startOfGameWeek } from '../../../utils/gameTime.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';
import {
  newRiderChangeWeekday,
  newRiderWaitDays,
  newRidersPerPersonality,
  riderPersonalities,
} from '../config/riderConfig.mjs';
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

/** One fill or change at a time: a second one waits for the first to commit. */
async function lockPoolTx(tx) {
  // $executeRaw: the lock function returns void, which $queryRaw cannot read.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${fillLockKey}::bigint)`;
}

/** Make the new riders that are missing, under lockPoolTx. */
async function topUpPoolTx(tx) {
  // A statement of its own, so it sees what the transaction it waited for committed.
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
      await lockPoolTx(tx);
      return topUpPoolTx(tx);
    },
    { timeout: fillTimeoutMs },
  );
  logger.info(`[riderPoolNewcomers] Added ${made} new riders to the pool`);
  return made;
}

/**
 * A new rider who arrived before this instant moves on: they had waited
 * `newRiderWaitDays` game days or more on the latest change day (Monday) at or before
 * `now`. Counted in Eastern calendar days, so neither the minute the job ran at nor a
 * daylight-saving change keeps a rider a week longer. It moves only once a week, so a run
 * later in the week makes up a missed Monday and another run removes nobody.
 */
function moveOnBefore(now) {
  const changeDay = gameDayIndex(startOfGameWeek(now, newRiderChangeWeekday));
  return startOfGameDayIndex(changeDay - newRiderWaitDays + 1);
}

/**
 * Remove the new riders who have waited long enough and top the pool up, in one
 * transaction. Their retirement schedule and growth profile go with them (cascade).
 *
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ removed: number, added: number }>}
 */
export async function rotateRiderPool({ now = new Date() } = {}) {
  const before = moveOnBefore(now);
  const result = await prisma.$transaction(
    async tx => {
      await lockPoolTx(tx);
      // The whole guard is in the delete itself, so a row a hire changed while this
      // statement waited for it is read again and left alone. Payments and assignments
      // go with a deleted rider, so a rider who has any is never one to delete.
      const { count } = await tx.rider.deleteMany({
        where: {
          userId: null,
          hiredAt: null,
          retired: false,
          freeAgentSince: { lt: before },
          salaryPayments: { none: {} },
          assignments: { none: {} },
        },
      });
      return { removed: count, added: await topUpPoolTx(tx) };
    },
    { timeout: fillTimeoutMs },
  );
  logger.info(
    `[riderPoolNewcomers] ${result.removed} new riders moved on, ${result.added} arrived`,
  );
  return result;
}
