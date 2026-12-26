/**
 * Equoria-prcv0 (owner rulings Q-DESK-977 A and Q-DESK-978 A): a Premium player who holds the
 * Competitor job learns 3 of a rider's hidden items every 50 shows instead of every 100. The
 * rider's star, pay and show score do not move.
 *
 * Real rows in the test database and the real show settlement; only the luck is fixed, so two
 * equal entries score the same. Id-scoped fail-loud cleanup.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse } from './helpers/createTestHorse.mjs';
import { giveStaffGrowthProfile } from './helpers/staffGrowthFixture.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { hiredStaffFee } from '../constants/staffLevels.mjs';
import { disciplineValues, horseTemperamentValues } from '../constants/schema.mjs';
import { traitRosterIds } from '../modules/traits/index.mjs';
import { executeClosedShows } from '../modules/competition/index.mjs';
import { choosePlayerJob } from '../modules/economy/membership/services/playerJobs.mjs';

const prefix = 'TestFixture-prcv0-rider';
const tag = () => randomBytes(4).toString('hex');
const userIds = [];
const riderIds = [];
const horseIds = [];
const showIds = [];
const dayMs = 24 * 60 * 60 * 1000;
const fromNow = days => new Date(Date.now() + days * dayMs);
const cleanup = createCleanupTracker();

const ofUsers = () => ({ userId: { in: userIds } });
for (const [label, remove] of [
  ['competitionResult', () => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } })],
  ['showEntry', () => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } })],
  ['show', () => prisma.show.deleteMany({ where: { id: { in: showIds } } })],
  ['horseXpEvent', () => prisma.horseXpEvent.deleteMany({ where: { horseId: { in: horseIds } } })],
  ['riderAssignment', () => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } })],
  ['rider', () => prisma.rider.deleteMany({ where: { id: { in: riderIds } } })],
  ['horse', () => prisma.horse.deleteMany({ where: { id: { in: horseIds } } })],
  ['notification', () => prisma.notification.deleteMany({ where: ofUsers() })],
  ['userTransaction', () => prisma.userTransaction.deleteMany({ where: ofUsers() })],
  ['xpEvent', () => prisma.xpEvent.deleteMany({ where: ofUsers() })],
  ['playerJob', () => prisma.playerJob.deleteMany({ where: ofUsers() })],
  ['premiumMembership', () => prisma.premiumMembership.deleteMany({ where: ofUsers() })],
  ['user', () => prisma.user.deleteMany({ where: { id: { in: userIds } } })],
]) {
  cleanup.add(remove, label);
}

afterAll(() => cleanup.run(), 60000);

/** A player; `job` is saved as theirs, with Premium running until `premiumEnds` (null: never Premium). */
async function makeUser({ job = null, premiumEnds = fromNow(30) } = {}) {
  const t = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${t}`,
      email: `${prefix}-${t}@example.com`,
      password: 'not-a-login',
      firstName: 'Competitor',
      lastName: 'Tester',
      money: 5000,
    },
  });
  userIds.push(user.id);
  if (premiumEnds) {
    await prisma.premiumMembership.create({
      data: { userId: user.id, level: 1, startsAt: fromNow(-60), endsAt: premiumEnds, monthsGiven: 1 },
    });
  }
  if (job) {
    await prisma.playerJob.create({ data: { userId: user.id, job, pickedAt: fromNow(-40) } });
  }
  return user;
}

/** Twelve hidden items, the same for every rider this file makes. */
async function hiddenItems() {
  const breeds = await prisma.breed.findMany({ select: { id: true }, orderBy: { id: 'asc' }, take: 2 });
  const item = kind => value => ({ kind, value, sign: 'positive', revealed: false });
  return [
    ...traitRosterIds.slice(0, 4).map(item('trait')),
    ...disciplineValues.slice(0, 4).map(item('discipline')),
    ...horseTemperamentValues.slice(0, 2).map(item('temperament')),
    ...breeds.map(b => b.id).map(item('breed')),
  ];
}

/** A rider on `user`'s staff (null: in the hire pool) with `showsAtLevel` shows ridden. */
async function makeRider(user, showsAtLevel) {
  const rider = await prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `prcv0-${tag()}`,
      personality: 'methodical',
      userId: user?.id ?? null,
    },
  });
  riderIds.push(rider.id);
  await giveStaffGrowthProfile(prisma, 'rider', rider.id, await hiddenItems());
  await prisma.riderGrowthProfile.update({ where: { riderId: rider.id }, data: { showsAtLevel } });
  return rider;
}

/** A horse of `user` ridden by `rider`; every one is the same horse on paper. */
async function mount(user, rider) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-h-${tag()}`,
      sex: 'Mare',
      age: 7,
      dateOfBirth: birthDateForAge(7),
      userId: user.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      temperament: 'Calm',
      epigeneticModifiers: { positive: [], negative: [], hidden: [] },
    },
    horseIds,
  );
  await prisma.riderAssignment.create({
    data: { riderId: rider.id, horseId: horse.id, userId: user.id, isActive: true },
  });
  return horse;
}

