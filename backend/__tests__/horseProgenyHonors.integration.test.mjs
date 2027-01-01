/**
 * GET /api/v1/horses/:id/progeny-honors?foals=1,2 (Equoria-vdsgk.1): what each of a horse's
 * foals is known for, for the Progeny tab. Real database, real app, real sign-in.
 *
 * Owner rulings: Prestige and show results are public (Q-DESK-918 B, q205); a title needs five
 * horses and five owners (Q-DESK-767 A); the same title won again is one title (Q-DESK-990 A);
 * nothing about breeders or earlier owners (Q-DESK-852 C). A show still paying its placements
 * tells nobody its outcome (Equoria-54vp8).
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../app.mjs';
import prisma, { Prisma, PrismaClient } from '../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../packages/database/dbPoolConfig.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { getHorseProgenyHonors } from '../app/queries/horseProgenyHonorsQuery.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { checkMemory } from './helpers/prestigeRankStore.mjs';
import { createQueryEventRecorder } from './helpers/queryEventRecorder.mjs';
import { schemaRows } from './helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-vdsgk1');
const roundIds = [];
const day = n => new Date(Date.UTC(2026, 10, n, 8, 10));

let parentOwner;
let foalOwner;
let visitor;
let sire;
let dam;

const tokenOf = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

const ask = (horseId, query, user = visitor) => {
  const req = request(app)
    .get(`/api/v1/horses/${horseId}/progeny-honors${query}`)
    .set('Origin', 'http://localhost:3000');
  return user ? req.set('Authorization', `Bearer ${tokenOf(user)}`) : req;
};

/** The answer for these foals of the sire, as `user` gets it. */
async function honorsOf(foals, user = visitor) {
  const res = await ask(sire.id, `?foals=${foals.map(foal => foal.id).join(',')}`, user);
  expect(res.status).toBe(200);
  return res.body.data.foals;
}

const makeFoal = extra => rows.horse({ userId: foalOwner.id, sireId: sire.id, damId: dam.id, ...extra });

/** One settled placing in a show of its own; `show` holds further show fields. */
async function place(foal, { on = 1, show: showExtra = {}, ...ledger } = {}) {
  const facts = {
    discipline: 'Dressage',
    showType: 'ridden',
    eventClass: 'regular',
    placement: 1,
    fieldSize: 5,
    distinctOwnerCount: 5,
    ...ledger,
  };
  const name = rows.name();
  const { id: showId } = await rows.show({
    name,
    discipline: facts.discipline,
    showType: facts.showType,
    runDate: day(on),
    ...showExtra,
  });
  await prisma.horsePrestigeEvent.create({
    data: {
      ...facts,
      horseId: foal.id,
      showId,
      eventLevel: 1,
      prestigeValid: facts.fieldSize >= 5 && facts.distinctOwnerCount >= 5,
      placementBase: 0,
      levelWeight: 1,
      eventClassWeight: 1,
      basePrestige: 0,
      repeatWinBonus: 0,
      streakBefore: 0,
      streakAfter: 0,
      prestigeAwarded: 0,
      rulesVersion: 'test',
      settledAt: day(on),
      prestigeOccurrenceKey: facts.eventClass === 'regular' ? null : name,
    },
  });
  return { showId, name };
}

/** One stored Prestige rank; no kind means the overall one. */
const hold = (foal, rank, kind = null, prestigeEventId = null) =>
  prisma.horsePrestigeRank.create({
    data: {
      horseId: foal.id,
      scopeKey: kind ? `${kind.showType}/${kind.discipline}` : 'overall',
      showType: kind?.showType ?? null,
      discipline: kind?.discipline ?? null,
      rank,
      prestigeEventId,
      prestigeTotal: 0,
      evidence: {},
      rulesVersion: 'test',
      reachedAt: day(1),
    },
  });

const ridden = discipline => ({ showType: 'ridden', discipline });
const inConformation = { showType: 'conformation', discipline: 'Conformation' };
const overallRank = rank => ({ showType: null, discipline: null, rank });
const rankOf = async (foal, user) => (await honorsOf([foal], user))[0]?.rank;

/** The one result the route gives this foal, or undefined when the foal is left out. */
const resultOf = async (foal, user) => (await honorsOf([foal], user))[0]?.result;

beforeAll(async () => {
  parentOwner = await rows.player();
  foalOwner = await rows.player();
  visitor = await rows.player();
  sire = await rows.horse({ userId: parentOwner.id, sex: 'Stallion' });
  dam = await rows.horse({ userId: parentOwner.id });
}, 60_000);

