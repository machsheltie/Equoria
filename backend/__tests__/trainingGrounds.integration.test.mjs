/**
 * Equoria-dcpyc.10 (Q-DESK-1215 A): GET /api/v1/training-grounds, the player's horses in four
 * groups, and GET /api/v1/training-grounds/:horseId, one horse's training sheet.
 *
 * Real app, real auth and CSRF, real database, real training sessions and the real nightly show
 * run; nothing is mocked. The app itself runs on a Prisma client with query-event logging, so
 * the statement counts are those of the whole request.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

let observedClient = null;
globalThis.__prisma = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!observedClient) {
        return prop === '$disconnect' ? async () => {} : undefined;
      }
      const value = Reflect.get(observedClient, prop);
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);

const { default: prisma, PrismaClient } = await import('../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../packages/database/dbPoolConfig.mjs');
observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const { createQueryEventRecorder } = await import('./helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: app } = await import('../app.mjs');
const { generateTestToken } = await import('../tests/helpers/authHelper.mjs');
const { fetchCsrf } = await import('../tests/helpers/csrfHelper.mjs');
const { createCleanupTracker } = await import('./helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('./helpers/createTestHorse.mjs');
const { birthDateForAge } = await import('../utils/horseAge.mjs');
const { gameCalendarDate } = await import('../utils/gameTime.mjs');
const { competitionDisciplines } = await import('../modules/competition/index.mjs');
const { disciplineStats } = await import('../modules/competition/rules/disciplineRules.mjs');
const { trainHorse } = await import('../modules/training/controllers/trainingController.mjs');
const { getTrainingGrounds, getTrainingSheet } = await import('../app/queries/trainingGroundsQuery.mjs');
const { executeClosedShows } = await import('../modules/competition/shows/showExecutionService.mjs');

const origin = 'http://localhost:3000';
const base = '/api/v1/training-grounds';
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const tag = () => randomBytes(5).toString('hex');

const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const trainerIds = [];
const riderIds = [];
const showIds = [];
const breedIds = [];

beforeAll(() => {
  // Registered in order: results go with their shows; horses restrict their owner.
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'training logs');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainers');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xp events');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'transactions');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  cleanup.add(() => observedClient.$disconnect(), 'observed client');
});

afterAll(() => cleanup.run(), 60_000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

// ── Fixtures ────────────────────────────────────────────────────────────────────────────────

/** Ten stats of 22, so the standing in any discipline is 22 + training + tack. */
const evenStats = Object.fromEntries(
  [
    'speed',
    'stamina',
    'agility',
    'balance',
    'precision',
    'intelligence',
    'strength',
    'flexibility',
    'obedience',
    'focus',
  ].map(stat => [stat, 22]),
);

/** A player with signed-in reads and a `press` of the Train button. */
async function makePlayer() {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      email: `testfixture-grounds-${suffix}@test.com`,
      username: `TestFixture-grounds-${suffix}`,
      password: 'not-a-login',
      firstName: 'Training',
      lastName: 'Grounds',
      emailVerified: true,
      money: 5000,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const signed = call =>
    call
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
  const get = path => signed(request(app).get(path));
  return {
    id: user.id,
    get,
    list: async (query = {}) => {
      const res = await get(base).query(query);
      expect(res.status).toBe(200);
      return res.body.data;
    },
    sheet: async horseId => {
      const res = await get(`${base}/${horseId}`);
      expect(res.status).toBe(200);
      return res.body.data;
    },
    press: (horseId, discipline, price) =>
      signed(request(app).post('/api/v1/training/train')).send({ horseId, discipline, price }),
    feeFor: async horseId => {
      const res = await get('/api/v1/trainers/assignments');
      return res.body.data.find(row => row.isActive && row.horseId === horseId).trainerSessionRate;
    },
    money: async () => (await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } })).money,
  };
}

function horseData(player, name, extra = {}) {
  const age = extra.age ?? 8;
  return testHorseData(prisma, {
    ...evenStats,
    name,
    sex: 'Mare',
    age,
    dateOfBirth: birthDateForAge(age),
    healthStatus: 'Excellent',
    lastFedDate: new Date(),
    lastVettedDate: gameCalendarDate(),
    userId: player.id,
    ...extra,
  });
}

