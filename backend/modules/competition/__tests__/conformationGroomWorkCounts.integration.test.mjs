/**
 * The horses a groom has presented, counted on its hidden growth profile (Equoria-ywieu.1; owner
 * rulings Q-DESK-542 and 543): one for each horse placed in a settled Conformation Show, the same
 * horses its stars count. Unlike the star count it never starts again at a new star and does not
 * stop at Expert. A withdrawn horse and a Parade add nothing, and a show counts once however
 * often it is settled. (The daily counts: modules/grooms/__tests__/groomWorkCounts.integration.test.mjs.)
 *
 * Real entries and real settlements on the real database.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { giveStaffGrowthProfile } from '../../../__tests__/helpers/staffGrowthFixture.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { ConformationShowAlreadySettledError } from '../services/conformationShowRun.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createConformationPayoutFixtures, evenLuck, resultsOf } from './helpers/conformationPayoutFixtures.mjs';

const prefix = 'TestFixture-ywieu1s';
const fixtures = createConformationPayoutFixtures(prefix);
const own = createCleanupTracker();
const dayMs = 24 * 60 * 60 * 1000;

const noWork = {
  careDays: 0,
  bondingDays: 0,
  youngstockDays: 0,
  horsesPresented: 0,
  lastCareDay: null,
  lastBondingDay: null,
  lastYoungstockDay: null,
};
const profileOf = groom => prisma.groomGrowthProfile.findUnique({ where: { groomId: groom.id } });
const starOf = async groom => (await prisma.groom.findUnique({ where: { id: groom.id } })).starLevel;

/** A due show in which one groom presents `count` horses of its player's, the best last. */
async function showOf(count, { starLevel = 'rookie', showsAtLevel = 0 } = {}) {
  const show = await fixtures.makeShow(0);
  const first = await fixtures.makeEntrant({ score: 50 });
  const { owner, groom } = first;
  await prisma.groom.update({ where: { id: groom.id }, data: { starLevel } });
  await giveStaffGrowthProfile(prisma, 'groom', groom.id);
  await prisma.groomGrowthProfile.update({ where: { groomId: groom.id }, data: { showsAtLevel } });
  const horses = [first.horse];
  for (let i = 1; i < count; i += 1) {
    const { horse } = await fixtures.makeEntrant({ owner, score: 50 + 10 * i });
    await prisma.groomAssignment.updateMany({ where: { foalId: horse.id }, data: { groomId: groom.id } });
    horses.push(horse);
  }
  for (const horse of horses) {
    await fixtures.enter(show, { owner, horse, groom });
  }
  return { show, owner, groom, horses };
}

const settle = (show, now = new Date()) => executeConformationShow(show.id, { now, rng: evenLuck });

afterAll(async () => {
  try {
    await own.run();
  } finally {
    await fixtures.cleanup();
  }
}, 120000);

