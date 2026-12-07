/**
 * Equoria-tfo3c — caring for a horse costs nothing.
 *
 * OWNER RULING (2026-09-14 10:23, via the decision register):
 *   "Care itself does not cost money. Costs are: grooms per week; training per
 *    session; feed at purchase of the bag; farrier per use; veterinarian per use;
 *    riders per week."
 *
 * WHAT THAT REPLACES. Both interaction paths computed a per-session price from the
 * groom's `sessionRate` and duration, wrote it to `groom_interactions.cost`, and
 * debited NOBODY. Care was free while appearing to have a price — an unfinished
 * sink that would mislead the next reader into "wiring it up" against the ruling.
 *
 * WHAT IS ASSERTED, AND WHY EACH FAILS ON THE PRE-RULING CODE:
 *   1. Neither effects calculator returns a `cost`     -> both did
 *   2. The care menu quotes no price per activity      -> every variation of the
 *      old enhanced menu carried an `estimatedCost`. That menu went with
 *      /grooms/enhanced (Equoria-car5d.5); the menu a player sees is the foal care
 *      schedule (foalCareToday), checked here over every day it offers care.
 *   3. A real interaction writes NO cost: the column stays at its 0.0 default,
 *      and the player's wallet is untouched            -> the row carried a price
 *
 * THE COLUMN STAYS. `groom_interactions.cost` is left in place (no schema change
 * here); nothing writes it any more, so every new row takes the 0.0 default. Dropping
 * it is a migration for a later task — noted in the commit, not smuggled in.
 *
 * Real DB, no mocks. The session is "groom horse" (groomCareService.groomHorse),
 * the only way to groom since the old doors were retired (Equoria-l7xag).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { foalCareToday, lastFoalDay } from '../services/foalCareSchedule.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { groomHorse } from '../services/groomCareService.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const fixturePrefix = 'TestFixture-tfo3c-free';
const tag = () => randomBytes(6).toString('hex');

describe('Equoria-tfo3c — the care menu quotes no price', () => {
  it('no foal care activity on any day of the schedule quotes a price', () => {
    const priceKey = /cost|price|fee/i;
    let activitiesSeen = 0;
    for (let ageDays = 0; ageDays < lastFoalDay; ageDays++) {
      const care = foalCareToday(gameCalendarDate(new Date(), -ageDays));
      expect(care).not.toBeNull();
      for (const activity of care.activities) {
        activitiesSeen++;
        expect(Object.keys(activity).filter(k => priceKey.test(k))).toEqual([]);
      }
      expect(Object.keys(care).filter(k => priceKey.test(k))).toEqual([]);
    }
    expect(activitiesSeen).toBeGreaterThan(0);
  });
});

describe('Equoria-tfo3c — a real grooming session writes no price and takes no money', () => {
  let user;
  let horse;
  let groom;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const suffix = tag();
    cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { groomId: groom.id } }), 'interactions');
    cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: horse.id } }), 'activities');
    cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'assignments');
    cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { groomId: groom.id } }), 'synergies');
    cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

    user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${suffix}`.slice(0, 30),
        email: `${fixturePrefix}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Free',
        lastName: 'Care',
        money: 5000,
        settings: {},
      },
    });
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-horse-${suffix}`,
        sex: 'Filly',
        dateOfBirth: new Date('2026-08-20'),
        age: 0,
        userId: user.id,
        healthStatus: 'Excellent',
        bondScore: 40,
      }),
    });
    groom = await prisma.groom.create({
      data: {
        name: `${fixturePrefix}-groom-${suffix}`,
        personality: 'gentle',
        sessionRate: 40,
        startAge: 20,
        userId: user.id,
      },
    });
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true },
    });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('records the interaction with no cost, and the player pays nothing', async () => {
    const moneyBefore = Number(
      (await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } })).money,
    );

    const status = await groomHorse({ horseId: horse.id });
    expect(status.groomedToday).toBe(true);

    const rows = await prisma.groomInteraction.findMany({
      where: { groomId: groom.id, foalId: horse.id },
      select: { cost: true },
    });
    expect(rows).toHaveLength(1);
    // The column still exists and takes its 0.0 default; nothing writes a price.
    expect(Number(rows[0].cost)).toBe(0);

    const moneyAfter = Number(
      (await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } })).money,
    );
    expect(moneyAfter).toBe(moneyBefore);
  }, 60000);
});
