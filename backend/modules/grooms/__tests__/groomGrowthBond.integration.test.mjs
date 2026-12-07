/**
 * A groom's hidden items change the bond a grooming earns (Equoria-xlw03).
 *
 * Owner ruling q331, 2026-11-18: a groom's + temperament item or favorite breed gives +1
 * extra bond per grooming for a horse of that temperament or breed; a - temperament item
 * gives -1. Hidden and revealed alike (owner ruling 10-28). Bond otherwise grows by 5 a
 * grooming (owner ruling 2026-10-26, q87). Traits and disciplines do nothing for a groom.
 *
 * Real DB, real "groom horse" action; no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameDayBounds } from '../../../utils/gameTime.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { horseTemperamentValues } from '../../../constants/schema.mjs';
import { groomHorse } from '../services/groomCareService.mjs';

const fixturePrefix = 'TestFixture-xlw03-groombond';
const tag = () => randomBytes(4).toString('hex');
const item = (kind, value, sign = 'positive', revealed = false) => ({ kind, value, sign, revealed });

describe("a groom's hidden items at grooming", () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const groomIds = [];
  let user;
  let breedId;
  let otherBreedId;
  const horseTemperament = horseTemperamentValues[0];
  const otherTemperament = horseTemperamentValues[1];

  beforeAll(async () => {
    cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { groomId: { in: groomIds } } }), 'interactions');
    cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'activities');
    cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'assignments');
    cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { groomId: { in: groomIds } } }), 'synergies');
    cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
    const t = tag();
    user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${t}`,
        email: `${fixturePrefix}-${t}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Groom',
        lastName: 'Bond',
        settings: {},
      },
    });
    const breeds = await prisma.breed.findMany({ select: { id: true }, orderBy: { id: 'asc' }, take: 2 });
    [{ id: breedId }, { id: otherBreedId }] = breeds;
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  /** Groom a fresh adult horse (bond 40) with a groom holding `items`; returns the bond gained. */
  async function createPair(items, { temperament = horseTemperament, personality = 'gentle' } = {}) {
    const horse = await createTestHorse(
      prisma,
      {
        name: `${fixturePrefix}-horse-${tag()}`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(5),
        userId: user.id,
        breedId,
        temperament,
        healthStatus: 'Excellent',
        bondScore: 40,
      },
      horseIds,
    );
    const groom = await prisma.groom.create({
      data: {
        name: `${fixturePrefix}-groom-${tag()}`,
        personality,
        sessionRate: 40,
        startAge: 20,
        userId: user.id,
      },
    });
    groomIds.push(groom.id);
    if (items !== null) {
      await prisma.groomGrowthProfile.create({ data: { groomId: groom.id, items } });
    }
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true },
    });
    return { horse, groom };
  }

  async function bondGainedWith(items) {
    const { horse, groom } = await createPair(items);
    await groomHorse({ horseId: horse.id });
    const after = await prisma.horse.findUnique({ where: { id: horse.id }, select: { bondScore: true } });
    const interaction = await prisma.groomInteraction.findFirst({ where: { groomId: groom.id } });
    expect(interaction.bondingChange).toBe(after.bondScore - 40);
    return after.bondScore - 40;
  }

  // Equoria-40uae, owner ruling Q-DESK-445 (2026-12-07). OLD CONTRACT (Equoria-car5d.3):
  // the pair gained round(5 x (1 + temperament synergy)) + the groom's q331 items a
  // grooming. NEW: the pair is the horse's familiarity with the groom and gains
  // 0..5 a day by the staff familiarity rules: base 2, a good fit +1, a clash -1
  // (the sign of the same synergy matrix). The groom's q331 items still act once a
  // grooming, on the horse-wide bond (horseBond below), which is unchanged.
  it.each([
    ['neutral', 'Spirited', 'gentle', [], 2, 5],
    // Pending Q-DESK-504 (do the groom's q331 likes count toward familiarity?):
    // pairBond 3 is the as-built answer A; answer B would make it 4.
    ['positive', 'Nervous', 'patient', [item('temperament', 'Nervous')], 3, 6],
    // Pending Q-DESK-504 (do the groom's q331 dislikes count toward familiarity?):
    // pairBond 1 is the as-built answer A; answer B would make it 0.
    ['negative', 'Nervous', 'strict', [item('temperament', 'Nervous', 'negative')], 1, 4],
  ])(
    'records %s pair synergy without changing horse-wide bond',
    async (_, temperament, personality, items, pairBond, horseBond) => {
      const { horse, groom } = await createPair(items, { temperament, personality });
      const status = await groomHorse({ horseId: horse.id });
      expect(status.bond).toBe(40 + horseBond);
      const pair = await prisma.groomHorseSynergy.findUnique({
        where: { groomIdHorseId: { groomId: groom.id, horseId: horse.id } },
      });
      expect(pair).toMatchObject({ synergyScore: pairBond, sessionsTogether: 1 });
    },
  );

  it('caps and preserves pair bond across reassignment and concurrent submissions', async () => {
    const { horse, groom } = await createPair([item('breed', breedId)], { temperament: 'Spirited' });
    const { groom: replacement } = await createPair([], { temperament: 'Spirited' });
    const where = { groomIdHorseId: { groomId: groom.id, horseId: horse.id } };
    // Equoria-40uae: seeded at 99, not 96, so the day still crosses the top of the scale under
    // Q-DESK-445's smaller daily gain (OLD 96 + 6, NEW 99 + 2): the cap stays exercised.
    await prisma.groomHorseSynergy.create({ data: { groomId: groom.id, horseId: horse.id, synergyScore: 99 } });

    const day1 = new Date();
    const day2 = gameDayBounds(day1).end;
    const day3 = gameDayBounds(day2).end;
    const outcomes = await Promise.allSettled([
      groomHorse({ horseId: horse.id, now: day1 }),
      groomHorse({ horseId: horse.id, now: day1 }),
    ]);
    expect(outcomes.filter(outcome => outcome.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find(outcome => outcome.status === 'rejected')?.reason.code).toBe('alreadyGroomedToday');
    expect(await prisma.groomHorseSynergy.findUnique({ where })).toMatchObject({
      synergyScore: 100,
      sessionsTogether: 1,
    });

    await prisma.groomAssignment.updateMany({ where: { foalId: horse.id, isActive: true }, data: { isActive: false } });
    await prisma.groomAssignment.create({ data: { groomId: replacement.id, foalId: horse.id, userId: user.id } });
    await groomHorse({ horseId: horse.id, now: day2 });
    expect(
      await prisma.groomHorseSynergy.findUnique({
        where: { groomIdHorseId: { groomId: replacement.id, horseId: horse.id } },
      }),
    ).toMatchObject({ synergyScore: 2, sessionsTogether: 1 }); // Equoria-40uae (Q-DESK-445): OLD 5, NEW base 2

    await prisma.groomAssignment.updateMany({ where: { foalId: horse.id, isActive: true }, data: { isActive: false } });
    await prisma.groomAssignment.create({ data: { groomId: groom.id, foalId: horse.id, userId: user.id } });
    await groomHorse({ horseId: horse.id, now: day3 });
    // 100 + 2: the pair resumes its own score and stays at the top of the scale.
    expect(await prisma.groomHorseSynergy.findUnique({ where })).toMatchObject({
      synergyScore: 100,
      sessionsTogether: 2,
    });
  });

  it('with nothing matching, a grooming adds the plain 5', async () => {
    expect(await bondGainedWith([])).toBe(5);
    expect(
      await bondGainedWith([
        item('temperament', otherTemperament),
        item('temperament', otherTemperament, 'negative'),
        item('breed', otherBreedId),
        item('trait', 'brave'),
        item('discipline', 'Dressage'),
      ]),
    ).toBe(5);
  }, 60000);

  it('a + temperament item adds 1 and a - one takes 1, hidden or revealed', async () => {
    expect(await bondGainedWith([item('temperament', horseTemperament)])).toBe(6);
    expect(await bondGainedWith([item('temperament', horseTemperament, 'positive', true)])).toBe(6);
    expect(await bondGainedWith([item('temperament', horseTemperament, 'negative')])).toBe(4);
    expect(await bondGainedWith([item('temperament', horseTemperament, 'negative', true)])).toBe(4);
  }, 60000);

  it('a favorite breed adds 1 for a horse of that breed', async () => {
    expect(await bondGainedWith([item('breed', breedId)])).toBe(6);
    expect(await bondGainedWith([item('breed', breedId, 'positive', true)])).toBe(6);
  }, 60000);

  it('a + temperament and a favorite breed together add 2', async () => {
    expect(await bondGainedWith([item('temperament', horseTemperament), item('breed', breedId)])).toBe(7);
  }, 60000);
});
