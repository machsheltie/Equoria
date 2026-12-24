/**
 * A groom already given its one-week retirement notice is not for hire (Equoria-qct4l), and a
 * hire at the same moment as the notice never leaves a player with an unannounced one.
 *
 * The retirement age is hidden (owner ruling 2026-09-08), so the refusal is word for word the
 * one for a groom that does not exist. The rider twin is in riderRetirementHidden.
 *
 * Real DB, real routes (supertest), real row locks, no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { listFreeAgents } from '../services/groomEngagementService.mjs';
import { __TESTING_ONLY_setGroomHireRaceBarrier as setHireBarrier } from '../services/groomHireRaceBarrier.mjs';
import { sendAdvanceRetirementNoticeIfDue } from '../services/groomRetirementService.mjs';
import {
  createGroomPayFixtures,
  ended,
  groomRow,
  hire,
  letGo,
  longAgo,
  missedWeeks,
  moneyOf,
  openEngagement,
  pay,
} from './helpers/groomPayFixtures.mjs';

const { cleanup, makePlayer, makeGroom, engage } = createGroomPayFixtures('TestFixture-gPoolLeft');
const barrierClient = createBarrierClient();
afterAll(async () => {
  setHireBarrier(null);
  await barrierClient.$disconnect();
  await cleanup.run();
}, 30000);

const hiddenWords = /retire|notice|schedule|careerWeeks|startAge|ageYears/i;
const unknownGroom = { id: 2147483000 };
const lastWeek = new Date('2026-04-01T12:00:00.000Z');

/** Age 50 and retiring at 51: the next weekly pass owes this groom's holder the notice. */
const dueForNotice = (noticeSentAt = null) => ({
  startAge: 20,
  careerWeeks: 30,
  retirementSchedule: { create: { retirementAge: 51, noticeSentAt } },
});

/** A groom a player let go, waiting in the pool, at the top of the list. */
async function makePoolGroom(data = dueForNotice()) {
  const previous = await makePlayer();
  const groom = await makeGroom(null, { experience: 2000000000, ...data });
  await engage(previous, groom, longAgo, lastWeek);
  return groom;
}

const readList = ({ token }) =>
  request(app)
    .get('/api/v1/groom-marketplace/free-agents?limit=100')
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);

const noticesAbout = async (player, groom) =>
  (await prisma.notification.findMany({ where: { userId: player.id, type: 'groomRetiring' } })).filter(
    row => row.payload?.groomId === groom.id,
  );

const noticeSentAtOf = async groom =>
  (await prisma.groomRetirementSchedule.findUnique({ where: { groomId: groom.id } })).noticeSentAt;

/** Refused exactly as a groom that does not exist, and nothing charged or written. */
async function expectRefusedAsUnknown(res, player, groom, money = 1000) {
  const unknown = await hire(player, unknownGroom);
  expect(unknown.status).toBe(404);
  expect(res.status).toBe(404);
  expect(res.body).toEqual(unknown.body);
  expect(JSON.stringify(res.body)).not.toMatch(hiddenWords);
  expect(await moneyOf(player)).toBe(money);
  expect(await prisma.userTransaction.count({ where: { userId: player.id } })).toBe(0);
  expect((await groomRow(groom)).userId).toBeNull();
  expect(await openEngagement(groom)).toBeNull();
}