/** One show these horses of `user` are entered in, settled by the real nightly run. */
async function ride(user, horses) {
  const closed = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-s-${tag()}`,
      discipline: 'Dressage',
      entryFee: 0,
      levelMin: 1,
      levelMax: 999,
      prize: 0,
      runDate: closed,
      status: 'open',
      openDate: fromNow(-8),
      closeDate: closed,
      createdByUserId: user.id,
    },
  });
  showIds.push(show.id);
  for (const horse of horses) {
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: horse.id, userId: user.id, feePaid: 0 },
    });
  }
  await executeClosedShows({ body: { showIds: [show.id] } }, null, {
    scoreRng: () => 0.5,
    statGainRng: () => 0.99,
  });
  return prisma.competitionResult.findMany({ where: { showId: show.id }, orderBy: { id: 'asc' } });
}

/** A rider with a horse, both of a new player. */
async function stable(showsAtLevel, userOptions) {
  const user = await makeUser(userOptions);
  const rider = await makeRider(user, showsAtLevel);
  const horse = await mount(user, rider);
  return { user, rider, horse };
}

const profileOf = riderId => prisma.riderGrowthProfile.findUnique({ where: { riderId } });
const shownOf = async riderId => (await profileOf(riderId)).items.filter(item => item.revealed);
const newsOf = userId =>
  prisma.notification.findMany({
    where: { userId, type: { in: ['staffStarGained', 'staffItemRevealed'] } },
  });

describe('rider discoveries in a settled show (Equoria-prcv0)', () => {
  it('a Premium player can now take the Competitor job', async () => {
    const user = await makeUser();
    await expect(choosePlayerJob(user.id, 'competitor')).resolves.toMatchObject({
      premium: true,
      job: 'competitor',
    });
  });

  it('with the job, the 50th show brings 3 items to light and claims no star', async () => {
    const { user, rider, horse } = await stable(49, { job: 'competitor' });

    await ride(user, [horse]);

    expect(await shownOf(rider.id)).toHaveLength(3);
    expect((await profileOf(rider.id)).showsAtLevel).toBe(50);
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).starLevel).toBe('rookie');
    const news = await newsOf(user.id);
    expect(news.map(n => n.type)).toEqual(Array(3).fill('staffItemRevealed'));
    expect(news.every(n => typeof n.payload.itemLabel === 'string')).toBe(true);
  }, 60000);

  it('counts the 50th show once when two of the rider’s horses pass it in one show', async () => {
    const { user, rider, horse } = await stable(49, { job: 'competitor' });
    const second = await mount(user, rider);

    await ride(user, [horse, second]);

    expect((await profileOf(rider.id)).showsAtLevel).toBe(51);
    expect(await shownOf(rider.id)).toHaveLength(3);
    expect(await newsOf(user.id)).toHaveLength(3);
  }, 60000);

  it.each([
    ['no job', { premiumEnds: null }],
    ['another job', { job: 'herbalist' }],
    ['Premium that has ended', { job: 'competitor', premiumEnds: fromNow(-1) }],
  ])(
    'with %s, the 50th show brings nothing',
    async (_label, userOptions) => {
      const { user, rider, horse } = await stable(49, userOptions);

      await ride(user, [horse]);

      expect((await profileOf(rider.id)).showsAtLevel).toBe(50);
      expect(await shownOf(rider.id)).toHaveLength(0);
      expect(await newsOf(user.id)).toHaveLength(0);
    },
    60000,
  );

  it('gives nothing back to a job taken after the 50th show', async () => {
    const { user, rider, horse } = await stable(60, { job: 'competitor' });

    await ride(user, [horse]);

    expect(await shownOf(rider.id)).toHaveLength(0);
  }, 60000);

  it('keeps what came to light when the job is dropped, and only the star reveals after', async () => {
    const { user, rider, horse } = await stable(49, { job: 'competitor' });
    await ride(user, [horse]);
    const found = await shownOf(rider.id);
    expect(found).toHaveLength(3);

    await prisma.playerJob.update({ where: { userId: user.id }, data: { job: 'herbalist' } });
    await prisma.riderGrowthProfile.update({ where: { riderId: rider.id }, data: { showsAtLevel: 99 } });
    await ride(user, [horse]);

    const after = await shownOf(rider.id);
    expect(after).toHaveLength(6);
    expect(after).toEqual(expect.arrayContaining(found));

    // Novice now: the 50th show of this star brings nothing without the job.
    await prisma.riderGrowthProfile.update({ where: { riderId: rider.id }, data: { showsAtLevel: 49 } });
    await ride(user, [horse]);
    expect(await shownOf(rider.id)).toHaveLength(6);
  }, 90000);

  it.each([
    [49, 'rookie', 3, 0],
    [99, 'novice', 3, 3],
  ])(
    'from %i shows, star, pay, count and show score are the same with and without the job',
    async (shows, star, withJob, withoutJob) => {
      const outcome = async userOptions => {
        const { user, rider, horse } = await stable(shows, userOptions);
        const [result] = await ride(user, [horse]);
        const row = await prisma.rider.findUnique({ where: { id: rider.id } });
        return {
          facts: {
            star: row.starLevel,
            pay: hiredStaffFee(row),
            rides: row.totalCompetitions,
            showsAtLevel: (await profileOf(rider.id)).showsAtLevel,
            score: String(result.score),
          },
          shown: (await shownOf(rider.id)).length,
        };
      };
      const competitor = await outcome({ job: 'competitor' });
      const plain = await outcome({ premiumEnds: null });

      expect(competitor.facts.star).toBe(star);
      expect(competitor.facts).toEqual(plain.facts);
      expect([competitor.shown, plain.shown]).toEqual([withJob, withoutJob]);
    },
    90000,
  );

  it('a rider with no owner settles as before', async () => {
    const user = await makeUser({ job: 'competitor' });
    const rider = await makeRider(null, 49);
    const horse = await mount(user, rider);

    const results = await ride(user, [horse]);

    expect(results).toHaveLength(1);
    expect((await profileOf(rider.id)).showsAtLevel).toBe(50);
    expect(await shownOf(rider.id)).toHaveLength(0);
    expect(await newsOf(user.id)).toHaveLength(0);
  }, 60000);
});
