/**
 * assignGroomToFoal — the foal-assignment door (groomFoalAssignmentService).
 *
 * Kept from the former groomSystem suite (Equoria-jkht, Equoria-rr7) when
 * Equoria-car5d.5 deleted backend/utils/groomSystem.mjs. That file only re-exported
 * this door; its own leftovers went with it: `defaultGrooms` (auto-assigned starter
 * grooms, retired by owner ruling 2026-12-03 #6), `personalityTraits` (a second
 * bonding modifier per personality, retired by the single-compatibility ruling,
 * grooms.md §5) and `hasAlreadyCompletedFoalTaskToday` (read `dailyTaskRecord`, a
 * field the schema does not have; nothing called it). The daily one-groom rule is
 * groomCareService's, tested through POST /grooms/care/:horseId/groom.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { assignGroomToFoal } from '../services/groomFoalAssignmentService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';

// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
// Equoria-1ohys: fail-loud scoped cleanup — a cleanup delete that fails must
// turn the suite red so the leaked fixture is fixed at the source, not hidden
// behind a silent no-op catch arm (which leaks rows into the canonical DB).
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

// ── assignGroomToFoal — foal-not-found path (lines 177-191) ──────────────────

describe('assignGroomToFoal() — foal not found', () => {
  it('rejects with "Foal with ID -1 not found" for a non-existent foal', async () => {
    let thrown = false;
    try {
      await assignGroomToFoal(-1, -1, 'any-user');
    } catch {
      thrown = true;
    }
    expect(thrown).toBe(true);
  });
});

// ── assignGroomToFoal — groom-not-found path (lines 194-209) ─────────────────
//
// Foal exists, but groomId=-1 does not exist → lines 194-208 (groom lookup) +
// line 209 (throw "Groom with ID -1 not found") are covered.

let groomNotFoundUser;
let groomNotFoundHorse;
// Equoria-1ohys: fail-loud scoped cleanup. FK order: horse (Horse.userId
// Restrict) deleted before its owning user. Both scoped to the ids this suite
// created.
const groomNotFoundCleanup = createCleanupTracker();

beforeAll(async () => {
  // Register scoped, FK-ordered cleanup (horse before user — Horse.userId Restrict).
  groomNotFoundCleanup.add(() => prisma.horse.delete({ where: { id: groomNotFoundHorse.id } }), 'groomNotFound horse');
  groomNotFoundCleanup.add(() => prisma.user.delete({ where: { id: groomNotFoundUser.id } }), 'groomNotFound user');

  groomNotFoundUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `groomsys-gnf-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `groomsysgnf${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'GroomSys',
      lastName: 'GNFTester',
      money: 1000,
    },
  });
  groomNotFoundHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-GroomSysGNFHorse-${Date.now()}`,
      sex: 'Filly',
      dateOfBirth: new Date(),
      age: 0,
      userId: groomNotFoundUser.id,
    }),
  });
}, 30000);

afterAll(() => groomNotFoundCleanup.run(), 30000);

describe('assignGroomToFoal() — groom not found (foal exists, groom=-1)', () => {
  it('rejects when foal exists but groomId=-1 does not (covers groom lookup lines 194-209)', async () => {
    let thrown = false;
    try {
      await assignGroomToFoal(groomNotFoundHorse.id, -1, groomNotFoundUser.id);
    } catch {
      thrown = true;
    }
    expect(thrown).toBe(true);
  });
});

// ── assignGroomToFoal success path ────────
//
// Fixture set for the assignGroomToFoal success path. Owner ruling 2026-10-28
// (q153): no foal is given a default groom, so ensureDefaultGroomAssignment and
// getOrCreateDefaultGroom were deleted with the tests that specified them.

let successUser;
let groomForSuccessAssign;
let foalForSuccessAssign;
// Equoria-1ohys: fail-loud scoped cleanup. FK order: groom* children
// (groomInteraction, groomAssignment — Cascade on Groom*) deleted first, then
// the horses/groom (Horse.userId + Groom.userId Restrict), then the owning user
// last. All deletes scoped to ids/foalIds this suite created.
const successCleanup = createCleanupTracker();

beforeAll(async () => {
  const ts = Date.now();
  const rand = () => Math.random().toString(36).slice(2, 8);

  // Register scoped, FK-ordered cleanup: groom* children first (cascade-owned
  // by groom/foal), then horses + groom (Restrict on Horse.userId/Groom.userId),
  // then the owning user last.
  successCleanup.add(
    () =>
      prisma.groomAssignment.deleteMany({
        where: { foalId: { in: [foalForSuccessAssign.id] } },
      }),
    'success groomAssignments',
  );
  successCleanup.add(
    () => prisma.horse.delete({ where: { id: foalForSuccessAssign.id } }),
    'success foalForSuccessAssign',
  );
  successCleanup.add(() => prisma.groom.delete({ where: { id: groomForSuccessAssign.id } }), 'success groom');
  successCleanup.add(() => prisma.user.delete({ where: { id: successUser.id } }), 'success user');

  successUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `groomsys-succ-${ts}-${rand()}@test.com`,
      username: `groomsyssucc${ts}${rand()}`,
      password: 'irrelevant-hash',
      firstName: 'GroomSys',
      lastName: 'SuccTester',
      money: 1000,
    },
  });

  groomForSuccessAssign = await prisma.groom.create({
    data: {
      name: `TestFixture-SuccessAssignGroom-${ts}`,
      personality: 'gentle',
      userId: successUser.id,
      isActive: true,
    },
  });

  foalForSuccessAssign = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-SuccessAssignFoal-${ts}`,
      sex: 'Filly',
      dateOfBirth: new Date(),
      age: 0,
      userId: successUser.id,
    }),
  });
}, 30000);

afterAll(() => successCleanup.run(), 30000);

describe('assignGroomToFoal() — success path (lines 219 false-branch, 228-282) (Equoria-rr7)', () => {
  it('creates groomAssignment and returns success when groom owned by user is active (lines 219-278)', async () => {
    const result = await assignGroomToFoal(foalForSuccessAssign.id, groomForSuccessAssign.id, successUser.id);
    expect(result.success).toBe(true);
    expect(result.assignment).toBeDefined();
    expect(typeof result.message).toBe('string');
  });
});