/** A fed, vetted mare of 8 with no trainer, unless told otherwise. */
async function makeHorse(player, name, extra) {
  const horse = await prisma.horse.create({ data: await horseData(player, name, extra) });
  horseIds.push(horse.id);
  return horse;
}

async function makeTrainer(player, extra = {}) {
  const trainer = await prisma.trainer.create({
    data: {
      userId: player.id,
      firstName: 'Owen',
      lastName: 'Hale',
      personality: 'focused',
      starLevel: 'rookie',
      speciality: 'Dressage',
      bio: 'fixture',
      ...extra,
    },
  });
  trainerIds.push(trainer.id);
  return trainer;
}

const assign = (player, trainer, horses) =>
  prisma.trainerAssignment.createMany({
    data: horses.map(horse => ({ trainerId: trainer.id, horseId: horse.id, userId: player.id })),
  });

/** A horse with a trainer. */
async function makeReadyHorse(player, name, extra, trainerExtra) {
  const horse = await makeHorse(player, name, extra);
  await assign(player, await makeTrainer(player, trainerExtra), [horse]);
  return horse;
}

const inDays = days => new Date(Date.now() + days * dayMs);

/** An open ridden show, for every level, with an entry of `player` for each horse. */
async function makeShow(player, horses, extra = {}) {
  const closeDate = extra.closeDate === undefined ? inDays(3) : extra.closeDate;
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-grounds-${tag()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 999,
      entryFee: 0,
      prize: 0,
      status: 'open',
      runDate: closeDate ?? inDays(3),
      ...extra,
      closeDate,
    },
  });
  showIds.push(show.id);
  await prisma.showEntry.createMany({
    data: horses.map(horse => ({
      showId: show.id,
      horseId: horse.id,
      userId: player.id,
      feePaid: 0,
    })),
  });
  return show;
}

// ── The sheet ───────────────────────────────────────────────────────────────────────────────

