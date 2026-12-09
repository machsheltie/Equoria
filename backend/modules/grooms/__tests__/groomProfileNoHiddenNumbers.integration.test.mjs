/**
 * The groom profile keeps the game's numbers to itself (Equoria-2wdp8).
 *
 * Owner ruling 2026-10-28 (q164): "We want to hide anything a player might be
 * able to use to abuse the game and create loopholes." GET /grooms/:id/profile
 * sent, for every foal the groom looks after, the full personality-to-temperament
 * table (every ideal temperament for that personality, the bond modifier, the
 * trait-development bonus) plus the trait modifier score and the bond threshold
 * flag, and the groom's internal epigenetic influence code. No screen reads any
 * of it (frontend GroomProfile type), so it was pure hand-out.
 *
 * What stays: who the foal is and which of the groom's REVEALED likes and
 * dislikes bear on that foal, in authored words.
 *
 * Owner rulings Q-DESK-505 (2026-12-07) and Q-DESK-546 A (2026-12-09,
 * Equoria-07ymp): personality fit shows only once the groom's stars reveal it, and
 * it is never shown on this screen at all (Q-DESK-547 A). Old contract: each
 * entry carried `suitsFoal`, whether the groom's personality suits the foal's
 * temperament, for any groom at any level.
 *
 * Real DB, no mocks; the controller driven with a plain req/res (the pattern in
 * groomAgeVisible.integration.test.mjs).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { getGroomProfile } from '../controllers/groomRosterController.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

// A gentle groom suits a reactive foal under the canonical temperament synergy.
const gentleGroom = 'gentle';
const reactiveFoal = 'Reactive';
const fixturePrefix = 'TestFixture-2wdp8-profile';

function fakeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
}

describe('GET /grooms/:id/profile sends no compatibility numbers or tables', () => {
  let user;
  let groom;
  let foal;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const suffix = randomBytes(6).toString('hex');
    // Children before parents: the user row is referenced by the foal (RESTRICT).
    cleanup.add(() => (foal ? prisma.groomAssignment.deleteMany({ where: { foalId: foal.id } }) : null), 'assignment');
    cleanup.add(() => (foal ? prisma.horse.deleteMany({ where: { id: foal.id } }) : null), 'foal');
    cleanup.add(
      () => (groom ? prisma.groomGrowthProfile.deleteMany({ where: { groomId: groom.id } }) : null),
      'growth',
    );
    cleanup.add(() => (groom ? prisma.groom.deleteMany({ where: { id: groom.id } }) : null), 'groom');
    cleanup.add(() => (user ? prisma.user.delete({ where: { id: user.id } }) : null), 'user');
    user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${suffix}`.slice(0, 30),
        email: `${fixturePrefix}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Profile',
        lastName: 'Numbers',
        money: 1000,
        settings: {},
      },
    });
    groom = await prisma.groom.create({
      data: {
        name: `${fixturePrefix}-groom-${suffix}`,
        personality: gentleGroom,
        userId: user.id,
      },
    });
    foal = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-foal-${suffix}`,
        sex: 'Filly',
        dateOfBirth: gameCalendarDate(new Date(), -3),
        age: 0,
        userId: user.id,
        temperament: reactiveFoal,
        bondScore: 80,
      }),
    });
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: foal.id, userId: user.id, isActive: true },
    });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('names the foal and what the groom has revealed about it, and never whether the personalities suit', async () => {
    const res = fakeRes();
    await getGroomProfile({ params: { id: String(groom.id) }, user: { id: user.id } }, res);
    expect(res.statusCode).toBe(200);

    const { groom: profile } = res.body;
    expect(profile).not.toHaveProperty('epigeneticInfluenceType');
    expect(profile.personalityCompatibility).toHaveLength(1);

    const [entry] = profile.personalityCompatibility;
    // A Rookie has revealed nothing, so nothing about the pairing is said.
    expect(entry).toEqual({
      foalId: foal.id,
      foalName: foal.name,
      foalTemperament: reactiveFoal,
      known: [],
    });

    const wire = JSON.stringify(res.body.groom.personalityCompatibility);
    for (const internal of [
      'suitsFoal',
      'idealMatches',
      'traitDevBonus',
      'bondModifier',
      'traitModifierScore',
      'isStrongMatch',
    ]) {
      expect({ internal, sent: wire.includes(internal) }).toEqual({ internal, sent: false });
    }
  }, 30000);

  it('names only the revealed likes and dislikes that bear on the foal', async () => {
    const items = [
      // Shown: revealed, and it bears on a Reactive foal.
      { kind: 'temperament', value: reactiveFoal, sign: 'negative', revealed: true },
      // Not shown: bears on the foal but is still hidden.
      { kind: 'breed', value: foal.breedId, sign: 'positive', revealed: false },
      // Not shown: revealed, but nothing to do with this foal.
      { kind: 'temperament', value: 'Calm', sign: 'positive', revealed: true },
      { kind: 'discipline', value: 'Dressage', sign: 'positive', revealed: true },
    ];
    await prisma.groomGrowthProfile.upsert({
      where: { groomId: groom.id },
      create: { groomId: groom.id, items },
      update: { items },
    });
    const res = fakeRes();
    await getGroomProfile({ params: { id: String(groom.id) }, user: { id: user.id } }, res);
    expect(res.statusCode).toBe(200);
    const [entry] = res.body.groom.personalityCompatibility;
    expect(entry.known).toEqual([{ heading: 'Temperaments', label: reactiveFoal, note: 'Weakness' }]);
    expect(entry).not.toHaveProperty('suitsFoal');
  }, 30000);
});