const lockGroom = groom => tx => tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groom.id} FOR UPDATE`;

/**
 * Hold the groom row, start each racer in turn once the one before it is queued, then let go:
 * Postgres serves them in that order. A racer that finishes without queueing (it took no lock)
 * is accepted, so the outcome decides the test. Only this app's sessions are counted: another
 * test file may queue on the game-wide burn account behind a racer.
 */
async function raceOnGroomRow(groom, racers, lock = lockGroom(groom)) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await openRowLockBarrier(barrierClient, lock);
  const started = [];
  let finished = 0;
  try {
    for (const start of racers) {
      const running = Promise.resolve(start()).finally(() => {
        finished += 1;
      });
      started.push(running);
      const queued = started.length - finished;
      await Promise.race([waitForBlockedSessions(barrierClient, barrier.pid, queued, 15000, { among }), running]);
    }
  } finally {
    await barrier.release();
  }
  return Promise.all(started);
}

describe('a groom given its retirement notice is not for hire', () => {
  it('is absent from the list, and hiring it answers exactly as an unknown groom', async () => {
    const player = await makePlayer();
    const noticed = await makePoolGroom(dueForNotice(new Date()));
    const notNoticed = await makePoolGroom();
    const noSchedule = await makePoolGroom({});

    const list = await readList(player);
    expect(list.status).toBe(200);
    const ids = list.body.data.grooms.map(row => row.id);
    expect(ids).not.toContain(noticed.id);
    expect(ids).toContain(notNoticed.id);
    expect(ids).toContain(noSchedule.id);
    // This file's grooms only: another suite's groom may have any words in its bio.
    const ownRows = list.body.data.grooms.filter(row => [notNoticed.id, noSchedule.id].includes(row.id));
    expect(JSON.stringify(ownRows)).not.toMatch(hiddenWords);

    await expectRefusedAsUnknown(await hire(player, noticed), player, noticed);

    // A groom with no retirement age drawn yet has had no notice: still for hire.
    const hired = await hire(player, noSchedule);
    expect(hired.status).toBe(201);
    expect(JSON.stringify(hired.body)).not.toMatch(hiddenWords);
  }, 60000);

  it('leaves the total the moment the notice is given', async () => {
    const groom = await makePoolGroom();
    // One snapshot, so grooms other suites add meanwhile cannot move the count.
    await prisma.$transaction(
      async tx => {
        const before = await listFreeAgents(tx, { limit: 100 });
        await tx.groomRetirementSchedule.update({
          where: { groomId: groom.id },
          data: { noticeSentAt: new Date() },
        });
        const after = await listFreeAgents(tx, { limit: 100 });
        expect(before.grooms.map(row => row.id)).toContain(groom.id);
        expect(after.grooms.map(row => row.id)).not.toContain(groom.id);
        expect(after.total).toBe(before.total - 1);
      },
      { isolationLevel: 'RepeatableRead', timeout: 20000 },
    );
  }, 60000);

  it('let go after its notice, it never reaches the list and cannot be hired', async () => {
    const owner = await makePlayer();
    const other = await makePlayer();
    const groom = await makeGroom(owner, { experience: 2000000000, ...dueForNotice(new Date()) });
    expect((await letGo(owner, groom)).status).toBe(200);

    const list = await readList(other);
    expect(list.body.data.grooms.map(row => row.id)).not.toContain(groom.id);
    await expectRefusedAsUnknown(await hire(other, groom), other, groom);
  }, 60000);
});

describe('a hire at the same moment as the notice', () => {
  it('hire first, notice second: hired, and the new holder gets the week of warning', async () => {
    const player = await makePlayer();
    const groom = await makePoolGroom();

    const [hired, sent] = await raceOnGroomRow(groom, [
      () => hire(player, groom),
      () => sendAdvanceRetirementNoticeIfDue(groom.id),
    ]);

    expect(hired.status).toBe(201);
    expect(JSON.stringify(hired.body)).not.toMatch(hiddenWords);
    expect((await groomRow(groom)).userId).toBe(player.id);
    expect(sent).toBe(true);
    const told = await noticesAbout(player, groom);
    expect(told).toHaveLength(1);
    expect(told[0].payload.groomName).toBe(groom.name);
  }, 60000);

  it('notice first, hire second: not hired, answered as an unknown groom, nothing charged', async () => {
    const player = await makePlayer();
    const groom = await makePoolGroom();

    const [sent, refused] = await raceOnGroomRow(groom, [
      () => sendAdvanceRetirementNoticeIfDue(groom.id),
      () => hire(player, groom),
    ]);

    expect(sent).toBe(true);
    expect(await noticeSentAtOf(groom)).not.toBeNull();
    await expectRefusedAsUnknown(refused, player, groom);
    expect(await noticesAbout(player, groom)).toHaveLength(0);
  }, 60000);

  // The lock holder here writes the notice itself, so it commits while the hire is already
  // waiting on the groom. A claim that decides in the statement that waited would still see the
  // schedule as it was before the wait.
  it('a notice committed while the hire waits for the groom: not hired, nothing charged', async () => {
    const player = await makePlayer();
    const groom = await makePoolGroom();

    const [refused] = await raceOnGroomRow(groom, [() => hire(player, groom)], async tx => {
      await lockGroom(groom)(tx);
      await tx.groomRetirementSchedule.update({
        where: { groomId: groom.id },
        data: { noticeSentAt: new Date() },
      });
    });

    await expectRefusedAsUnknown(refused, player, groom);
  }, 60000);

  it('let go while the notice waits: the player who no longer has the groom is not told', async () => {
    const owner = await makePlayer();
    const groom = await makeGroom(owner, dueForNotice());

    const [released, sent] = await raceOnGroomRow(groom, [
      () => letGo(owner, groom),
      () => sendAdvanceRetirementNoticeIfDue(groom.id),
    ]);

    expect(released.status).toBe(200);
    expect(sent).toBe(true);
    expect(await noticesAbout(owner, groom)).toHaveLength(0);
  }, 60000);
});

/** Stop `player`'s hire after it has read the groom as free, before its transaction. */
function pauseHireOf(player) {
  let release;
  let arrive;
  const released = new Promise(resolve => {
    release = resolve;
  });
  const reached = new Promise(resolve => {
    arrive = resolve;
  });
  setHireBarrier(async (_stage, { userId }) => {
    if (userId === player.id) {
      arrive();
      await released;
    }
  });
  return { reached, release };
}

describe('two players and one groom', () => {
  it('hiring at once: one gets the groom, the other is told someone else did', async () => {
    const first = await makePlayer();
    const second = await makePlayer();
    const groom = await makePoolGroom({});

    const [won, lost] = await raceOnGroomRow(groom, [() => hire(first, groom), () => hire(second, groom)]);

    expect(won.status).toBe(201);
    expect(lost.status).toBe(409);
    expect(lost.body.message).toBe('That groom was hired by someone else a moment ago.');
    expect((await groomRow(groom)).userId).toBe(first.id);
    expect(await moneyOf(second)).toBe(1000);
  }, 60000);

  // The hire holds the burn account when it asks for the groom. Pay Groom must take them in the
  // same order, or each ends up holding what the other wants.
  it.each([['pay first'], ['hire first']])(
    'a late hire and the holder pressing Pay Groom both finish (%s)',
    async order => {
      const holder = await makePlayer();
      const late = await makePlayer();
      const groom = await makePoolGroom({});

      const paused = pauseHireOf(late);
      const lateHire = hire(late, groom);
      try {
        await Promise.race([paused.reached, lateHire]);
        expect((await hire(holder, groom)).status).toBe(201);
        await missedWeeks(holder, groom, ended());

        const startHire = () => {
          paused.release();
          return lateHire;
        };
        const startPay = () => pay(holder, groom);
        const payFirst = order === 'pay first';
        const outcomes = await raceOnGroomRow(groom, payFirst ? [startPay, startHire] : [startHire, startPay]);
        const [paid, refused] = payFirst ? outcomes : outcomes.reverse();

        expect(paid.status).toBe(200);
        expect(refused.status).toBe(409);
        expect((await groomRow(groom)).userId).toBe(holder.id);
        expect(await moneyOf(late)).toBe(1000);
        expect(await moneyOf(holder)).toBe(800); // the hire, then the week owed
      } finally {
        paused.release();
        setHireBarrier(null);
        await lateHire;
      }
    },
    60000,
  );
});
