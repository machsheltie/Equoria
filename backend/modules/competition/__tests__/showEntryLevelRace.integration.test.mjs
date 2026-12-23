/**
 * A settlement raises a horse's level while the horse is being entered (Equoria-eb13w,
 * Codex round 1).
 *
 * No lock orders the two: a show the horse was entered in by an earlier owner settles
 * under that player's row. The entry needs none, because a horse that outgrows a show it
 * entered stays in (owner ruling 2026-10-07): the level is a level the horse really had
 * while it was being entered, and the outcome is that of entering just before the gain.
 * That holds only while every rule is judged on one moment, so the entry reads the horse
 * last: it never pairs an old level with a discipline type the same settlement freed.
 *
 * Also here: the hosting action refuses a level outside 1 to 20, and a show row that
 * nothing in the game can write (0 to 0, or 6 to 3) does not take a screen down.
 *
 * Real app, JWT, CSRF and database; the settlement writes on a second connection. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { getShowForEntry } from '../services/competitionRouteQueries.mjs';
import { checkEntryEligibility, EntryRefusalError } from '../services/entryEligibility.mjs';

const prefix = 'TestFixture-eb13wLock';
const origin = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const fee = 50;
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const riderIds = [];
const cleanup = createCleanupTracker();
let barrierClient;
let host;

async function makeUser() {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${tag}@test.local`,
      username: `eb13wl${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Level',
      lastName: 'Lock',
      money: 10_000,
    },
  });
  userIds.push(user.id);
  return user;
}

/** Stats that give exactly this Dressage score (precision 50%, flexibility 30%, obedience 20%). */
const dressageStats = score => ({ precision: score, flexibility: score, obedience: score });

async function makeHorse(userId, data) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      ...data,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId }, riderIds);
  return horse;
}

async function makeShow(data = {}) {
  const closeDate = new Date(Date.now() + 7 * dayMs);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      discipline: 'Dressage',
      entryFee: fee,
      levelMin: 3,
      levelMax: 3,
      prize: 0,
      runDate: closeDate,
      closeDate,
      openDate: new Date(Date.now() - 60_000),
      status: 'open',
      createdByUserId: host.id,
      ...data,
    },
  });
  showIds.push(show.id);
  return show;
}

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

