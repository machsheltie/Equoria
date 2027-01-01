/**
 * Equoria-3siaj.9: the gold frame goes to title winners once the first Championship has been won
 * (Stacey's rulings Q-DESK-891 and 1138).
 *
 * Real database, real app, titles written by the settlement's own writer. The rule reads every
 * title in the game, so the read tests run inside a transaction that first deletes the titles
 * and is always rolled back: other suites' rows cannot decide them. No mocks.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma, { Prisma, PrismaClient } from '../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createQueryEventRecorder } from '../../../__tests__/helpers/queryEventRecorder.mjs';
import { competitionDateOfBirth } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { recordHorsePrestigeTx } from '../services/horsePrestige.mjs';
import { getGoldFrameHorses, getWinsByHorse } from '../services/horseRouteQueries.mjs';

const prefix = 'TestFixture-3siaj9';
const uid = () => randomBytes(5).toString('hex');
const userIds = [];
const horseIds = [];
const showIds = [];
const cleanup = createCleanupTracker();

const observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const recorder = createQueryEventRecorder(observedClient);

let player;
let other;
let rivals;

async function makeUser() {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${tag}@test.local`,
      username: `frame${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Gold',
      lastName: 'Frame',
    },
  });
  userIds.push(user.id);
  return user;
}

const makeHorse = owner =>
  createTestHorse(
    prisma,
    {
      name: `${prefix}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: owner.id,
    },
    horseIds,
  );

/**
 * A show `horse` won, with its result and its Prestige as settlement records them. Four rivals
 * make a field of five horses and five owners, the smallest that gives a title.
 */
async function win(db, horse, { eventClass = 'regular', rivalCount = 4 } = {}) {
  const ranAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const show = await db.show.create({
    data: {
      name: `${prefix}-${uid()}`,
      showType: 'ridden',
      discipline: 'Dressage',
      entryFee: 0,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      openDate: ranAt,
      closeDate: ranAt,
      runDate: ranAt,
      status: 'completed',
      ...(eventClass === 'regular'
        ? {}
        : { prestigeEventClass: eventClass, prestigeOccurrenceKey: `${eventClass}/${uid()}` }),
    },
  });
  showIds.push(show.id);
  await db.competitionResult.create({
    data: {
      horseId: horse.id,
      showId: show.id,
      showName: show.name,
      discipline: 'Dressage',
      score: 90,
      placement: 1,
      runDate: ranAt,
    },
  });
  const field = [
    { horseId: horse.id, ownerId: horse.userId, placement: 1, runOwnerId: horse.userId, ranAt },
    ...rivals.slice(0, rivalCount).map((rival, i) => ({
      horseId: rival.id,
      ownerId: rival.userId,
      placement: i + 2,
      runOwnerId: rival.userId,
      ranAt,
    })),
  ];
  const record = tx => recordHorsePrestigeTx(tx, { show, field, horseId: horse.id, settledAt: ranAt });
  await (db.$transaction ? db.$transaction(record) : record(db));
  return show;
}

/** Run `work` inside a transaction that is always rolled back. */
async function rolledBack(work, client = prisma) {
  const rollBack = new Error('roll back');
  try {
    await client.$transaction(
      async tx => {
        await work(tx);
        throw rollBack;
      },
      { timeout: 30_000 },
    );
  } catch (error) {
    if (error !== rollBack) {
      throw error;
    }
  }
}

/** Run `work` on a database holding no title at all, and leave nothing behind. */
const withNoTitles = (work, client) =>
  rolledBack(async tx => {
    await tx.horsePrestigeAward.deleteMany({ where: { kind: 'title' } });
    await work(tx);
  }, client);

/** Settlement keeps a show's ranking on it until the last placing is paid. */
const stillPaying = (db, show) => db.show.update({ where: { id: show.id }, data: { stagedOrdering: [] } });
const allPaid = (db, show) => db.show.update({ where: { id: show.id }, data: { stagedOrdering: Prisma.DbNull } });

const idsOf = horses => horses.map(h => h.id);

/** The framed ones among `horses`, as ids in the order given. */
async function framed(horses, db) {
  const ids = idsOf(horses);
  const frame = await getGoldFrameHorses(ids, await getWinsByHorse(ids, db), db);
  return ids.filter(id => frame.has(id));
}

async function listOf(user) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const res = await request(app)
    .get('/api/v1/horses?limit=200')
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return new Map(res.body.data.map(h => [h.id, h.hasChampionship]));
}

async function makeHorses(owner, count) {
  const horses = [];
  for (let i = 0; i < count; i += 1) {
    horses.push(await makeHorse(owner));
  }
  return horses;
}

beforeAll(async () => {
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  player = await makeUser();
  other = await makeUser();
  rivals = [];
  for (let i = 0; i < 4; i += 1) {
    rivals.push(await makeHorse(await makeUser()));
  }
}, 60_000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await observedClient.$disconnect();
  }
}, 60_000);

