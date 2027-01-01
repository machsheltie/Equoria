/**
 * The scene of a horse's first Championship win (Equoria-km1aw; Q-DESK-1165 A, 1222 A, 1223 A).
 *
 * Real app, JWT, CSRF and database, no mocks. Every title here is written by the settlement's own
 * recordHorsePrestigeTx, from a field with its placings and the owners at the run.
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
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { competitionDateOfBirth } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { recordHorsePrestigeTx } from '../../horses/index.mjs';
import * as sceneService from '../services/championshipScene.mjs';
import { majorEventColumns } from './helpers/prestigeRankFixtures.mjs';

const prefix = 'TestFixture-km1aw';
const origin = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
// Its own breed: a borrowed one can be deleted by a file running beside this one (Equoria-zvib4).
let registryBreedId;
let csrf;
let rivals;

async function makeUser(data = {}) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${tag}@test.local`,
      username: `km1aw${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Ribbon',
      lastName: 'Winner',
      money: 1000,
      ...data,
    },
  });
  userIds.push(user.id);
  return user;
}

const makeHorse = (userId, name, data = {}) =>
  createTestHorse(
    prisma,
    {
      name: `${prefix}-${name}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId,
      ...data,
    },
    horseIds,
  );

/**
 * A show `horse` won while `ownerId` owned it, with its Prestige recorded as settlement does.
 * `rivalCount` 4 makes a field of five horses and five owners, the smallest that gives a title.
 */
async function winShow(
  horse,
  ownerId,
  { eventClass = 'championship', discipline = 'Dressage', daysAgo = 1, rivalCount = 4, staged = false } = {},
) {
  const settledAt = new Date(Date.now() - daysAgo * dayMs);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-${discipline}-${uid()}`,
      showType: 'ridden',
      discipline,
      entryFee: 250,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      openDate: new Date(settledAt.getTime() - 7 * dayMs),
      closeDate: settledAt,
      runDate: settledAt,
      status: 'completed',
      ...(staged ? { stagedOrdering: [{ horseId: horse.id, placement: 1 }] } : {}),
      // The database wants a breed on a registry Championship, and on no other show.
      ...(eventClass === 'registryChampionship' ? { registryBreedId } : {}),
      // majorEventKey writes keys for Championships and Qualifiers only; the other titled
      // classes need any key of their own for settlement to trust the class.
      ...(['championship', 'qualifier'].includes(eventClass)
        ? majorEventColumns({ eventClass, showType: 'ridden', discipline })
        : { prestigeEventClass: eventClass, prestigeOccurrenceKey: `${eventClass}/${uid()}` }),
    },
  });
  showIds.push(show.id);
  const field = [
    { horseId: horse.id, ownerId, placement: 1, runOwnerId: ownerId, ranAt: settledAt },
    ...rivals.slice(0, rivalCount).map(({ user, horse: rival }, i) => ({
      horseId: rival.id,
      ownerId: user.id,
      placement: i + 2,
      runOwnerId: user.id,
      ranAt: settledAt,
    })),
  ];
  await prisma.$transaction(tx => recordHorsePrestigeTx(tx, { show, field, horseId: horse.id, settledAt }));
  return show;
}

const tokenOf = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

async function scenesOf(user) {
  const res = await request(app)
    .get('/api/v1/championship-scenes')
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenOf(user)}`);
  expect(res.status).toBe(200);
  expect(res.text).not.toContain('runOwner');
  return res.body.data.scenes;
}

const horsesOf = async user => (await scenesOf(user)).map(({ horseId }) => horseId);

const post = (user, path, body = {}) =>
  request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenOf(user)}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);

const markSeen = (user, horseId) => post(user, `/api/v1/championship-scenes/${horseId}/seen`);

const settingsOf = async user =>
  (await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { settings: true } })).settings;

beforeAll(async () => {
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds } } }), 'sales');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  const registryBreed = await prisma.breed.create({
    data: {
      name: `TestFixture-zvib4-scene-${randomBytes(6).toString('hex')}`,
      description: 'registry championship breed',
    },
  });
  registryBreedId = registryBreed.id;
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: registryBreed.id } }), 'breed');
  csrf = await fetchCsrf(app);
  rivals = [];
  for (let i = 0; i < 4; i += 1) {
    const user = await makeUser();
    rivals.push({ user, horse: await makeHorse(user.id, `Rival${i}`) });
  }
}, 60000);

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanup.run();
}, 60000);