async function post(user, path, body) {
  const token = tokenFor(user);
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const get = (user, path) =>
  request(app)
    .get(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenFor(user)}`);

/** Every trace an entry would leave. */
async function traces(user, show) {
  const [row, showRow, entries, ledger, weekly] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true } }),
    prisma.showEntry.count({ where: { showId: show.id } }),
    prisma.userTransaction.count({ where: { userId: user.id } }),
    prisma.weeklyTaskProgress.count({ where: { userId: user.id } }),
  ]);
  return {
    money: Number(row.money),
    feeEscrow: Number(showRow.feeEscrow),
    entries,
    ledger,
    weekly,
  };
}

/**
 * The entry transaction's client, running `between` once its `nth` read has answered.
 * Every query is the real one; only what commits between two of them is chosen.
 */
function clientPausedAfter(tx, nth, between) {
  const progress = { reads: 0 };
  const client = new Proxy(tx, {
    get(target, model) {
      const delegate = target[model];
      if (delegate === null || typeof delegate !== 'object') {
        return delegate;
      }
      return new Proxy(delegate, {
        get(inner, method) {
          const query = inner[method];
          if (typeof query !== 'function') {
            return query;
          }
          return async (...args) => {
            const result = await query.apply(inner, args);
            progress.reads += 1;
            if (progress.reads === nth) {
              await between();
            }
            return result;
          };
        },
      });
    },
  });
  return { client, progress };
}

beforeAll(async () => {
  barrierClient = createBarrierClient();
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  host = await makeUser();
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('a settlement that lands while the horse is being entered', () => {
  it('never lets in a horse that no single moment would have allowed', async () => {
    const player = await makeUser();
    const target = await getShowForEntry((await makeShow()).id); // Dressage, Level 3
    const horse = await makeHorse(player.id, dressageStats(149)); // Level 3, one point below 4
    const active = [];
    for (const discipline of ['Racing', 'Endurance', 'Reining']) {
      const show = await makeShow({ discipline, levelMin: 1, levelMax: 999 });
      await prisma.showEntry.create({
        data: { showId: show.id, horseId: horse.id, userId: player.id, feePaid: 0 },
      });
      active.push(show);
    }
    // Before it, the horse is at the show's level with no discipline type free; after it,
    // a type is free and the horse is Level 4. Run Show commits both together.
    const settle = () =>
      barrierClient.$transaction([
        barrierClient.show.update({ where: { id: active[0].id }, data: { status: 'completed' } }),
        barrierClient.horse.update({ where: { id: horse.id }, data: dressageStats(150) }),
      ]);
    const unsettle = () =>
      prisma.$transaction([
        prisma.show.update({ where: { id: active[0].id }, data: { status: 'open' } }),
        prisma.horse.update({ where: { id: horse.id }, data: dressageStats(149) }),
      ]);

    const outcomes = [];
    for (let nth = 1, reached = true; reached; nth += 1) {
      await unsettle();
      const outcome = await prisma.$transaction(async tx => {
        const { client, progress } = clientPausedAfter(tx, nth, settle);
        const answer = await checkEntryEligibility(client, {
          show: target,
          showId: target.id,
          horseId: horse.id,
          userId: player.id,
        }).then(
          () => 'allowed',
          error => {
            if (!(error instanceof EntryRefusalError)) {
              throw error;
            }
            return error.code;
          },
        );
        reached = progress.reads >= nth;
        return answer;
      });
      if (reached) {
        outcomes.push(outcome);
      }
    }

    expect(outcomes).not.toContain('allowed');
    // The settlement really fell on both sides of the rules' reads.
    expect(new Set(outcomes)).toEqual(new Set(['disciplineTypeLimit', 'showLevelRequired']));
  }, 60000);

  it('leaves the same entry, charged once, as entering just before the gain', async () => {
    const enterAndGain = async gainWhileEntering => {
      const player = await makeUser();
      const show = await makeShow();
      const horse = await makeHorse(player.id, dressageStats(149));
      const enter = () => post(player, '/api/v1/competition/enter', { showId: show.id, horseId: horse.id });
      const gain = () => prisma.horse.update({ where: { id: horse.id }, data: dressageStats(150) });
      let res;
      if (gainWhileEntering) {
        // The entry has judged the level and waits for the show row when the gain commits.
        const barrier = await holdLock(
          barrierClient,
          tx => tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR NO KEY UPDATE`,
        );
        const entering = enter();
        try {
          await barrier.waitForQueued(1);
          await gain();
        } finally {
          await barrier.release();
        }
        res = await entering;
      } else {
        res = await enter();
        await gain();
      }
      expect(res.status).toBe(201);
      return traces(player, show);
    };

    const during = await enterAndGain(true);
    expect(during).toEqual(await enterAndGain(false));
    expect(during).toMatchObject({ money: 10_000 - fee, feeEscrow: fee, entries: 1 });
  }, 60000);
});

describe('a level range that makes no sense', () => {
  it.each([0, -1, 21, 2.5, 'three'])('is refused when a player hosts a show at level %p', async level => {
    const before = await prisma.show.count({ where: { createdByUserId: host.id } });
    const res = await post(host, '/api/v1/shows/create', {
      name: `${prefix}-hosted-${uid()}`,
      discipline: 'Dressage',
      entryFee: 0,
      level,
    });
    expect(res.status).toBe(400);
    expect(await prisma.show.count({ where: { createdByUserId: host.id } })).toBe(before);
  });

  it.each([
    [0, 0],
    [6, 3],
  ])('stored as %i to %i leaves the show list, the entry list and Home working', async (levelMin, levelMax) => {
    const soon = new Date(Date.now() + 2 * 60 * 1000);
    const player = await makeUser();
    await makeHorse(player.id, dressageStats(120));
    const show = await makeShow({ levelMin, levelMax, closeDate: soon, runDate: soon });

    const list = await get(player, '/api/v1/competition');
    expect(list.status).toBe(200);
    const options = await get(player, `/api/v1/competition/show/${show.id}/entry-options`);
    expect(options.status).toBe(200);
    expect(options.body.data.horses).toHaveLength(1);
    expect(options.body.data.horses[0]).toMatchObject({ eligible: false, code: 'showLevelRequired' });
    expect((await get(player, '/api/v1/next-actions')).status).toBe(200);
  });
});