describe("one horse's training sheet", () => {
  it('shows what a session does; it is charged once a week; the entries stay and run', async () => {
    const player = await makePlayer();
    const horse = await makeReadyHorse(player, 'Elegant Beauty', {
      disciplineScores: { Saddleseat: 125 },
    });
    const enteredIds = [];
    for (let i = 0; i < 3; i += 1) {
      const level3 = { discipline: 'Saddleseat', levelMin: 3, levelMax: 3 };
      enteredIds.push((await makeShow(player, [horse], level3)).id);
    }

    const before = await player.sheet(horse.id);
    expect(before).toMatchObject({
      group: 'ready',
      reason: null,
      reasonKind: null,
      nextEligibleAt: null,
      trainer: { name: 'Owen Hale' },
      gain: 5,
    });
    expect(before.shows).toEqual([
      {
        discipline: 'Saddleseat',
        count: 3,
        levelMin: 3,
        levelMax: 3,
        nextRunDay: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        standing: 147,
        level: 3,
        standingAfter: 152,
        levelAfter: 4,
        standingAfterHighest: 152,
        levelAfterHighest: 4,
        staysInLevel: true,
      },
    ]);
    const moneyBefore = await player.money();
    const fee = await player.feeFor(horse.id);
    expect(fee).toBeGreaterThan(0);

    const pressedAt = Date.now();
    expect((await player.press(horse.id, 'Saddleseat', fee)).status).toBe(200);

    const after = await player.sheet(horse.id);
    expect(after).toMatchObject({
      group: 'trained',
      reason: null,
      reasonKind: 'trained',
      gain: null,
    });
    const rest = new Date(after.nextEligibleAt).getTime() - pressedAt;
    expect(Math.abs(rest - 168 * hourMs)).toBeLessThan(60_000);
    // The standing is the one promised, and the entries still show their own level.
    expect(after.shows).toEqual([
      {
        ...before.shows[0],
        standing: 152,
        level: 4,
        standingAfter: null,
        levelAfter: null,
        standingAfterHighest: null,
        levelAfterHighest: null,
      },
    ]);
    expect(await player.list({ group: 'trained' })).toMatchObject({
      counts: { ready: 0, trained: 1, noTrainer: 0, ineligible: 0 },
      horses: [{ id: horse.id, reasonKind: 'trained', nextEligibleAt: after.nextEligibleAt }],
    });

    // A second press the same week is refused and takes nothing.
    expect((await player.press(horse.id, 'Dressage', fee)).status).toBe(400);
    expect((await player.sheet(horse.id)).disciplines).toEqual(after.disciplines);
    expect(await player.money()).toBe(moneyBefore - fee);
    expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(1);

    // The real nightly run takes the Level 4 horse in the Level 3 shows it is entered in.
    const entered = { showId: { in: enteredIds }, horseId: horse.id };
    expect(await prisma.showEntry.count({ where: entered })).toBe(3);
    const rider = await prisma.rider.create({
      data: { firstName: 'Rosa', lastName: 'Vale', personality: 'methodical', userId: player.id },
    });
    riderIds.push(rider.id);
    await prisma.riderAssignment.create({
      data: { riderId: rider.id, horseId: horse.id, userId: player.id, isActive: true },
    });
    await prisma.show.updateMany({
      where: { id: { in: enteredIds } },
      data: { closeDate: new Date(Date.now() - hourMs) },
    });
    await executeClosedShows({ body: { showIds: enteredIds } }, null, {
      scoreRng: () => 0.5,
      statGainRng: () => 0.99,
    });
    const results = await prisma.competitionResult.findMany({
      where: entered,
      select: { showId: true },
      orderBy: { showId: 'asc' },
    });
    expect(results.map(({ showId }) => showId)).toEqual(enteredIds);
  }, 60_000);

  it('gives one row for each discipline and level band, soonest first', async () => {
    const player = await makePlayer();
    const horse = await makeReadyHorse(player, 'Banded', { disciplineScores: { Dressage: 30 } });
    const enter = (discipline, levelMin, levelMax, closeDate) =>
      makeShow(player, [horse], { discipline, levelMin, levelMax, closeDate: new Date(closeDate) });
    // Closing at 11 AM Eastern on May 5 runs on May 6; at 11 PM on May 4, that same night.
    await enter('Dressage', 1, 999, '2099-05-05T15:00:00Z');
    await enter('Dressage', 2, 4, '2099-05-07T15:00:00Z');
    await enter('Dressage', 2, 4, '2099-05-05T03:00:00Z');
    await enter('Racing', 2, 999, '2099-05-09T15:00:00Z');
    await enter('Racing', 1, 1, '2099-05-10T15:00:00Z');

    const { shows } = await player.sheet(horse.id);
    expect(
      shows.map(row => [row.discipline, row.count, row.levelMin, row.levelMax, row.nextRunDay, row.staysInLevel]),
    ).toEqual([
      ['Dressage', 2, 2, 4, '2099-05-05', false],
      ['Dressage', 1, null, null, '2099-05-06', false],
      ['Racing', 1, 2, null, '2099-05-10', false],
      ['Racing', 1, 1, 1, '2099-05-11', false],
    ]);
  });

  it('names the next nightly run for a show that is late', async () => {
    const player = await makePlayer();
    const horse = await makeReadyHorse(player, 'Late');
    await makeShow(player, [horse], { closeDate: new Date('2099-04-20T15:00:00Z') });
    const runDayAt = async clock => {
      const sheet = await getTrainingSheet(player.id, horse.id, new Date(clock));
      return sheet.shows[0].nextRunDay;
    };
    // 2 AM Eastern on May 5: that night's run is still to come. 11 AM: the next is May 6.
    expect(await runDayAt('2099-05-05T06:00:00Z')).toBe('2099-05-05');
    expect(await runDayAt('2099-05-05T15:00:00Z')).toBe('2099-05-06');
  });

  it('leaves out every show with no discipline to train, or that will not run', async () => {
    const player = await makePlayer();
    const horse = await makeReadyHorse(player, 'Selective');
    await makeShow(player, [horse], { showType: 'conformation', discipline: 'Conformation' });
    // A Parade carries a discipline that could be trained; its type is what leaves it out.
    await makeShow(player, [horse], { showType: 'parade' });
    await makeShow(player, [horse], { status: 'completed' });
    await makeShow(player, [horse], { closeDate: null });
    await makeShow(player, [horse], { discipline: 'Obedience Training' });
    expect((await player.sheet(horse.id)).shows).toEqual([]);
    expect((await player.list()).horses).toMatchObject([{ id: horse.id, entered: [] }]);
    expect(await player.list({ entered: 'true' })).toMatchObject({ total: 0, horses: [] });

    // An older spelling reads as the discipline's own name.
    await makeShow(player, [horse], { discipline: 'show-jumping' });
    expect((await player.sheet(horse.id)).shows).toMatchObject([{ discipline: 'Show Jumping', standing: 22 }]);
    expect(await player.list({ entered: 'true' })).toMatchObject({
      total: 1,
      horses: [{ id: horse.id, entered: ['Show Jumping'] }],
    });
  });

  it('lists the competition disciplines, Gaited only for a gaited breed', async () => {
    const player = await makePlayer();
    const makeBreed = async isGaitedBreed => {
      const breed = await prisma.breed.create({
        data: {
          name: `TestFixture-grounds-${tag()}`,
          breedGeneticProfile: { ratingProfiles: { isGaitedBreed } },
        },
      });
      breedIds.push(breed.id);
      return breed.id;
    };
    const gaited = await makeReadyHorse(player, 'Gaited', { breedId: await makeBreed(true) });
    const plain = await makeReadyHorse(player, 'Plain', {
      breedId: await makeBreed(false),
      disciplineScores: { Racing: 480 },
    });

    const all = [...competitionDisciplines];
    expect(all).toHaveLength(24);
    expect((await player.sheet(gaited.id)).disciplines).toEqual(all.map(name => ({ name, standing: 22, level: 1 })));
    const { disciplines } = await player.sheet(plain.id);
    expect(disciplines.map(({ name }) => name)).toEqual(all.filter(name => name !== 'Gaited'));
    expect(disciplines.find(({ name }) => name === 'Racing')).toEqual({
      name: 'Racing',
      standing: 502,
      level: 11,
    });
  });

  it.each([
    ['nothing extra', {}, 'rookie', 5],
    ['a revealed Eager Learner', { positive: ['eagerLearner'] }, 'rookie', 6],
    ['a hidden Eager Learner', { hidden: ['eagerLearner'] }, 'rookie', 5],
    ["a point from the trainer's stars", { carry: 40 }, 'expert', 6],
    ['both', { carry: 40, positive: ['eagerLearner'] }, 'expert', 7],
  ])('previews the exact gain with %s, and the session gives it', async (...given) => {
    const [, { carry = 0, positive = [], hidden = [] }, starLevel, gain] = given;
    const player = await makePlayer();
    const horse = await makeReadyHorse(
      player,
      'Learner',
      { trainerStarCarry: carry, epigeneticModifiers: { positive, negative: [], hidden } },
      { starLevel },
    );
    await makeShow(player, [horse]);
    const sheet = await player.sheet(horse.id);
    expect(sheet.gain).toBe(gain);
    expect(sheet.shows).toMatchObject([{ standing: 22, standingAfter: 22 + gain }]);

    const res = await player.press(horse.id, 'Dressage', await player.feeFor(horse.id));
    expect(res.body).toMatchObject({ success: true, disciplineScoreIncrease: gain });
    expect((await player.sheet(horse.id)).shows).toMatchObject([{ standing: 22 + gain }]);
  });

  it('gives a range for a revealed Focused trait, and every session lands inside it', async () => {
    const player = await makePlayer();
    const stats = disciplineStats.Dressage;
    const horses = [];
    for (const slot of stats.keys()) {
      horses.push(
        await makeReadyHorse(player, `Focused ${slot}`, {
          disciplineScores: { Dressage: 122 },
          epigeneticModifiers: { positive: ['focused'], negative: [], hidden: [] },
        }),
      );
    }
    await makeShow(player, horses, { levelMin: 3, levelMax: 3 });
    await makeShow(player, horses, { levelMin: 2, levelMax: 4 });
    const promised = {
      standing: 144,
      level: 3,
      standingAfter: 149,
      levelAfter: 3,
      standingAfterHighest: 150,
      levelAfterHighest: 4,
    };

    const reached = [];
    for (const [slot, horse] of horses.entries()) {
      const { gain, shows } = await player.sheet(horse.id);
      expect(gain).toBe(5);
      // Above the Level 3 band only at the highest; inside the 2 to 4 band either way.
      expect(shows).toMatchObject([
        { ...promised, levelMax: 3, staysInLevel: true },
        { ...promised, levelMax: 4, staysInLevel: false },
      ]);
      // The session's own random seam, one stat of the discipline after another.
      const result = await trainHorse(horse.id, 'Dressage', {
        rng: () => (slot + 0.5) / stats.length,
      });
      expect(result.focusedStatGain.stat).toBe(stats[slot]);
      const [row] = (await player.sheet(horse.id)).shows;
      reached.push([row.standing, row.level]);
    }
    // Both ends of the promise happen, and nothing outside it.
    expect(reached).toEqual([
      [150, 4],
      [150, 4],
      [149, 3],
    ]);
  });

  it.each(['hidden', 'dormant'])('shows no trace of a %s Focused trait', async list => {
    const player = await makePlayer();
    const make = modifiers =>
      makeReadyHorse(player, 'Quiet', {
        disciplineScores: { Dressage: 122 },
        epigeneticModifiers: { positive: [], negative: [], hidden: [], ...modifiers },
      });
    const carrier = await make({ [list]: ['focused'] });
    const plain = await make({});
    await makeShow(player, [carrier, plain], { levelMin: 3, levelMax: 3 });

    const sheet = await player.sheet(carrier.id);
    expect({ ...sheet, horse: { ...sheet.horse, id: plain.id } }).toEqual(await player.sheet(plain.id));
    expect(sheet.shows).toMatchObject([
      {
        standingAfter: 149,
        standingAfterHighest: 149,
        levelAfter: 3,
        levelAfterHighest: 3,
        staysInLevel: false,
      },
    ]);
  });

  it('promises what the session gives for a score stored as text', async () => {
    const player = await makePlayer();
    const horse = await makeReadyHorse(player, 'Drifted', {
      disciplineScores: { Dressage: '125' },
    });
    await makeShow(player, [horse]);
    expect((await player.sheet(horse.id)).shows).toMatchObject([{ standingAfter: 152, levelAfter: 4 }]);
    const pressed = await player.press(horse.id, 'Dressage', await player.feeFor(horse.id));
    expect(pressed.status).toBe(200);
    expect((await player.sheet(horse.id)).shows).toMatchObject([{ standing: 152, level: 4 }]);
  });

  it('reads the trainer through the client it was given', async () => {
    const player = await makePlayer();
    const horse = await makeHorse(player, 'Uncommitted');
    const trainer = await makeTrainer(player);
    const rollBack = new Error('roll back');
    // Only the transaction can see the assignment it has not committed.
    await expect(
      prisma.$transaction(async tx => {
        await tx.trainerAssignment.create({
          data: { trainerId: trainer.id, horseId: horse.id, userId: player.id },
        });
        expect(await getTrainingSheet(player.id, horse.id, new Date(), tx)).toMatchObject({
          group: 'ready',
          trainer: { name: 'Owen Hale' },
        });
        const asked = { group: 'ready', find: '', entered: false, page: 1 };
        const data = await getTrainingGrounds(player.id, asked, new Date(), tx);
        expect(data.counts).toMatchObject({ ready: 1, noTrainer: 0 });
        throw rollBack;
      }),
    ).rejects.toBe(rollBack);
  });

  it('says what care the horse has', async () => {
    const player = await makePlayer();
    const cared = await makeHorse(player, 'Cared', {
      lastShod: new Date(),
      tack: { bridle: 'all-purpose-bridle' },
    });
    const bare = await makeHorse(player, 'Bare', {
      lastFedDate: inDays(-2),
      lastShod: inDays(-9),
      tack: { halter: 'leather-halter' },
    });
    expect((await player.sheet(cared.id)).care).toEqual({
      fedToday: true,
      shodThisWeek: true,
      hasTack: true,
    });
    expect((await player.sheet(bare.id)).care).toEqual({
      fedToday: false,
      shodThisWeek: false,
      hasTack: false,
    });
  });

  it('sends these facts and nothing else', async () => {
    const player = await makePlayer();
    const horse = await makeReadyHorse(player, 'Plain Facts', {
      trainerStarCarry: 31,
      imageUrl: '/images/x.webp',
    });
    await makeShow(player, [horse]);
    const sheet = await player.sheet(horse.id);
    expect(Object.keys(sheet).sort()).toEqual([
      'care',
      'disciplines',
      'gain',
      'group',
      'horse',
      'nextEligibleAt',
      'reason',
      'reasonKind',
      'shows',
      'trainer',
    ]);
    expect(sheet.horse).toEqual({
      id: horse.id,
      name: 'Plain Facts',
      breed: 'Thoroughbred',
      ageYears: 8,
      imageUrl: '/images/x.webp',
    });
    expect(sheet.trainer).toEqual({ name: 'Owen Hale' });
    const data = await player.list();
    expect(Object.keys(data).sort()).toEqual(['counts', 'horses', 'page', 'total', 'totalPages']);
    expect(data.horses).toEqual([
      {
        ...sheet.horse,
        reason: null,
        reasonKind: null,
        nextEligibleAt: null,
        entered: ['Dressage'],
      },
    ]);
  });
});