describe('the scene of a first Championship win', () => {
  it('names the horse, its picture and the Championship, and waits until it is marked seen', async () => {
    const player = await makeUser();
    const horse = await makeHorse(player.id, 'Moonflower', { imageUrl: '/images/moonflower.webp' });
    const show = await winShow(horse, player.id);

    expect(await scenesOf(player)).toEqual([
      expect.objectContaining({
        horseId: horse.id,
        horseName: horse.name,
        imageUrl: '/images/moonflower.webp',
        championshipName: show.name,
      }),
    ]);
    // Not marked: a visit whose save failed shows it again.
    expect(await horsesOf(player)).toEqual([horse.id]);

    expect((await markSeen(player, horse.id)).status).toBe(200);
    expect(await scenesOf(player)).toEqual([]);
  });

  it('may be marked from two tabs at once, and again later', async () => {
    const player = await makeUser();
    const horse = await makeHorse(player.id, 'TwoTabs');
    await winShow(horse, player.id);

    const both = await Promise.all([markSeen(player, horse.id), markSeen(player, horse.id)]);
    expect(both.map(({ status }) => status)).toEqual([200, 200]);
    expect((await markSeen(player, horse.id)).status).toBe(200);
    expect(await scenesOf(player)).toEqual([]);
  });

  it('keeps every other setting, and both horses marked at the same moment', async () => {
    const player = await makeUser({
      settings: { lastWeeklyClaimDate: '2026-12-21', welcomeSeen: true },
    });
    const first = await makeHorse(player.id, 'First');
    const second = await makeHorse(player.id, 'Second');
    await winShow(first, player.id, { daysAgo: 2 });
    await winShow(second, player.id, { daysAgo: 1 });
    expect(await horsesOf(player)).toEqual([first.id, second.id]);

    await Promise.all([markSeen(player, first.id), markSeen(player, second.id)]);
    expect(await settingsOf(player)).toEqual({
      lastWeeklyClaimDate: '2026-12-21',
      welcomeSeen: true,
      championshipScenesSeen: { [first.id]: true, [second.id]: true },
    });
    expect(await scenesOf(player)).toEqual([]);
  });

  it('leaves the second horse waiting when only the first was seen', async () => {
    const player = await makeUser();
    const first = await makeHorse(player.id, 'SeenOne');
    const second = await makeHorse(player.id, 'WaitingOne');
    await winShow(first, player.id, { daysAgo: 2 });
    await winShow(second, player.id, { daysAgo: 1 });
    await markSeen(player, first.id);
    expect(await horsesOf(player)).toEqual([second.id]);
  });

  /** The horses that the answer to a "seen" still names. */
  const stillNamed = res => {
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('runOwner');
    return res.body.data.scenes.map(({ horseId }) => horseId);
  };

  it('answers a mark with the scenes that remain, as the list itself gives them', async () => {
    const player = await makeUser();
    const first = await makeHorse(player.id, 'AnswerFirst');
    const second = await makeHorse(player.id, 'AnswerSecond', { imageUrl: '/images/second.webp' });
    const third = await makeHorse(player.id, 'AnswerThird');
    await winShow(first, player.id, { daysAgo: 3 });
    await winShow(second, player.id, { daysAgo: 2 });
    await winShow(third, player.id, { daysAgo: 1 });
    // This one's show still pays its placings.
    await winShow(await makeHorse(player.id, 'AnswerUnpaid'), player.id, { staged: true });

    const answer = await markSeen(player, first.id);
    expect(stillNamed(answer)).toEqual([second.id, third.id]);
    expect(answer.body.data.horseId).toBe(first.id);
    expect(answer.body.data.scenes).toEqual(await scenesOf(player));
    expect(answer.headers['cache-control']).toBe('no-store');

    // Another computer marks the other two; this one still shows the first and marks it again.
    expect(stillNamed(await markSeen(player, second.id))).toEqual([third.id]);
    expect(stillNamed(await markSeen(player, third.id))).toEqual([]);
    expect(stillNamed(await markSeen(player, first.id))).toEqual([]);
  });

  it('has the later of two marks at the same moment know of the other', async () => {
    const player = await makeUser();
    const first = await makeHorse(player.id, 'MomentFirst');
    const second = await makeHorse(player.id, 'MomentSecond');
    await winShow(first, player.id, { daysAgo: 2 });
    await winShow(second, player.id, { daysAgo: 1 });

    const both = await Promise.all([markSeen(player, first.id), markSeen(player, second.id)]);
    // Whichever the server took first still names the other horse.
    expect([
      [[second.id], []],
      [[], [first.id]],
    ]).toContainEqual(both.map(stillNamed));
  });

  it('does not name a horse whose own mark was under way when this one came', async () => {
    const player = await makeUser();
    const first = await makeHorse(player.id, 'WaitsFirst');
    const second = await makeHorse(player.id, 'WaitsSecond');
    await winShow(first, player.id, { daysAgo: 2 });
    await winShow(second, player.id, { daysAgo: 1 });

    const barrier = await holdLock(barrierClient, tx =>
      updateUserSettingsPaths(tx, player.id, {
        merge: { [sceneService.championshipScenesSeenKey]: { [String(second.id)]: true } },
      }),
    );
    let marking;
    try {
      // supertest sends a request only once it is waited for.
      marking = markSeen(player, first.id).then(res => res);
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }
    expect(stillNamed(await marking)).toEqual([]);
  });

  it('gives no second scene for a later Championship in another discipline', async () => {
    const player = await makeUser();
    const horse = await makeHorse(player.id, 'Twice');
    const show = await winShow(horse, player.id, { daysAgo: 9 });
    await winShow(horse, player.id, { discipline: 'Racing', daysAgo: 1 });
    expect((await scenesOf(player)).map(scene => scene.championshipName)).toEqual([show.name]);

    await markSeen(player, horse.id);
    expect(await scenesOf(player)).toEqual([]);
  });

  it('stays with the seller after a real sale, also when the buyer wins the next one', async () => {
    const seller = await makeUser();
    const buyer = await makeUser({ money: 5000 });
    const horse = await makeHorse(seller.id, 'Sold', { forSale: true, salePrice: 100 });
    await winShow(horse, seller.id, { daysAgo: 2 });

    const bought = await post(buyer, `/api/v1/marketplace/buy/${horse.id}`, { price: 100 });
    expect(bought.status).toBe(200);
    const now = await prisma.horse.findUniqueOrThrow({ where: { id: horse.id } });
    expect(now.userId).toBe(buyer.id);

    await winShow(horse, buyer.id, { discipline: 'Racing', daysAgo: 1 });
    expect(await scenesOf(buyer)).toEqual([]);
    expect((await markSeen(buyer, horse.id)).status).toBe(404);
    expect(await horsesOf(seller)).toEqual([horse.id]);

    expect((await markSeen(seller, horse.id)).status).toBe(200);
    expect(await scenesOf(seller)).toEqual([]);
  });

  it('writes nothing for a player who marks a horse whose scene is not theirs', async () => {
    const player = await makeUser();
    const stranger = await makeUser();
    const horse = await makeHorse(player.id, 'NotYours');
    await winShow(horse, player.id);
    const before = await settingsOf(stranger);

    expect(await scenesOf(stranger)).toEqual([]);
    expect((await markSeen(stranger, horse.id)).status).toBe(404);
    expect(await settingsOf(stranger)).toEqual(before);
    expect(await horsesOf(player)).toEqual([horse.id]);
  });

  it.each([
    ['a Championship too small for a title', { rivalCount: 3 }],
    ['a Qualifier', { eventClass: 'qualifier' }],
  ])('gives no scene for %s, and still gives it for the first title', async (_what, win) => {
    const player = await makeUser();
    const horse = await makeHorse(player.id, 'NoTitle');
    const show = await winShow(horse, player.id, win);
    expect(
      await prisma.horsePrestigeEvent.count({
        where: { showId: show.id, horseId: horse.id, placement: 1 },
      }),
    ).toBe(1);
    expect(await scenesOf(player)).toEqual([]);
    expect((await markSeen(player, horse.id)).status).toBe(404);

    const titled = await winShow(horse, player.id, { daysAgo: 0 });
    expect((await scenesOf(player)).map(scene => scene.championshipName)).toEqual([titled.name]);
  });

  it.each(['registryChampionship', 'seasonalChampionship', 'prestigeInvitational'])(
    'gives no scene for the title of a %s',
    async eventClass => {
      const player = await makeUser();
      const horse = await makeHorse(player.id, 'OtherTitle');
      await winShow(horse, player.id, { eventClass });
      // It is a title, but not the Championship title the scene is for.
      expect(await prisma.horsePrestigeAward.count({ where: { horseId: horse.id, kind: 'title' } })).toBe(1);
      expect(await scenesOf(player)).toEqual([]);
      expect((await markSeen(player, horse.id)).status).toBe(404);
    },
  );

  it('waits until every placing of the show is paid', async () => {
    const player = await makeUser();
    const horse = await makeHorse(player.id, 'Unpaid');
    const show = await winShow(horse, player.id, { staged: true });
    expect(await scenesOf(player)).toEqual([]);
    expect((await markSeen(player, horse.id)).status).toBe(404);

    await prisma.show.update({ where: { id: show.id }, data: { stagedOrdering: Prisma.DbNull } });
    expect(await horsesOf(player)).toEqual([horse.id]);
  });

  it('refuses a horse id it cannot read, and a visitor who is not signed in', async () => {
    const player = await makeUser();
    for (const id of ['0', 'abc', '1.5', '2147483648']) {
      expect((await markSeen(player, id)).status).toBe(400);
    }
    const visitor = await request(app).get('/api/v1/championship-scenes').set('Origin', origin);
    expect(visitor.status).toBe(401);
  });
});