afterEach(checkMemory);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => prisma.hallOfFameRound.deleteMany({ where: { id: { in: roundIds } } }), 'rounds');
  cleanup.add(
    // The database refuses to delete a parent, so the foals go first.
    () =>
      prisma.horse.deleteMany({
        where: { id: { in: rows.ids.horses }, OR: [{ sireId: { not: null } }, { damId: { not: null } }] },
      }),
    'foals',
  );
  cleanup.add(() => rows.cleanUp(), 'the rest');
  await cleanup.run();
}, 60_000);

describe('what a foal is known for', () => {
  it('names a win, a Conformation title and a Hall of Fame place, and leaves out a foal with a fourth place', async () => {
    const [winner, titled, inducted, fourth] = [
      await makeFoal(),
      await makeFoal({ currentTitle: 'Noteworthy', titlePoints: 25 }),
      await makeFoal(),
      await makeFoal(),
    ];
    const { name } = await place(winner, { discipline: 'Show Jumping', on: 3 });
    await place(fourth, { placement: 4 });
    const round = await prisma.hallOfFameRound.create({
      data: { startsAt: day(1), endsAt: day(8), closedAt: day(8) },
    });
    roundIds.push(round.id);
    await prisma.hallOfFameInduction.create({
      data: { horseId: inducted.id, roundId: round.id, inductedAt: day(8) },
    });

    // The exact answer: a new field, private or not, fails here (design test 7).
    expect(await honorsOf([winner, titled, inducted, fourth])).toEqual([
      {
        id: winner.id,
        hallOfFame: false,
        conformationTitle: null,
        rank: null,
        result: {
          event: null,
          showType: 'ridden',
          discipline: 'Show Jumping',
          placement: 1,
          showName: name,
          date: day(3).toISOString(),
          moreTitles: 0,
        },
      },
      { id: titled.id, hallOfFame: false, conformationTitle: 'Noteworthy', rank: null, result: null },
      { id: inducted.id, hallOfFame: true, conformationTitle: null, rank: null, result: null },
    ]);
  });

  it('puts a title over any other placing, a major placing over an ordinary win, and the newest ordinary win first', async () => {
    const foal = await makeFoal();
    await place(foal, { on: 20 });
    const newest = await place(foal, { on: 21 });
    await place(foal, { on: 22, placement: 2 });
    expect(await resultOf(foal)).toMatchObject({ event: null, showName: newest.name });

    await place(foal, { eventClass: 'qualifier', placement: 3, on: 1 });
    expect(await resultOf(foal)).toMatchObject({ event: 'Qualifier', placement: 3 });

    await place(foal, { eventClass: 'qualifier', placement: 2, on: 2 });
    const later = await place(foal, { eventClass: 'qualifier', placement: 2, on: 4 });
    await place(foal, { eventClass: 'qualifier', placement: 2, on: 3 });
    expect(await resultOf(foal)).toMatchObject({ placement: 2, showName: later.name });

    await place(foal, { eventClass: 'qualifier', placement: 1, on: 1 });
    expect(await resultOf(foal)).toMatchObject({ event: 'Qualifier', placement: 1, moreTitles: 0 });

    await place(foal, { eventClass: 'seasonalChampionship', placement: 2, on: 1 });
    expect(await resultOf(foal)).toMatchObject({ event: 'Seasonal Championship', placement: 2 });

    await place(foal, { eventClass: 'championship', placement: 1, on: 1 });
    expect(await resultOf(foal)).toMatchObject({ event: 'Championship', placement: 1 });
  });

  it('knows all seven kinds of event, the greatest title first and the newest among equals', async () => {
    const eventWords = {
      regular: null,
      seasonalEvent: null,
      qualifier: 'Qualifier',
      championship: 'Championship',
      prestigeInvitational: 'Prestige Invitational',
      registryChampionship: 'Registry Championship',
      seasonalChampionship: 'Seasonal Championship',
    };
    for (const [eventClass, event] of Object.entries(eventWords)) {
      const foal = await makeFoal();
      await place(foal, { eventClass });
      expect(await resultOf(foal)).toMatchObject({ event, placement: 1 });
    }

    const champion = await makeFoal();
    await place(champion, { eventClass: 'championship', on: 9 });
    await place(champion, { eventClass: 'registryChampionship', on: 5 });
    expect((await resultOf(champion)).event).toBe('Registry Championship');
    await place(champion, { eventClass: 'prestigeInvitational', on: 6 });
    expect((await resultOf(champion)).event).toBe('Prestige Invitational');
    await place(champion, { eventClass: 'seasonalChampionship', on: 2 });
    expect((await resultOf(champion)).event).toBe('Seasonal Championship');
  }, 30_000);

  it('counts different titles once each, and Conformation as one kind of competition', async () => {
    const foal = await makeFoal();
    await place(foal, { eventClass: 'championship', on: 1 });
    await place(foal, { eventClass: 'championship', on: 2 });
    expect((await resultOf(foal)).moreTitles).toBe(0);
    await place(foal, { eventClass: 'championship', discipline: 'Show Jumping', on: 3 });
    await place(foal, { eventClass: 'championship', discipline: 'Racing', placement: 2, on: 3 });
    expect((await resultOf(foal)).moreTitles).toBe(1);

    const conformation = { eventClass: 'championship', showType: 'conformation' };
    await place(foal, { ...conformation, discipline: 'Dressage', on: 4 });
    await place(foal, { ...conformation, discipline: 'Racing', on: 5 });
    expect(await resultOf(foal)).toMatchObject({
      showType: 'conformation',
      discipline: 'Conformation',
      moreTitles: 2,
    });
  });

  it('takes nothing from a field of four horses or four owners', async () => {
    const foal = await makeFoal();
    await place(foal, { fieldSize: 4, distinctOwnerCount: 4 });
    await place(foal, { fieldSize: 6, distinctOwnerCount: 4 });
    await place(foal, { fieldSize: 6, distinctOwnerCount: 4, eventClass: 'championship' });
    expect(await honorsOf([foal])).toEqual([]);
  });
});