// ── The list ────────────────────────────────────────────────────────────────────────────────

describe("the player's horses in four groups", () => {
  it('sorts every horse by the rules of the train call, and the sheet agrees', async () => {
    const player = await makePlayer();
    const resting = inDays(2);
    const make = (name, extra) => makeHorse(player, name, extra);
    const ready = await make('Ready');
    const trained = await make('Trained', { trainingCooldown: resting });
    const noTrainer = await make('No Trainer', { trainingCooldown: resting });
    const trainerGone = await make('Trainer Gone');
    const foal = await make('Foal', { age: 2, trainingCooldown: resting });
    const retired = await make('Retired', { age: 21 });
    const unwell = await make('Unwell', { healthStatus: 'Injured' });
    const hungry = await make('Hungry', { lastFedDate: null, lastVettedDate: null });
    await assign(player, await makeTrainer(player), [ready, trained, foal, retired, unwell]);
    await assign(player, await makeTrainer(player, { retired: true }), [trainerGone]);

    const counts = { ready: 1, trained: 1, noTrainer: 2, ineligible: 4 };
    const needsTrainer = name => `${name} needs a trainer before training. Assign a trainer first.`;
    const expected = {
      ready: [[ready, null, null, null]],
      trained: [[trained, 'trained', null, resting.toISOString()]],
      noTrainer: [
        [noTrainer, 'noTrainer', needsTrainer('No Trainer'), null],
        [trainerGone, 'noTrainer', needsTrainer('Trainer Gone'), null],
      ],
      ineligible: [
        [foal, 'underAge', 'Under 3', null],
        [hungry, 'badHealth', expect.stringContaining('Hungry is in Bad health'), null],
        [retired, 'retired', 'Retired', null],
        [unwell, 'badHealth', 'A horse in Bad health cannot train - visit the Vet', null],
      ],
    };
    for (const [group, rows] of Object.entries(expected)) {
      const data = await player.list({ group });
      expect(data).toMatchObject({ counts, total: rows.length, page: 1, totalPages: 1 });
      expect(data.horses.map(h => [h.id, h.reasonKind, h.reason, h.nextEligibleAt])).toEqual(
        rows.map(([horse, ...rest]) => [horse.id, ...rest]),
      );
      for (const [horse, reasonKind, reason, nextEligibleAt] of rows) {
        const sheet = await player.sheet(horse.id);
        expect(sheet).toMatchObject({ group, reasonKind, reason, nextEligibleAt });
        expect(sheet.gain).toBe(group === 'ready' ? 5 : null);
      }
    }
    expect((await player.sheet(trainerGone.id)).trainer).toBeNull();
  }, 60_000);

  it('answers an empty stable', async () => {
    const player = await makePlayer();
    expect(await player.list()).toEqual({
      counts: { ready: 0, trained: 0, noTrainer: 0, ineligible: 0 },
      total: 0,
      page: 1,
      totalPages: 0,
      horses: [],
    });
  });

  it('refuses a request it cannot read', async () => {
    const player = await makePlayer();
    const requests = [
      { group: 'all' },
      { group: ['ready', 'trained'] },
      { page: '0' },
      { page: '1.5' },
      { page: 'x' },
      { find: ['a', 'b'] },
      { find: 'a'.repeat(101) },
      { entered: 'yes' },
    ];
    for (const query of requests) {
      const { status } = await player.get(base).query(query);
      expect({ query, status }).toEqual({ query, status: 400 });
    }
  });
});

