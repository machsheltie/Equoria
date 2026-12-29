/**
 * Equoria-kwdrn (BF-13-FINAL, owner ruling 2026-12-04: all 7 days fed earns the
 * birth stat boost). The foal is born at 00:25 Eastern on day 7, so the breeding
 * day is one of the 7. A mare fed that morning cannot be fed again that day, so
 * the feed she already had has to count, or 6 of 7 is the most she can reach.
 *
 * Real database, real HTTP on all three breeding paths, real foaling; no mocks.
 * It sits here and not beside pregnancyFeedFoalBonus.integration.test.mjs because
 * it crosses horses, breeding and the marketplace.
 *
 * Days pass by back-dating the mare's row, never by moving the clock.
 */

import { describe, it, expect, beforeEach, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../packages/database/prismaClient.mjs';
import { createFoalFromPregnancy } from '../../modules/horses/services/foalingService.mjs';
import { feedHorse } from '../../modules/horses/services/horseFeedService.mjs';
import { horseStatNames } from '../../modules/horses/services/foalLineageStatBonus.mjs';
import { sameGameClockDaysLater, startOfGameDay } from '../../utils/gameTime.mjs';
import { horseArrivalCare } from '../../utils/horseArrivalCare.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import {
  sharedBreed,
  makePlayer,
  makeHorse,
  bookStud,
  breedOwnPair,
  requestPrivateStud,
  actOnRequest,
  buyHorseHttp,
  sendJson,
  holdRowLockUntil,
  disconnectLockClient,
  registerCleanup,
} from '../../modules/breeding/__tests__/helpers/studBookingFixtures.mjs';

const allStats100 = Object.fromEntries(horseStatNames.map(stat => [stat, 100]));