describe("a foal's highest Prestige rank (Equoria-vdsgk.4)", () => {
  it('lists a foal that has only a rank', async () => {
    const foal = await makeFoal();
    await hold(foal, 'recognized');
    expect(await honorsOf([foal])).toEqual([
      {
        id: foal.id,
        hallOfFame: false,
        conformationTitle: null,
        rank: overallRank('recognized'),
        result: null,
      },
    ]);
  });

  it('names the overall rank unless one kind of competition is higher', async () => {
    const [overallHigher, level, kindHigher, onlyKind] = [
      await makeFoal(),
      await makeFoal(),
      await makeFoal(),
      await makeFoal(),
    ];
    await hold(overallHigher, 'recognized');
    await hold(overallHigher, 'elite');
    await hold(overallHigher, 'distinguished', ridden('Dressage'));
    await hold(level, 'elite');
    await hold(level, 'elite', ridden('Dressage'));
    await hold(kindHigher, 'accomplished');
    await hold(kindHigher, 'distinguished', inConformation);
    await hold(kindHigher, 'renowned', ridden('Dressage'));
    await hold(kindHigher, 'recognized', ridden('Dressage'));
    await hold(onlyKind, 'recognized', inConformation);

    expect(await rankOf(overallHigher)).toEqual(overallRank('elite'));
    expect(await rankOf(level)).toEqual(overallRank('elite'));
    expect(await rankOf(kindHigher)).toEqual({ ...ridden('Dressage'), rank: 'renowned' });
    expect(await rankOf(onlyKind)).toEqual({ ...inConformation, rank: 'recognized' });
  });

  it('hides a rank from a show still paying its placings, from the owner too', async () => {
    const everyone = [parentOwner, foalOwner, visitor];
    const foal = await makeFoal();
    const paying = await place(foal, {
      on: 10,
      show: { status: 'executing', stagedOrdering: [{ horseId: foal.id, placement: 1 }] },
    });
    const { id: eventId } = await prisma.horsePrestigeEvent.findFirst({
      where: { showId: paying.showId },
      select: { id: true },
    });
    await hold(foal, 'elite', null, eventId);
    for (const user of everyone) {
      expect(await honorsOf([foal], user)).toEqual([]);
    }

    await hold(foal, 'recognized');
    for (const user of everyone) {
      expect(await rankOf(foal, user)).toEqual(overallRank('recognized'));
    }

    await prisma.show.update({
      where: { id: paying.showId },
      data: { status: 'completed', stagedOrdering: Prisma.DbNull },
    });
    for (const user of everyone) {
      expect(await rankOf(foal, user)).toEqual(overallRank('elite'));
    }
  }, 30_000);
});