describe('the gold frame before the first Championship is won', () => {
  it('goes to every horse that has won a show, and to no other', async () => {
    const [winner, unbeaten] = await makeHorses(player, 2);
    await withNoTitles(async tx => {
      await win(tx, winner);
      expect(await framed([winner, unbeaten], tx)).toEqual(idsOf([winner]));
      // One horse asked about alone answers the same.
      expect(await framed([winner], tx)).toEqual(idsOf([winner]));
    });
  });

  it('is not changed over by another titled class, a Qualifier, a record or a small field', async () => {
    const all = await makeHorses(player, 5);
    const [regular, invited, qualified, recorded, small] = all;
    await withNoTitles(async tx => {
      await win(tx, regular);
      await win(tx, invited, { eventClass: 'prestigeInvitational' });
      await win(tx, qualified, { eventClass: 'qualifier' });
      await win(tx, small, { eventClass: 'championship', rivalCount: 3 });
      const show = await win(tx, recorded);
      const event = await tx.horsePrestigeEvent.findFirstOrThrow({
        where: { showId: show.id, horseId: recorded.id },
        select: { id: true },
      });
      await tx.horsePrestigeAward.create({
        data: {
          horseId: recorded.id,
          kind: 'record',
          awardKey: 'championship/test-record',
          showType: 'ridden',
          discipline: 'Dressage',
          prestigeEventId: event.id,
          prestigeAwarded: 1,
          rulesVersion: 'test',
          awardedAt: new Date(),
        },
      });
      expect(await framed(all, tx)).toEqual(idsOf(all));
    });
  });

  it('does not change over for a Championship title that is not committed yet', async () => {
    const [regular, champion] = await makeHorses(player, 2);
    // The titles are deleted here only: a second delete of the same rows would wait on this one.
    await withNoTitles(async reader => {
      await rolledBack(async settling => {
        await win(settling, regular);
        await win(settling, champion, { eventClass: 'championship' });
        // Another reader cannot see the uncommitted title (nor this transaction's results, so
        // it is told of the two wins).
        const ids = idsOf([regular, champion]);
        const wins = new Map(ids.map(id => [id, 1]));
        expect(await getGoldFrameHorses(ids, wins, reader)).toEqual(new Set(ids));
        expect(await framed([regular, champion], settling)).toEqual(idsOf([champion]));
      });
    });
  });

  it('does not change over for a Championship whose show is still paying its placings', async () => {
    const [regular, champion] = await makeHorses(player, 2);
    await withNoTitles(async tx => {
      await win(tx, regular);
      const show = await win(tx, champion, { eventClass: 'championship' });
      await stillPaying(tx, show);
      expect(await framed([regular, champion], tx)).toEqual(idsOf([regular, champion]));
      await allPaid(tx, show);
      expect(await framed([regular, champion], tx)).toEqual(idsOf([champion]));
    });
  });
});

describe('the gold frame once the first Championship has been won', () => {
  it('goes to title holders only, wherever the Championship was won', async () => {
    const [regular, champion, invited] = await makeHorses(player, 3);
    const elsewhere = await makeHorse(other);
    await withNoTitles(async tx => {
      await win(tx, regular);
      await win(tx, invited, { eventClass: 'prestigeInvitational' });
      await win(tx, elsewhere, { eventClass: 'championship' });
      // The Championship is on nobody's page here.
      expect(await framed([regular, invited], tx)).toEqual(idsOf([invited]));
      expect(await framed([regular], tx)).toEqual([]);
      await win(tx, champion, { eventClass: 'championship' });
      expect(await framed([regular, champion, invited], tx)).toEqual(idsOf([champion, invited]));
    });
  });

  it('frames no horse for a title whose show is still paying its placings', async () => {
    const [champion, invited] = await makeHorses(player, 2);
    const elsewhere = await makeHorse(other);
    await withNoTitles(async tx => {
      await win(tx, elsewhere, { eventClass: 'championship' });
      const championShow = await win(tx, champion, { eventClass: 'championship' });
      const invitedShow = await win(tx, invited, { eventClass: 'prestigeInvitational' });
      await stillPaying(tx, championShow);
      await stillPaying(tx, invitedShow);
      expect(await framed([champion, invited], tx)).toEqual([]);
      await allPaid(tx, championShow);
      await allPaid(tx, invitedShow);
      expect(await framed([champion, invited], tx)).toEqual(idsOf([champion, invited]));
    });
  });

  it('takes the same statements for 1 horse and for 100', async () => {
    const champion = await makeHorse(player);
    const one = [champion.id];
    const hundred = [champion.id, ...Array.from({ length: 99 }, (_, i) => 2_000_000_000 + i)];
    await withNoTitles(async tx => {
      const count = async ids => {
        const { statements } = await recorder.measure(() => getGoldFrameHorses(ids, new Map(), tx));
        return statements.length;
      };
      // No title yet: the page's titles, then whether the game has a Championship.
      expect([await count(one), await count(hundred)]).toEqual([2, 2]);
      await win(tx, champion, { eventClass: 'championship' });
      // A Championship title on the page answers both at once.
      expect([await count(one), await count(hundred)]).toEqual([1, 1]);
      expect(await count([])).toBe(0);
    }, observedClient);
  });
});

describe('GET /api/v1/horses hasChampionship', () => {
  it('changes over at the first Championship title, and a sold horse keeps its honor', async () => {
    const [regular, champion, invited] = await makeHorses(player, 3);
    const elsewhere = await makeHorse(other);
    await win(prisma, regular);
    await win(prisma, invited, { eventClass: 'prestigeInvitational' });

    let list = await listOf(player);
    expect([list.get(regular.id), list.get(invited.id)]).toEqual([true, true]);

    await win(prisma, champion, { eventClass: 'championship' });
    list = await listOf(player);
    expect([list.get(regular.id), list.get(champion.id), list.get(invited.id)]).toEqual([false, true, true]);

    await prisma.horse.update({ where: { id: champion.id }, data: { userId: other.id } });
    await win(prisma, elsewhere);
    const buyers = await listOf(other);
    expect([buyers.get(champion.id), buyers.get(elsewhere.id)]).toEqual([true, false]);
  }, 60_000);
});
