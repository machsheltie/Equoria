/**
 * heartSettlement.integration.test.mjs (Equoria-bahlm, Equoria-suky9)
 *
 * Owner-approved Heart (Legendary, positive; the owner's trait message of 2026-12-02 on
 * Equoria-bahlm): an active Heart horse's show luck is never below +5%; effective luck =
 * max(5, rolled), the roll itself stays 1..10. Hidden or dormant Heart is inert. The pure
 * scorer is covered by heartLuckFloor.test.mjs; this file proves the live consumer through
 * the real overnight executor and the real DB, as the trait effect matrix requires
 * (backend/modules/traits/rules/traitEffectMatrix.mjs, heartLuckFloor).
 *
 * Dressage, every horse Calm (+5%), health Good (0%), stats 100 (base 100), no rider or
 * tack, luck rolled at +1%: plain 106, active Heart 110 (luck 5), hidden and dormant 106.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const stats100 = {
  speed: 100,
  stamina: 100,
  agility: 100,
  balance: 100,
  precision: 100,
  intelligence: 100,
  boldness: 100,
  strength: 100,
  flexibility: 100,
  obedience: 100,
  focus: 100,
};
const traitsOf = lists => ({ positive: [], negative: [], hidden: [], dormant: [], ...lists });

let owner;
const horseIds = [];
const showIds = [];

beforeAll(async () => {
  // Callbacks run in registration order: results, entries, shows, horses, then the owner.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `heart-${uid()}@test.local`,
      username: `heart${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Heart',
      lastName: 'Settlement',
      money: 0,
    },
  });
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('Heart at overnight settlement', () => {
  it('an active Heart lifts a +1% luck roll to +5%; hidden and dormant Heart do nothing', async () => {
    const make = (label, epigeneticModifiers) =>
      createTestHorse(
        prisma,
        {
          name: `TestFixture-heart-${label}-${uid()}`,
          sex: 'Mare',
          dateOfBirth: new Date('2018-01-01'),
          age: 7,
          userId: owner.id,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          temperament: 'Calm',
          epigeneticModifiers,
          ...stats100,
        },
        horseIds,
      );
    const horses = {
      plain: await make('plain', traitsOf({})),
      active: await make('active', traitsOf({ positive: ['heart'] })),
      hidden: await make('hidden', traitsOf({ hidden: ['heart'] })),
      dormant: await make('dormant', traitsOf({ dormant: ['heart'] })),
    };
    const pastClose = new Date(Date.now() - 60 * 60 * 1000);
    const show = await prisma.show.create({
      data: {
        name: `TestFixture-heart-${uid()}`,
        discipline: 'Dressage',
        entryFee: 0,
        levelMin: 1,
        levelMax: 999,
        prize: 0,
        runDate: pastClose,
        status: 'open',
        openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        closeDate: pastClose,
        createdByUserId: owner.id,
      },
    });
    showIds.push(show.id);
    await prisma.showEntry.createMany({
      data: Object.values(horses).map(h => ({ showId: show.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
    });

    await executeClosedShows({ body: { showIds: [show.id] } }, null, {
      scoreRng: () => 0,
      statGainRng: () => 0.999,
    });

    const rows = await prisma.competitionResult.findMany({
      where: { showId: show.id },
      select: { horseId: true, score: true, scoreInputs: true },
    });
    const of = horse => rows.find(r => r.horseId === horse.id);
    expect(Number(of(horses.plain).score)).toBe(106);
    expect(Number(of(horses.active).score)).toBe(110);
    expect(of(horses.active).scoreInputs).toMatchObject({ rolledLuckPercent: 1, luckPercent: 5 });
    for (const inert of [horses.plain, horses.hidden, horses.dormant]) {
      expect(Number(of(inert).score)).toBe(106);
      expect(of(inert).scoreInputs).toMatchObject({ rolledLuckPercent: 1, luckPercent: 1 });
    }
  }, 60000);
});