describe('a show that has not finished settling', () => {
  it.each(['regular', 'championship'])(
    'tells nobody a %s result until every placement is paid',
    async eventClass => {
      const everyone = [parentOwner, foalOwner, visitor];
      const foal = await makeFoal();
      const stagedOrdering = [{ horseId: foal.id, placement: 1 }];
      const paying = await place(foal, {
        eventClass,
        on: 10,
        show: { status: 'executing', stagedOrdering },
      });
      const held = await place(foal, {
        eventClass,
        on: 11,
        show: { status: 'quarantined', stagedOrdering },
      });
      for (const user of everyone) {
        expect(await honorsOf([foal], user)).toEqual([]);
      }

      const older = await place(foal, { on: 1 });
      for (const user of everyone) {
        expect((await resultOf(foal, user)).showName).toBe(older.name);
      }

      for (const { showId, name } of [paying, held]) {
        await prisma.show.update({
          where: { id: showId },
          data: { status: 'completed', stagedOrdering: Prisma.DbNull },
        });
        for (const user of everyone) {
          expect((await resultOf(foal, user)).showName).toBe(name);
        }
      }
    },
    30_000,
  );
});

describe('which foals', () => {
  it('keeps a sold foal and its wins from before and after the sale, on both sides, retired or without an owner', async () => {
    const sold = await makeFoal();
    await place(sold, { on: 1, eventClass: 'qualifier' });
    await prisma.horse.update({ where: { id: sold.id }, data: { userId: visitor.id } });
    expect((await resultOf(sold)).event).toBe('Qualifier');
    await place(sold, { on: 2, eventClass: 'championship' });
    expect((await resultOf(sold)).event).toBe('Championship');

    const retired = await makeFoal({ dateOfBirth: new Date('2003-01-01T00:00:00Z'), age: 23 });
    const unowned = await makeFoal({ userId: null });
    await place(retired);
    await place(unowned);
    const ids = [sold.id, retired.id, unowned.id];
    for (const parent of [sire, dam]) {
      const res = await ask(parent.id, `?foals=${ids.join(',')}`);
      expect(res.body.data.foals.map(foal => foal.id)).toEqual(ids);
    }
  });

  it("leaves out a horse that is not this horse's foal, and says when there is no such parent", async () => {
    const own = await makeFoal();
    const stranger = await rows.horse({ userId: foalOwner.id });
    await place(own);
    await place(stranger);
    expect((await honorsOf([stranger, own])).map(foal => foal.id)).toEqual([own.id]);

    const missing = await ask(2147483647, `?foals=${own.id}`);
    expect(missing.status).toBe(404);
    expect(missing.body.message).toBe('Horse not found');
  });

  it.each([
    ['no list', ''],
    ['an empty list', '?foals='],
    ['25 foals', `?foals=${Array.from({ length: 25 }, (_, i) => i + 1).join(',')}`],
    ['zero', '?foals=0'],
    ['a negative number', '?foals=-1'],
    ['a word', '?foals=1,foal'],
    ['a fraction', '?foals=1.5'],
    ['a gap', '?foals=1,,2'],
    ['a number too large for a horse', '?foals=2147483648'],
    ['a repeated parameter', '?foals=1&foals=2'],
    ['an object', '?foals[a]=1'],
  ])('refuses %s', async (_case, query) => {
    const res = await ask(sire.id, query);
    expect(res.status).toBe(400);
  });

  it('refuses a reader who is not signed in', async () => {
    expect((await ask(sire.id, '?foals=1', null)).status).toBe(401);
  });
});

describe('a large family', () => {
  it('asks the database as many questions for 24 foals as for one', async () => {
    const foals = [];
    for (let i = 0; i < 24; i += 1) {
      const foal = await makeFoal();
      await place(foal, i % 2 ? { eventClass: 'championship' } : {});
      foals.push(foal);
    }
    const observed = new PrismaClient({
      datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
      log: [{ emit: 'event', level: 'query' }],
    });
    try {
      const recorder = createQueryEventRecorder(observed);
      const measure = ids => recorder.measure(() => getHorseProgenyHonors(sire.id, ids, { client: observed }));
      const one = await measure([foals[0].id]);
      const all = await measure(foals.map(foal => foal.id));
      expect(one.result).toHaveLength(1);
      expect(all.result).toHaveLength(24);
      expect(all.statements).toHaveLength(one.statements.length);
    } finally {
      await observed.$disconnect();
    }
  }, 60_000);
});