describe('a stable of 200', () => {
  let player;
  let herd;

  beforeAll(async () => {
    player = await makePlayer();
    const rows = [];
    // Two horses share the name Herd 000; the first made is the last by name.
    for (let i = 199; i >= 0; i -= 1) {
      rows.push(await horseData(player, `Herd ${String(i % 199).padStart(3, '0')}`));
    }
    await prisma.horse.createMany({ data: rows });
    herd = await prisma.horse.findMany({
      where: { userId: player.id },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true },
    });
    horseIds.push(...herd.map(({ id }) => id));
    await assign(player, await makeTrainer(player), herd);
    for (let i = 0; i < 8; i += 1) {
      await makeShow(player, herd.slice(0, 120));
    }
  }, 60_000);

  it('gives 50 a page by name, then id, with no horse twice', async () => {
    const seen = [];
    for (const page of [1, 2, 3, 4]) {
      const data = await player.list({ page });
      expect(data).toMatchObject({ total: 200, page, totalPages: 4 });
      expect(data.horses).toHaveLength(50);
      seen.push(...data.horses.map(({ id }) => id));
    }
    expect(seen).toEqual(herd.map(({ id }) => id));
    expect((await player.list({ page: 5 })).horses).toEqual([]);
  });

  it('finds part of a name in any case; the counts stay those of the whole stable', async () => {
    const data = await player.list({ find: ' hERD 19 ' });
    const wanted = herd.filter(({ name }) => name.startsWith('Herd 19'));
    expect(wanted).toHaveLength(9);
    expect(data).toMatchObject({ counts: { ready: 200 }, total: 9, totalPages: 1 });
    expect(data.horses.map(({ id }) => id)).toEqual(wanted.map(({ id }) => id));
    expect(await player.list({ find: '%' })).toMatchObject({ counts: { ready: 200 }, total: 0 });
  });

  it('keeps to the horses entered in shows', async () => {
    const data = await player.list({ entered: 'true', page: 3 });
    expect(data).toMatchObject({ counts: { ready: 200 }, total: 120, totalPages: 3 });
    expect(data.horses.map(({ id }) => id)).toEqual(herd.slice(100, 120).map(({ id }) => id));
    expect(data.horses.every(({ entered }) => entered.join() === 'Dressage')).toBe(true);
  });

  it('needs no more database statements than a stable of one', async () => {
    const small = await makePlayer();
    const only = await makeReadyHorse(small, 'Herd 000');
    await makeShow(small, [only]);
    const statementsOf = async (who, path, query) => {
      const call = () => who.get(path).query(query);
      expect((await call()).status).toBe(200); // the first call may fill a cache
      return (await recorder.measure(call)).statements.length;
    };
    for (const query of [{}, { entered: 'true' }, { find: 'Herd' }]) {
      const one = await statementsOf(small, base, query);
      expect(one).toBeGreaterThan(2);
      expect(await statementsOf(player, base, query)).toBe(one);
    }
    expect(await statementsOf(player, `${base}/${herd[0].id}`, {})).toBe(
      await statementsOf(small, `${base}/${only.id}`, {}),
    );
  }, 60_000);
});