describe('horses a groom presents in a Conformation Show', () => {
  it('counts each of the groom’s horses, beside the star count, and only for the groom who presented them', async () => {
    const { show, groom } = await showOf(3);
    const other = await fixtures.makeEntrant({ score: 90 });
    await fixtures.enter(show, other);
    await fixtures.close(show);
    expect(await settle(show)).toHaveLength(4);
    expect(await profileOf(groom)).toMatchObject({ ...noWork, horsesPresented: 3, showsAtLevel: 3 });
    expect(await profileOf(other.groom)).toMatchObject({ ...noWork, horsesPresented: 1, showsAtLevel: 1 });
  }, 120000);

  it('goes on counting where the star count starts again, and at Expert where it stops', async () => {
    const rising = await showOf(3, { showsAtLevel: 99 });
    await prisma.groomGrowthProfile.update({
      where: { groomId: rising.groom.id },
      data: { horsesPresented: 99 },
    });
    await fixtures.close(rising.show);
    await settle(rising.show);
    expect(await starOf(rising.groom)).toBe('novice');
    expect(await profileOf(rising.groom)).toMatchObject({ horsesPresented: 102, showsAtLevel: 2 });

    const expert = await showOf(2, { starLevel: 'expert' });
    await fixtures.close(expert.show);
    await settle(expert.show);
    expect(await starOf(expert.groom)).toBe('expert');
    expect(await profileOf(expert.groom)).toMatchObject({ horsesPresented: 2, showsAtLevel: 0 });
  }, 120000);

  it('adds nothing for a horse that was withdrawn', async () => {
    const { show, groom, horses } = await showOf(3);
    await fixtures.close(show);
    await prisma.horse.update({ where: { id: horses[1].id }, data: { gaitScores: { walk: 70 } } });

    const runNight = new Date();
    expect(await settle(show, runNight)).toEqual([]);
    expect(await profileOf(groom)).toMatchObject({ horsesPresented: 0, showsAtLevel: 0 });

    await settle(show, new Date(runNight.getTime() + 7 * dayMs + 60 * 1000));
    const withdrawn = (await resultsOf(show.id)).filter(row => row.placement === null);
    expect(withdrawn.map(row => row.horseId)).toEqual([horses[1].id]);
    expect(await profileOf(groom)).toMatchObject({ horsesPresented: 2, showsAtLevel: 2 });
  }, 120000);

  it('counts a show once when it is settled twice, at the same time and again later', async () => {
    const { show, groom } = await showOf(2);
    await fixtures.close(show);

    const runs = await Promise.allSettled([settle(show), settle(show)]);
    expect(runs.map(run => run.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(runs.find(run => run.status === 'rejected').reason).toBeInstanceOf(ConformationShowAlreadySettledError);
    expect(await profileOf(groom)).toMatchObject({ horsesPresented: 2, showsAtLevel: 2 });

    await expect(settle(show)).rejects.toBeInstanceOf(ConformationShowAlreadySettledError);
    expect(await profileOf(groom)).toMatchObject({ horsesPresented: 2, showsAtLevel: 2 });
  }, 120000);
});

it('a Parade counts for the rider only, as before', async () => {
  const { owner, horse, groom } = await fixtures.makeEntrant({
    horse: { dateOfBirth: competitionDateOfBirth(), age: 7 },
  });
  await giveStaffGrowthProfile(prisma, 'groom', groom.id);
  await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, own);
  const today = gameDayIndex(new Date());
  const noonOf = day => new Date(startOfGameDayIndex(day).getTime() + 12 * 60 * 60 * 1000);
  const parade = await prisma.show.create({
    data: {
      name: `${prefix}-parade-${randomBytes(4).toString('hex')}`,
      discipline: 'Dressage',
      showType: 'parade',
      entryFee: 0,
      levelMin: 0,
      levelMax: 999,
      prize: 0,
      status: 'open',
      openDate: noonOf(today - 8),
      closeDate: noonOf(today - 1),
      runDate: noonOf(today - 1),
      createdByUserId: owner.id,
    },
  });
  own.add(() => prisma.competitionResult.deleteMany({ where: { showId: parade.id } }), 'parade results');
  own.add(() => prisma.show.deleteMany({ where: { id: parade.id } }), 'parade');
  await prisma.showEntry.create({ data: { showId: parade.id, horseId: horse.id, userId: owner.id, feePaid: 0 } });

  await executeClosedShows({ body: { showIds: [parade.id] } }, null, {
    scoreRng: () => 0.5,
    statGainRng: () => 0.999,
  });

  expect(await resultsOf(parade.id)).toHaveLength(1);
  const { riderId } = await prisma.riderAssignment.findFirst({ where: { horseId: horse.id, isActive: true } });
  expect(await prisma.riderGrowthProfile.findUnique({ where: { riderId } })).toMatchObject({ showsAtLevel: 1 });
  expect(await profileOf(groom)).toMatchObject({ ...noWork, showsAtLevel: 0 });
}, 120000);
