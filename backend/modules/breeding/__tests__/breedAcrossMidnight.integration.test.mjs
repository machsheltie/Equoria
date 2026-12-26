/**
 * A breeding that waits for its horses while the Eastern day ends begins on the new day
 * (Equoria-a7fvr). The time was read before the horses were held, so the pregnancy was dated
 * yesterday and one of the seven feeding days was already over.
 *
 * All three ways to breed, each waiting for the stallion and for the mare: the time is read after
 * both are held. Real routes, sign-in, CSRF and database.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { iso, nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gestationDays } from '../../../constants/time.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import {
  actOnRequest,
  bookStud,
  breedOwnPair,
  makeHorse,
  makePlayer,
  moneyOf,
  registerCleanup,
  seedPendingRequest,
  sharedBreed,
} from './helpers/studBookingFixtures.mjs';

const prefix = 'TestFixture-a7fvrBreed';
const fee = 300;
const barrierClient = createBarrierClient();

describe('a breeding that waits for its horses past midnight', () => {
  const cleanup = createCleanupTracker();
  const userIds = [];
  const horseIds = [];
  let breed;
  let mareOwner;
  let studOwner;

  async function player(role) {
    const made = await makePlayer(prefix, role, 5000);
    userIds.push(made.user.id);
    return made;
  }
  async function horse(owner, sex, extra = {}) {
    const made = await makeHorse(prefix, {
      ownerId: owner.user.id,
      sex,
      breedId: breed.id,
      lastFedTier: 'basic',
      lastVettedDate: gameCalendarDate(new Date(), -1),
      ...extra,
    });
    horseIds.push(made.id);
    return made;
  }
  const stored = id => prisma.horse.findUnique({ where: { id } });

  /** Each way to breed: where the stallion comes from, and the press that breeds the mare. */
  const ways = {
    'an own pair': {
      stallion: extra => horse(mareOwner, 'Stallion', extra),
      breed: async (sire, dam) => () => breedOwnPair(mareOwner.token, sire.id, dam.id),
    },
    'a public stud booking': {
      stallion: extra => horse(studOwner, 'Stallion', { studStatus: 'At Public Stud', studFee: fee, ...extra }),
      breed: async (sire, dam) => () => bookStud(mareOwner.token, sire.id, { damId: dam.id, expectedStudFee: fee }),
    },
    'an approved stud request': {
      stallion: extra => horse(studOwner, 'Stallion', { studStatus: 'At Private Stud', studFee: fee, ...extra }),
      breed: async (sire, dam) => {
        const pending = await seedPendingRequest({
          sire,
          dam,
          mareOwner: mareOwner.user,
          stallionOwner: studOwner.user,
          fee,
        });
        return () => actOnRequest(studOwner.token, pending.id, 'approve');
      },
    },
  };

  beforeEach(async () => {
    registerCleanup(cleanup, { userIds, horseIds });
    userIds.length = 0;
    horseIds.length = 0;
    breed = await sharedBreed();
    mareOwner = await player('mareOwner');
    studOwner = await player('studOwner');
  });
  afterEach(() => cleanup.run(), 60000);
  afterAll(() => barrierClient.$disconnect());

  it.each(
    Object.keys(ways).flatMap(way => [
      [way, 'stallion'],
      [way, 'mare'],
    ]),
  )(
    '%s waiting for the %s begins on the new day, with all seven feeding days left',
    nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }, way, waitedFor) => {
      // Both were fed on the evening of the old day, which is no day of this pregnancy.
      const sire = await ways[way].stallion();
      const dam = await horse(mareOwner, 'Mare');
      const send = await ways[way].breed(sire, dam);

      const res = await waitPastMidnight(horseRowLock(waitedFor === 'mare' ? dam.id : sire.id), send);

      expect(res.status).toBe(200);
      expect(res.body.data.foalDueDate).toBe(iso(startOfGameDayIndex(gameDayIndex(afterMidnight) + gestationDays)));
      const bred = await stored(dam.id);
      expect(iso(bred.inFoalSinceDate)).toBe(iso(afterMidnight));
      expect(bred.pregnancyFeedingsByTier).toEqual({});
      const [record] = await prisma.breedingRecord.findMany({ where: { damId: dam.id } });
      expect([record.status, iso(record.resolvedAt)]).toEqual(['COMPLETED', iso(afterMidnight)]);
    }),
    60000,
  );

  it.each([
    ['an own pair', 'stallion', 400],
    ['an own pair', 'mare', 400],
    ['a public stud booking', 'mare', 400],
    ['an approved stud request', 'mare', 409],
  ])(
    '%s whose %s falls into Bad health at midnight is refused and nothing moves',
    nearMidnight(barrierClient, async ({ waitPastMidnight }, way, unwell, status) => {
      // The 28th day after the vet is the last day of Fair.
      const lastVettedDate = gameCalendarDate(new Date(), -28);
      const sire = await ways[way].stallion(unwell === 'stallion' ? { lastVettedDate } : {});
      const dam = await horse(mareOwner, 'Mare', unwell === 'mare' ? { lastVettedDate } : {});
      const send = await ways[way].breed(sire, dam);

      const res = await waitPastMidnight(horseRowLock(dam.id), send);

      expect(res.status).toBe(status);
      expect(res.body.message).toMatch(`${(unwell === 'mare' ? dam : sire).name} is in Bad health and cannot breed.`);
      expect((await stored(dam.id)).inFoalSinceDate).toBeNull();
      expect(await moneyOf(mareOwner.user.id)).toBe(5000);
      expect(await prisma.breedingRecord.count({ where: { damId: dam.id, status: 'COMPLETED' } })).toBe(0);
    }),
    60000,
  );

  it.each([['stallion'], ['mare']])(
    'waits for the older row first, the %s, and holds nothing of the other meanwhile',
    nearMidnight(barrierClient, async ({ waitPastMidnight }, first) => {
      const makers = {
        stallion: () => ways['an own pair'].stallion(),
        mare: () => horse(mareOwner, 'Mare'),
      };
      const pair = { [first]: await makers[first]() };
      const second = first === 'mare' ? 'stallion' : 'mare';
      pair[second] = await makers[second]();
      expect(pair[first].id).toBeLessThan(pair[second].id);
      let free;

      const res = await waitPastMidnight(
        horseRowLock(pair[first].id),
        () => breedOwnPair(mareOwner.token, pair.stallion.id, pair.mare.id),
        async () => {
          free = await prisma.$queryRaw`
            SELECT "id" FROM "horses" WHERE "id" = ${pair[second].id} FOR UPDATE SKIP LOCKED`;
        },
      );

      expect(free).toEqual([{ id: pair[second].id }]);
      expect(res.status).toBe(200);
    }),
    60000,
  );
});
