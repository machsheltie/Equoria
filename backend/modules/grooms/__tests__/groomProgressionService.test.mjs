/**
 * groomProgressionService unit tests (Equoria-rr7 coverage sprint).
 *
 * Async functions: DB fixture — user + groom + horse.
 *
 * Owner ruling 2026-10-21 (Equoria-dea06): grooms are fixed NPCs that never
 * earn XP and keep their generated level. Old contract: this file also pinned
 * calculateGroomLevel (the XP-to-level curve) and awardGroomXP (shape, level-up
 * and fallback branches). Both functions were removed with the ruling, so their
 * blocks here were removed too; staffAreFixedNpcs.integration.test.mjs pins the
 * new contract.
 *
 * Equoria-iuh5v: logGroomAssignment (the only writer of the raw trait code names in
 * GroomAssignmentLog.traitsShaped) had no live caller and was retired, so its three
 * blocks here (shape, Equoria-jkht branch coverage, Equoria-rr7 fallback branches)
 * went with it.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { getGroomProfile } from '../services/groomProgressionService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
// Equoria-1ohys: fail-loud scoped cleanup. Previously each afterAll swallowed
// its prisma deletes with a silent no-op catch arm, so a delete failure left
// fixtures leaked into the canonical DB while the suite stayed green. The
// tracker runs every scoped delete in FK order and throws loudly if any fail.
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

let user;
let horse;
let groom;
const topCleanup = createCleanupTracker();

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `groomprogress-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `groomprogress${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'GroomProgress',
      lastName: 'Tester',
      money: 1000,
    },
  });

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-GroomProgressHorse-${Date.now()}`,
      sex: 'Filly',
      dateOfBirth: new Date(),
      age: 0,
      userId: user.id,
    }),
  });

  groom = await prisma.groom.create({
    data: {
      name: `TestFixture-GroomProgressGroom-${Date.now()}`,
      personality: 'gentle',
      userId: user.id,
    },
  });
}, 30000);

// FK order: groom (Groom.userId Restrict) + horse (Horse.userId Restrict) → user.
afterAll(() => {
  topCleanup.add(() => prisma.groom.delete({ where: { id: groom.id } }), 'groom');
  topCleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  topCleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
  return topCleanup.run();
}, 30000);

// ── getGroomProfile ───────────────────────────────────────────────────────────

describe('getGroomProfile', () => {
  it('returns error object for non-existent groom', async () => {
    const result = await getGroomProfile(999999999);
    expect(result.success).toBe(false);
  });

  it('returns profile shape for valid groom', async () => {
    const result = await getGroomProfile(groom.id);
    expect(result).toBeDefined();
    expect(typeof result).toBe('object');
  });
});

// ── getGroomProfile synergy records carry no promised effects (Equoria-car5d.7) ──
//
// Old contract (Equoria-jkht): calculateSynergyEffects attached effects to each record:
// bondGrowthBonus 5 ("+5% bond growth") at >= 25, milestoneTraitModifier 1 at >= 50 and
// cosmeticBonus 'nameplate' at >= 100. Nothing in the game applied any of them, so the
// promises are gone (bead ruling: remove false promises; any replacement is the owner's
// call). The stored synergy itself is still read.

describe('getGroomProfile synergy records carry no promised effects (Equoria-car5d.7)', () => {
  let seUser;
  let seGroom;
  let seHorse;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);

    seUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `gp-se-${ts}-${rand()}@test.com`,
        username: `gpse${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'GP',
        lastName: 'SE',
        money: 1000,
      },
    });

    seGroom = await prisma.groom.create({
      data: {
        name: `TestFixture-GP-SE-Groom-${ts}`,
        personality: 'gentle',
        userId: seUser.id,
      },
    });

    seHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-GP-SE-Horse-${ts}`,
        sex: 'Filly',
        dateOfBirth: new Date(),
        age: 0,
        userId: seUser.id,
      }),
    });

    // Equoria-zchsq. OLD CONTRACT: the pair was planted at 110 and read back as 110
    // (above every old effect threshold 25, 50, 100). NEW RULING (the bead's database
    // check, migration 20261208090000_groom_pair_score_range): a stored score is 0..100
    // and the database refuses 110, so the pair is planted at the ceiling, 100. What
    // the test is about is unchanged: the stored value is returned as is, no effects.
    await prisma.groomHorseSynergy.create({
      data: {
        groomId: seGroom.id,
        horseId: seHorse.id,
        synergyScore: 100,
        sessionsTogether: 20,
        lastAssignedAt: new Date(),
      },
    });
  }, 30000);

  // FK order: groomHorseSynergy children → horse + groom (both Restrict on user) → user.
  afterAll(() => {
    cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { groomId: seGroom.id } }), 'seSynergy');
    cleanup.add(() => prisma.horse.delete({ where: { id: seHorse.id } }), 'seHorse');
    cleanup.add(() => prisma.groom.delete({ where: { id: seGroom.id } }), 'seGroom');
    cleanup.add(() => prisma.user.delete({ where: { id: seUser.id } }), 'seUser');
    return cleanup.run();
  }, 30000);

  it('reads the stored synergy at the score 100 ceiling and attaches no bond, trait or nameplate effect', async () => {
    const result = await getGroomProfile(seGroom.id);
    expect(result.success).toBe(true);
    const synergy = result.groom.synergyRecords.find(s => s.horseId === seHorse.id);
    expect(synergy).toBeDefined();
    expect(synergy.synergyScore).toBe(100);
    expect(synergy.sessionsTogether).toBe(20);
    expect(synergy.horse).toEqual({ id: seHorse.id, name: seHorse.name });
    expect(synergy).not.toHaveProperty('effects');
  });
});