describe('the profile says whether a scene is waiting', () => {
  /** The yes/no in the player's own profile. It names no horse and no other player. */
  async function isWaiting(user, path = '/api/v1/auth/profile') {
    const res = await request(app)
      .get(path)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${tokenOf(user)}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).not.toContain('runOwner');
    expect(res.text).not.toContain(sceneService.championshipScenesSeenKey);
    return res.body.data.user.championshipSceneWaiting;
  }

  it('says no without a win, yes until the last scene is seen, then no', async () => {
    const player = await makeUser();
    expect(await isWaiting(player)).toBe(false);
    const first = await makeHorse(player.id, 'FlagFirst');
    const second = await makeHorse(player.id, 'FlagSecond');
    await winShow(first, player.id, { daysAgo: 2 });
    await winShow(second, player.id, { daysAgo: 1 });
    expect(await isWaiting(player)).toBe(true);
    expect(await isWaiting(player, '/api/v1/auth/me')).toBe(true);

    await markSeen(player, first.id);
    expect(await isWaiting(player)).toBe(true);
    await markSeen(player, second.id);
    expect(await isWaiting(player)).toBe(false);

    // A later title of a horse whose scene was seen is no new scene.
    await winShow(first, player.id, { discipline: 'Racing', daysAgo: 0 });
    expect(await isWaiting(player)).toBe(false);
  });

  it('says it to the owner on the night only, also after a sale', async () => {
    const seller = await makeUser();
    const buyer = await makeUser();
    const horse = await makeHorse(seller.id, 'FlagSold');
    await winShow(horse, seller.id, { daysAgo: 2 });
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
    await winShow(horse, buyer.id, { discipline: 'Racing', daysAgo: 1 });
    expect(await isWaiting(seller)).toBe(true);
    expect(await isWaiting(buyer)).toBe(false);
  });

  it('says no while the show is still paying its placings, and yes when it has', async () => {
    const player = await makeUser();
    const horse = await makeHorse(player.id, 'FlagUnpaid');
    const show = await winShow(horse, player.id, { staged: true });
    expect(await isWaiting(player)).toBe(false);
    await prisma.show.update({ where: { id: show.id }, data: { stagedOrdering: Prisma.DbNull } });
    expect(await isWaiting(player)).toBe(true);
  });

  it('says yes when the lookup itself fails, so the page asks and no profile is lost', async () => {
    // PostgreSQL refuses a NUL in text: a real failed read.
    expect(await sceneService.isChampionshipSceneWaiting('\u0000', {})).toBe(true);
  });

  it('finds the wins of one player by an index', async () => {
    const rows = await prisma.$queryRaw`
      SELECT "indexdef" FROM "pg_indexes"
      WHERE "schemaname" = current_schema() AND "tablename" = 'horse_prestige_events'`;
    expect(rows.map(({ indexdef }) => indexdef)).toContainEqual(
      expect.stringMatching(/\("runOwnerId", "eventClass"\)$/),
    );
  });
});