describe('Equoria-kwdrn: a feed given earlier on the breeding day counts toward the fully fed week', () => {
  const prefix = 'TestFixture-kwdrn';
  const cleanup = createCleanupTracker();
  const userIds = [];
  const horseIds = [];
  let breed;
  let owner;
  let studOwner;
  let ownSire;
  let mare;

  async function player(role) {
    const created = await makePlayer(prefix, role, 5000);
    userIds.push(created.user.id);
    await prisma.user.update({
      where: { id: created.user.id },
      data: {
        settings: {
          inventory: [
            { id: 'feed-elite', quantity: 20 },
            { id: 'feed-performance', quantity: 20 },
          ],
        },
      },
    });
    return created;
  }

  async function horse(spec) {
    const created = await makeHorse(prefix, { breedId: breed.id, ...spec });
    horseIds.push(created.id);
    return created;
  }

  const row = id => prisma.horse.findUniqueOrThrow({ where: { id } });
  const countsOf = async id => (await row(id)).pregnancyFeedingsByTier;
  // rng 0.99: no stat roll, so the mare's own stats stay put.
  const feed = (userId, horseId) => feedHorse({ userId, horseId, rng: () => 0.99 });

  /** The mare's row `days` Eastern days older (negative) or newer, at the same wall time. */
  async function moveDays(id, days) {
    const current = await row(id);
    const moved = date => (date ? sameGameClockDaysLater(date, days) : null);
    await prisma.horse.update({
      where: { id },
      data: {
        lastFedDate: moved(current.lastFedDate),
        hungerSince: moved(current.hungerSince),
        inFoalSinceDate: moved(current.inFoalSinceDate),
      },
    });
  }

  async function breed200(result) {
    const settled = await result;
    expect(settled).toMatchObject({ status: 200, body: { success: true } });
  }

  beforeEach(async () => {
    registerCleanup(cleanup, { userIds, horseIds });
    userIds.length = 0;
    horseIds.length = 0;
    breed = await sharedBreed();
    owner = await player('owner');
    studOwner = await player('studOwner');
    ownSire = await horse({ ownerId: owner.user.id, sex: 'Stallion' });
    mare = await horse({
      ownerId: owner.user.id,
      sex: 'Mare',
      lastFedDate: sameGameClockDaysLater(new Date(), -1),
      equippedFeedType: 'elite',
      ...allStats100,
    });
  });

  afterEach(async () => {
    await cleanup.run();
  });

  afterAll(async () => {
    await disconnectLockClient();
  });

  it('fed, then bred the same day, then fed 6 more days: 7 days count and the foal gets the full bonus', async () => {
    await feed(owner.user.id, mare.id);
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });

    for (let day = 2; day <= 7; day += 1) {
      await moveDays(mare.id, -1);
      await feed(owner.user.id, mare.id);
      expect(await countsOf(mare.id)).toEqual({ elite: day });
    }
    await moveDays(mare.id, -1);

    const { foal, breedingAnalysis } = await createFoalFromPregnancy({
      damId: mare.id,
      options: { statRng: () => 0.5, traitRng: () => 0.99 },
    });
    horseIds.push(foal.id);
    expect(breedingAnalysis.pregnancyBonus.birthStatBoostPct).toBe(4);
  });

  it('a day was missed: a feed on the day she is due does not fill it in (Equoria-t7nit)', async () => {
    await feed(owner.user.id, mare.id);
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    for (let day = 2; day <= 7; day += 1) {
      await moveDays(mare.id, -1);
      if (day !== 4) {
        await feed(owner.user.id, mare.id);
      }
    }
    expect(await countsOf(mare.id)).toEqual({ elite: 6 });

    // After midnight, before the foal is born.
    await moveDays(mare.id, -1);
    await feed(owner.user.id, mare.id);
    expect(await countsOf(mare.id)).toEqual({ elite: 6 });

    const { foal, breedingAnalysis } = await createFoalFromPregnancy({
      damId: mare.id,
      options: { statRng: () => 0.5, traitRng: () => 0.99 },
    });
    horseIds.push(foal.id);
    expect(breedingAnalysis.pregnancyBonus.birthStatBoostPct).toBe(0);
  });

  it('bred, then fed the same day: still counts once', async () => {
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({});
    await feed(owner.user.id, mare.id);
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });
  });

  it('a hungry mare fed, bred and fed again the same day counts once', async () => {
    const hungry = sameGameClockDaysLater(new Date(), -8);
    await prisma.horse.update({
      where: { id: mare.id },
      data: { lastFedDate: hungry, hungerSince: hungry },
    });
    await feed(owner.user.id, mare.id);
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    await feed(owner.user.id, mare.id);
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });
  });

  it("a second feed that day does not change the tier: the day's first feed is the one counted", async () => {
    const hungry = sameGameClockDaysLater(new Date(), -8);
    await prisma.horse.update({
      where: { id: mare.id },
      data: { lastFedDate: hungry, hungerSince: hungry, equippedFeedType: 'performance' },
    });
    await feed(owner.user.id, mare.id);
    await prisma.horse.update({ where: { id: mare.id }, data: { equippedFeedType: 'elite' } });
    await feed(owner.user.id, mare.id);

    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({ performance: 1 });
  });

  it('a new day records its own tier, not the one from the day before', async () => {
    await feed(owner.user.id, mare.id);
    await moveDays(mare.id, -1);
    await prisma.horse.update({
      where: { id: mare.id },
      data: { equippedFeedType: 'performance' },
    });
    await feed(owner.user.id, mare.id);

    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({ performance: 1 });
  });

  it('last fed the day before: the count starts empty', async () => {
    await feed(owner.user.id, mare.id);
    await moveDays(mare.id, -1);
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({});
  });

  it('Eastern midnight is the line: 23:59:59 yesterday does not count, 00:00 today does', async () => {
    await feed(owner.user.id, mare.id);
    const midnight = startOfGameDay(new Date());
    await prisma.horse.update({
      where: { id: mare.id },
      data: { lastFedDate: new Date(midnight.getTime() - 1000) },
    });
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({});

    const second = await horse({
      ownerId: owner.user.id,
      sex: 'Mare',
      lastFedDate: sameGameClockDaysLater(new Date(), -1),
      equippedFeedType: 'elite',
    });
    await feed(owner.user.id, second.id);
    await prisma.horse.update({ where: { id: second.id }, data: { lastFedDate: midnight } });
    await breed200(breedOwnPair(owner.token, ownSire.id, second.id));
    expect(await countsOf(second.id)).toEqual({ elite: 1 });
  });

  it('a feed just after midnight that lands before a breeding begun just before it still counts', async () => {
    // The breeding reads its clock, then waits for the owner's row; the feed that held the row
    // is dated the next Eastern day. That day is in the pregnancy and she cannot be fed on it again.
    await feed(owner.user.id, mare.id);
    await moveDays(mare.id, 1);
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });
  });

  it('a public stud booking counts the feed too', async () => {
    const stud = await horse({
      ownerId: studOwner.user.id,
      sex: 'Stallion',
      studStatus: 'At Public Stud',
      studFee: 100,
    });
    await feed(owner.user.id, mare.id);
    await breed200(bookStud(owner.token, stud.id, { damId: mare.id, expectedStudFee: 100 }));
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });
  });

  it('an accepted stud request counts the feed too', async () => {
    const stud = await horse({
      ownerId: studOwner.user.id,
      sex: 'Stallion',
      studStatus: 'At Private Stud',
      studFee: 100,
    });
    const asked = await requestPrivateStud(owner.token, stud.id, {
      damId: mare.id,
      expectedStudFee: 100,
    });
    expect(asked.status).toBe(201);
    await feed(owner.user.id, mare.id);
    await breed200(actOnRequest(studOwner.token, asked.body.data.requestId, 'approve'));
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });
  });

  it('a mare fed, sold and bred by her buyer the same day keeps that feed', async () => {
    const buyerSire = await horse({ ownerId: studOwner.user.id, sex: 'Stallion' });
    await feed(owner.user.id, mare.id);
    await prisma.horse.update({
      where: { id: mare.id },
      data: { forSale: true, salePrice: 1000 },
    });
    expect((await buyHorseHttp(studOwner.token, mare.id, 1000)).status).toBe(200);

    await breed200(breedOwnPair(studOwner.token, buyerSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });
  });

  it('a mare who arrived fed, with no feed given, starts empty', async () => {
    const arrived = await horse({ ownerId: owner.user.id, sex: 'Mare', ...horseArrivalCare() });
    await breed200(breedOwnPair(owner.token, ownSire.id, arrived.id));
    expect(await countsOf(arrived.id)).toEqual({});
  });

  it('a mare already in foal keeps the count she has', async () => {
    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    await prisma.horse.update({
      where: { id: mare.id },
      data: { pregnancyFeedingsByTier: { elite: 3 } },
    });
    await feed(owner.user.id, mare.id);
    const again = await breedOwnPair(owner.token, ownSire.id, mare.id);
    expect(again.status).toBe(400);
    expect(await countsOf(mare.id)).toEqual({ elite: 4 });
  });

  it('two feeds at once, then bred: one day counted, one unit used', async () => {
    const results = await Promise.allSettled([feed(owner.user.id, mare.id), feed(owner.user.id, mare.id)]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);

    await breed200(breedOwnPair(owner.token, ownSire.id, mare.id));
    expect(await countsOf(mare.id)).toEqual({ elite: 1 });
    const { settings } = await prisma.user.findUniqueOrThrow({ where: { id: owner.user.id } });
    expect(settings.inventory.find(item => item.id === 'feed-elite').quantity).toBe(19);
  });

  it.each([['feed first'], ['breed first']])(
    "a feed and a breeding queued together on the owner's row count once: %s",
    async order => {
      const sendFeed = () => sendJson('post', `/api/v1/horses/${mare.id}/feed`, owner.token, {});
      const sendBreed = () => breedOwnPair(owner.token, ownSire.id, mare.id);
      const [first, second] = order === 'feed first' ? [sendFeed, sendBreed] : [sendBreed, sendFeed];

      let secondResult;
      const firstResult = await holdRowLockUntil(
        tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${owner.user.id} FOR UPDATE`,
        first,
        {
          whileBlocked: async ({ waitForBlocked }) => {
            secondResult = second();
            await waitForBlocked(2, secondResult);
          },
        },
      );
      expect(firstResult.status).toBe(200);
      expect((await secondResult).status).toBe(200);
      expect(await countsOf(mare.id)).toEqual({ elite: 1 });
    },
  );
});