// ── Whose horses ────────────────────────────────────────────────────────────────────────────

describe('only her own horses', () => {
  let owner;
  let other;
  let horse;

  beforeEach(async () => {
    owner = await makePlayer();
    other = await makePlayer();
    horse = await makeReadyHorse(owner, 'Private');
  });

  it("answers another player's horse as one that does not exist", async () => {
    const theirs = await other.get(`${base}/${horse.id}`);
    const missing = await other.get(`${base}/2147483647`);
    expect(theirs.status).toBe(404);
    expect(theirs.body).toEqual(missing.body);
    expect((await other.get(`${base}/abc`)).status).toBe(400);
    // A player id in the request changes nothing.
    expect(await other.list({ userId: owner.id })).toMatchObject({
      counts: { ready: 0, trained: 0, noTrainer: 0, ineligible: 0 },
      horses: [],
    });
  });

  it('needs a signed-in player', async () => {
    expect((await request(app).get(base).set('Origin', origin)).status).toBe(401);
    const sheet = await request(app).get(`${base}/${horse.id}`).set('Origin', origin);
    expect(sheet.status).toBe(401);
  });

  it("keeps a sold horse's old entries from both players", async () => {
    await makeShow(owner, [horse]);
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: other.id } });

    expect((await other.sheet(horse.id)).shows).toEqual([]);
    expect((await other.list({ group: 'ready' })).horses).toMatchObject([{ id: horse.id, entered: [] }]);
    expect((await other.list({ entered: 'true' })).horses).toEqual([]);
    expect((await owner.list({ entered: 'true' })).horses).toEqual([]);
    expect((await owner.get(`${base}/${horse.id}`)).status).toBe(404);
  });
});
