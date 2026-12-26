/**
 * A "groom horse" press that waits for its horse while the Eastern day ends belongs to the new
 * day (Equoria-a7fvr). The time was read before the horse was held, so the press was written down
 * under yesterday and a second one counted at once, or it was refused for yesterday's grooming.
 * Real routes, sign-in, CSRF and database.
 */

import { describe, it, expect, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { iso, nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import { createBarrierClient, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { getHorseAgeDays } from '../../../utils/horseAge.mjs';
import { createGroomPayFixtures, groomHorse } from './helpers/groomPayFixtures.mjs';

const barrierClient = createBarrierClient();
const { cleanup, makePlayer, makeGroom, showHorse } = createGroomPayFixtures('TestFixture-a7fvrGroom');

async function groomedHorse() {
  const player = await makePlayer();
  const { horse } = await showHorse(player, await makeGroom(player));
  return { player, horse };
}
const horseNow = ({ id }) => prisma.horse.findUnique({ where: { id } });
const groomingTimes = async ({ id }) =>
  (
    await prisma.groomInteraction.findMany({
      where: { foalId: id },
      orderBy: { timestamp: 'asc' },
      select: { timestamp: true },
    })
  ).map(({ timestamp }) => iso(timestamp));

describe('a groom horse press that waits for its horse past midnight', () => {
  afterEach(() => cleanup.run(), 60000);
  afterAll(() => barrierClient.$disconnect());

  it(
    'is the new day’s grooming, so a second press that day is refused',
    nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }) => {
      const { player, horse } = await groomedHorse();

      const res = await waitPastMidnight(horseRowLock(horse.id), () => groomHorse(player, horse));

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        groomedToday: true,
        canGroomToday: false,
        lastGroomedAt: iso(afterMidnight),
      });
      const groomed = await horseNow(horse);
      expect(iso(groomed.lastGroomed)).toBe(iso(afterMidnight));
      expect(await groomingTimes(horse)).toEqual([iso(afterMidnight)]);
      const [activity] = await prisma.foalActivity.findMany({ where: { foalId: horse.id } });
      expect(activity.day).toBe(getHorseAgeDays(horse.dateOfBirth, afterMidnight));

      const again = await groomHorse(player, horse);
      expect([again.status, again.body.data.code]).toEqual([409, 'alreadyGroomedToday']);
      expect((await horseNow(horse)).bondScore).toBe(groomed.bondScore);
      expect(await groomingTimes(horse)).toHaveLength(1);
    }),
    60000,
  );

  it(
    'is allowed for a horse groomed the evening before, and carries the streak on',
    nearMidnight(barrierClient, async ({ beforeMidnight, afterMidnight, waitPastMidnight }) => {
      const { player, horse } = await groomedHorse();
      expect((await groomHorse(player, horse)).status).toBe(200);
      const refused = await groomHorse(player, horse);
      expect([refused.status, refused.body.data.code]).toEqual([409, 'alreadyGroomedToday']);

      const res = await waitPastMidnight(horseRowLock(horse.id), () => groomHorse(player, horse));

      expect(res.status).toBe(200);
      expect(await groomingTimes(horse)).toEqual([iso(beforeMidnight), iso(afterMidnight)]);
      expect((await horseNow(horse)).daysGroomedInARow).toBe(2);
    }),
    60000,
  );

  it(
    'offers a foal the activities of the new day',
    nearMidnight(barrierClient, async ({ waitPastMidnight }) => {
      const { player, horse } = await groomedHorse();
      // Day 2 of life, the last day of Gentle Touch; past midnight it is day 3.
      await prisma.horse.update({
        where: { id: horse.id },
        data: { dateOfBirth: gameCalendarDate(new Date(), -1), age: 0 },
      });

      const res = await waitPastMidnight(horseRowLock(horse.id), () =>
        groomHorse(player, horse, { activity: 'gentleTouch' }),
      );

      expect([res.status, res.body.data.code]).toEqual([400, 'activityNotOffered']);
      expect(await groomingTimes(horse)).toEqual([]);
    }),
    60000,
  );
});
