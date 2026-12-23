/**
 * nextActions priority-table integration tests (Equoria-oey96.28).
 *
 * Proves the endpoint implements the Story 23.4 priority table (docs/epics.md
 * :724-735) for the four items in scope for oey96.28:
 *   - open-show gating for `compete` (metadata.showId sourced from a real open Show)
 *   - `breed` matches Mare AND Stallion; only a mare has a cooldown (7 Eastern
 *     game days, owner rulings 2026-10-02 / S-Q1 2026-10-16; Equoria-kha18 —
 *     old contract: a 30-day cooldown on both sexes)
 *   - per-type `metadata` (cooldownEndsAt / showId / foalAge)
 *   - cap of 10 (was 6), with per-entity action emission and priority ordering
 *   - `check-results` (spec priority 2) off the real CompetitionResult.viewedAt
 *     column (owner ruling 2026-09-21 approved the migration)
 *
 * Arm A is THE full-ordering assertion: one user carrying EVERY action type this
 * endpoint can emit, asserted as an exact ordered list. Order is the product —
 * membership-only assertions would pass on a shuffled priority table.
 *
 * `claim-prize` (spec priority 1) is NOT exercised here: it is out of scope for
 * oey96.28 and tracked on Equoria-1e6no.
 *
 * REAL DB, NO MOCKS (Constitution §3). Determinism against the shared canonical
 * DB (Equoria-576c0 B9): `compete` now applies the entry rules
 * (utils/competitionEntryRules), and XP no longer gates entry (R9). A horse
 * with no rider can enter no show, so every horse that must NOT compete is
 * riderless; a horse that must compete gets a game-age dateOfBirth and an
 * eligible rider, and its arm's fixture show closes in two minutes, so it is
 * the soonest-closing open show the suggestion names. (Old contract: the
 * isolation pinned horses to unreachable XP-bracket levels >= 1500.)
 *
 * Cleanup is registered BEFORE seeding (scoped to id-collector arrays) so a
 * mid-seed failure still removes every fixture it created — no leak into the
 * canonical DB (CLAUDE.md §2).
 *
 * A horse the arms expect `train` for is given a trainer (setup, Equoria-k219j;
 * old contract: a rested healthy horse was suggested with none. New: the train
 * call's rule, owner ruling 2026-10-26, Equoria-r8a6h).
 *
 * Route lives under authRouter at /api/v1/next-actions (Equoria-myfc5).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { assignTestTrainer, cleanupTestTrainers } from '../../../tests/helpers/assignTrainer.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const msPerDay = 24 * 60 * 60 * 1000;

const rand = () => randomBytes(6).toString('hex');
// XP that yields exactly the given XP-bracket level: floor(xp/100)+1 = level.
const xpForLevel = level => (level - 1) * 100;

async function makeUser(userIds) {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `nextact-${rand()}-${rand()}@test.com`,
      username: `nextact${rand()}${rand()}`,
      password: 'irrelevant-hash',
      firstName: 'NextAct',
      lastName: 'Priority',
      money: 5000,
    },
  });
  userIds.push(user.id);
  return user;
}

// A Level 1 show: these fixtures carry no stats, so their Dressage level is 1
// whatever their XP (Equoria-eb13w; old contract: any level, never checked).
async function makeOpenShow(showIds) {
  const now = new Date();
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-nextact-show-${rand()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 1,
      entryFee: 100,
      prize: 1000,
      // Closes in two minutes: the soonest-closing open show (B9 isolation).
      runDate: new Date(now.getTime() + 2 * 60 * 1000),
      status: 'open',
      openDate: now,
      closeDate: new Date(now.getTime() + 2 * 60 * 1000),
    },
  });
  showIds.push(show.id);
  return show;
}

// Registers scoped cleanups (in FK-safe order: shows → horses → users) that run
// in afterAll. Called at describe-body time, BEFORE beforeAll seeds — so a
// mid-seed throw still cleans whatever was created.
function registerCleanup(cleanup, { resultIds, showIds, horseIds, userIds }) {
  if (resultIds) {
    cleanup.add(() => prisma.competitionResult.deleteMany({ where: { id: { in: resultIds } } }), 'competitionResults');
  }
  if (showIds) {
    cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  }
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses'); // cascades foalDevelopment
  cleanup.add(() => cleanupTestTrainers(), 'trainers');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
}

// A show that has already RUN — used to hang a CompetitionResult off. Status is
// deliberately NOT 'open' and closeDate is in the past, so it can never be
// picked up by the `compete` open-show scan and pollute the ordering arm.
async function makeSettledShow(showIds) {
  const now = new Date();
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-nextact-settled-${rand()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 999,
      entryFee: 100,
      prize: 1000,
      runDate: new Date(now.getTime() - 2 * msPerDay),
      status: 'completed',
      openDate: new Date(now.getTime() - 9 * msPerDay),
      closeDate: new Date(now.getTime() - 2 * msPerDay),
    },
  });
  showIds.push(show.id);
  return show;
}

async function makeResult(show, horseId, { viewedAt = null } = {}, resultIds) {
  const result = await prisma.competitionResult.create({
    data: {
      horseId,
      showId: show.id,
      score: 128.5,
      placement: 1,
      discipline: show.discipline,
      runDate: show.runDate,
      showName: show.name,
      prizeWon: 500,
      viewedAt,
    },
  });
  resultIds.push(result.id);
  return result;
}

function getActions(user) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return request(app).get('/api/v1/next-actions').set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);
}

// ─── Arm A: full priority ordering + per-type metadata ───────────────────────

describe('GET /api/v1/next-actions — priority ordering + metadata (Equoria-oey96.28)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const showIds = [];
  const userIds = [];
  const resultIds = [];
  registerCleanup(cleanup, { resultIds, showIds, horseIds, userIds });

  let user;
  let stallionId;
  let mareId;
  let foalId;
  let show;
  let settledShow;
  const now = new Date();
  const cooldownEndedAt = new Date(now.getTime() - 1 * msPerDay); // trainingCooldown expired yesterday

  beforeAll(async () => {
    user = await makeUser(userIds);
    show = await makeOpenShow(showIds);

    // Trainable + breedable Stallion, entry-eligible (game age 5, a rider).
    const stallion = await createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-stallion-${rand()}`,
        sex: 'Stallion',
        age: 5,
        dateOfBirth: competitionDateOfBirth(5),
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        horseXp: xpForLevel(1500),
        trainingCooldown: cooldownEndedAt,
        lastBredDate: gameCalendarDate(now, -40), // a stallion: never on cooldown
        userId: user.id,
      },
      horseIds,
    );
    stallionId = stallion.id;
    await assignTestTrainer(stallion);
    await giveEligibleRider(prisma, { horseId: stallion.id, userId: user.id }, cleanup);

    // Injured Mare — canonical 'Injured' value (default health is 'Excellent').
    const mare = await createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-mare-${rand()}`,
        sex: 'Mare',
        age: 5,
        dateOfBirth: gameCalendarDate(now, -5 * 365),
        healthStatus: 'Injured',
        // Fed today: injury alone drives the vet visit, and a horse already
        // fed today is not offered feeding (Equoria-cn6kt).
        lastFedDate: new Date(),
        horseXp: xpForLevel(1500),
        userId: user.id,
      },
      horseIds,
    );
    mareId = mare.id;

    // Active foal (age ~3 days, too young to train/compete/breed).
    const foal = await createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-foal-${rand()}`,
        sex: 'Colt',
        age: 0,
        dateOfBirth: gameCalendarDate(now, -3),
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        userId: user.id,
      },
      horseIds,
    );
    foalId = foal.id;
    await prisma.foalDevelopment.create({ data: { foalId: foal.id, isActive: true } });

    // One UNVIEWED competition result (viewedAt NULL) on a show that has already
    // run — the only real source for `check-results` (spec priority 2).
    settledShow = await makeSettledShow(showIds);
    await makeResult(settledShow, stallion.id, { viewedAt: null }, resultIds);
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  // THE full-ordering assertion (the issue's trap: order IS the product).
  // Pre-2026-09-21 this list began at 'train' because check-results could not be
  // sourced — CompetitionResult had no viewed/seen column. The owner approved the
  // migration on 2026-09-21, so the contract now includes check-results ahead of
  // every other emitted type, at Story 23.4 spec priority 2.
  it('returns check-results, train, compete, breed, groom-foal, visit-vet in spec-priority order', async () => {
    const res = await getActions(user);
    expect(res.status).toBe(200);
    const { actions } = res.body.data;
    expect(actions.map(a => a.type)).toEqual(['check-results', 'train', 'compete', 'breed', 'groom-foal', 'visit-vet']);
    // priorities renumbered 1..N ascending (frontend gold-accents priority === 1).
    expect(actions.map(a => a.priority)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('attaches cooldownEndsAt to train, showId to compete, foalAge to groom-foal', async () => {
    const res = await getActions(user);
    const byType = Object.fromEntries(res.body.data.actions.map(a => [a.type, a]));

    // train — cooldownEndsAt is the real (expired) trainingCooldown timestamp.
    expect(byType.train.horseId).toBe(stallionId);
    expect(byType.train.metadata).toBeDefined();
    expect(new Date(byType.train.metadata.cooldownEndsAt).getTime()).toBe(cooldownEndedAt.getTime());

    // compete — showId references the real fixture OPEN show.
    expect(byType.compete.metadata.showId).toBe(show.id);
    expect(byType.compete.horseId).toBe(stallionId);

    // breed — Stallion matched; a stallion has no cooldown (Equoria-kha18), so cooldownEndsAt is null.
    expect(byType.breed.horseId).toBe(stallionId);
    expect(byType.breed.metadata.cooldownEndsAt).toBeNull();

    // groom-foal — foalAge in days (~3), horseId is the foal.
    expect(byType['groom-foal'].horseId).toBe(foalId);
    expect(byType['groom-foal'].metadata.foalAge).toBeGreaterThanOrEqual(2);
    expect(byType['groom-foal'].metadata.foalAge).toBeLessThanOrEqual(4);

    // visit-vet — the injured mare (canonical 'Injured' value must be detected).
    expect(byType['visit-vet'].horseId).toBe(mareId);

    // check-results — count + the most recent unviewed result's real show.
    expect(byType['check-results'].metadata.count).toBe(1);
    expect(byType['check-results'].metadata.showId).toBe(settledShow.id);
    expect(byType['check-results'].metadata.showName).toBe(settledShow.name);
    expect(new Date(byType['check-results'].metadata.runDate).getTime()).toBe(settledShow.runDate.getTime());
  });
});

// ─── Arm E: check-results is sourced from CompetitionResult.viewedAt ─────────

describe('GET /api/v1/next-actions — check-results off viewedAt (Equoria-oey96.28)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const showIds = [];
  const userIds = [];
  const resultIds = [];
  registerCleanup(cleanup, { resultIds, showIds, horseIds, userIds });

  let unviewedUser;
  let viewedUser;
  const now = new Date();

  async function seedHorse(user, label) {
    return createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-${label}-${rand()}`,
        sex: 'Colt',
        age: 5,
        dateOfBirth: gameCalendarDate(now, -5 * 365),
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        // No rider → no compete pollution (B9). Colt → no breed.
        horseXp: xpForLevel(1900),
        // Cooldown still running → no train, so check-results stands alone.
        trainingCooldown: new Date(now.getTime() + 2 * msPerDay),
        userId: user.id,
      },
      horseIds,
    );
  }

  beforeAll(async () => {
    const settled = await makeSettledShow(showIds);

    unviewedUser = await makeUser(userIds);
    const unviewedHorse = await seedHorse(unviewedUser, 'unviewed');
    await makeResult(settled, unviewedHorse.id, { viewedAt: null }, resultIds);

    // Same show, different owner, result already marked viewed.
    viewedUser = await makeUser(userIds);
    const viewedHorse = await seedHorse(viewedUser, 'viewed');
    await makeResult(settled, viewedHorse.id, { viewedAt: new Date(now.getTime() - 1 * msPerDay) }, resultIds);
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('emits check-results for a player holding an unviewed result', async () => {
    const res = await getActions(unviewedUser);
    expect(res.status).toBe(200);
    const checkResults = res.body.data.actions.filter(a => a.type === 'check-results');
    expect(checkResults).toHaveLength(1);
    expect(checkResults[0].metadata.count).toBe(1);
  });

  it('does NOT emit check-results once the result carries a viewedAt', async () => {
    const res = await getActions(viewedUser);
    expect(res.status).toBe(200);
    const checkResults = res.body.data.actions.filter(a => a.type === 'check-results');
    expect(checkResults).toHaveLength(0);
  });
});

// ─── Arm B: compete open-show gating ─────────────────────────────────────────

describe('GET /api/v1/next-actions — compete gated on open shows (Equoria-oey96.28)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const showIds = [];
  const userIds = [];
  registerCleanup(cleanup, { showIds, horseIds, userIds });

  let posUser;
  let negUser;
  let posShow;
  const now = new Date();

  beforeAll(async () => {
    // POSITIVE: entry-eligible horse (game age 5, a rider) + a fixture open show.
    posUser = await makeUser(userIds);
    posShow = await makeOpenShow(showIds);
    await createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-posH-${rand()}`,
        sex: 'Colt',
        age: 5,
        dateOfBirth: competitionDateOfBirth(5),
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        horseXp: xpForLevel(1600),
        userId: posUser.id,
      },
      horseIds,
    ).then(h => giveEligibleRider(prisma, { horseId: h.id, userId: posUser.id }, cleanup));

    // NEGATIVE: a horse with no rider can enter no open show → compete must NOT
    // fire (B9; old contract: an unreachable XP level 1700 with no fixture show).
    negUser = await makeUser(userIds);
    await createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-negH-${rand()}`,
        sex: 'Colt',
        age: 5,
        dateOfBirth: gameCalendarDate(now, -5 * 365),
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        horseXp: xpForLevel(1700),
        userId: negUser.id,
      },
      horseIds,
    );
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('emits compete with the open showId when an eligible open show exists', async () => {
    const res = await getActions(posUser);
    expect(res.status).toBe(200);
    const compete = res.body.data.actions.filter(a => a.type === 'compete');
    expect(compete.length).toBeGreaterThanOrEqual(1);
    // The fixture show is the soonest-closing open show the horse can enter.
    expect(compete.some(a => a.metadata?.showId === posShow.id)).toBe(true);
  });

  it('does NOT emit compete when no open show accepts the horse', async () => {
    const res = await getActions(negUser);
    expect(res.status).toBe(200);
    const compete = res.body.data.actions.filter(a => a.type === 'compete');
    expect(compete).toHaveLength(0);
  });
});

// ─── Arm C: Stallion breed — no cooldown for stallions (Equoria-kha18) ───────

describe('GET /api/v1/next-actions — Stallion breed, never on cooldown (Equoria-oey96.28, Equoria-kha18)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const userIds = [];
  registerCleanup(cleanup, { horseIds, userIds });

  let offUser;
  let onUser;
  const now = new Date();

  beforeAll(async () => {
    // Stallion bred 40d ago → breed emitted.
    offUser = await makeUser(userIds);
    await createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-studOff-${rand()}`,
        sex: 'Stallion',
        age: 5,
        dateOfBirth: gameCalendarDate(now, -5 * 365),
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        horseXp: xpForLevel(1750), // unreachable level → no compete pollution
        lastBredDate: gameCalendarDate(now, -40),
        userId: offUser.id,
      },
      horseIds,
    );

    // Stallion bred 5d ago → breed emitted too: only a mare has a cooldown
    // (Equoria-kha18; old contract: held by a 30-day cooldown).
    onUser = await makeUser(userIds);
    await createTestHorse(
      prisma,
      {
        name: `TestFixture-nextact-studOn-${rand()}`,
        sex: 'Stallion',
        age: 5,
        dateOfBirth: gameCalendarDate(now, -5 * 365),
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        horseXp: xpForLevel(1750),
        lastBredDate: gameCalendarDate(now, -5),
        userId: onUser.id,
      },
      horseIds,
    );
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('emits breed for a Stallion bred 40 days ago', async () => {
    const res = await getActions(offUser);
    const breed = res.body.data.actions.filter(a => a.type === 'breed');
    expect(breed).toHaveLength(1);
  });

  it('emits breed for a Stallion bred 5 days ago: a stallion is never held by a cooldown', async () => {
    const res = await getActions(onUser);
    const breed = res.body.data.actions.filter(a => a.type === 'breed');
    expect(breed).toHaveLength(1);
  });
});

// ─── Arm D: cap of 10 (was 6), per-entity emission ───────────────────────────

describe('GET /api/v1/next-actions — caps at 10 actions (Equoria-oey96.28)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const userIds = [];
  registerCleanup(cleanup, { horseIds, userIds });

  let user;
  const now = new Date();
  const trainableCount = 12;

  beforeAll(async () => {
    user = await makeUser(userIds);
    // 12 trainable Colts at an unreachable level (no compete), never bred,
    // so each yields exactly ONE `train` candidate → 12 candidates → cap 10.
    for (let i = 0; i < trainableCount; i += 1) {
      const colt = await createTestHorse(
        prisma,
        {
          name: `TestFixture-nextact-cap-${i}-${rand()}`,
          sex: 'Colt',
          age: 5,
          dateOfBirth: gameCalendarDate(now, -5 * 365),
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          horseXp: xpForLevel(1800),
          userId: user.id,
        },
        horseIds,
      );
      await assignTestTrainer(colt);
    }
  }, 90000);

  afterAll(() => cleanup.run(), 60000);

  it('returns exactly 10 actions when 12 candidates exist, all train, priorities 1..10', async () => {
    const res = await getActions(user);
    expect(res.status).toBe(200);
    const { actions } = res.body.data;
    expect(actions).toHaveLength(10);
    expect(actions.every(a => a.type === 'train')).toBe(true);
    expect(actions.map(a => a.priority)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

// ─── A horse with no trainer does not train (Equoria-k219j) ──────────────────

describe('GET /api/v1/next-actions — train needs a trainer (Equoria-k219j)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const userIds = [];
  registerCleanup(cleanup, { horseIds, userIds });

  let user;
  let trainedId;
  const now = new Date();

  beforeAll(async () => {
    user = await makeUser(userIds);
    // Two rested, healthy Colts alike but for the trainer.
    for (const label of ['noTrainer', 'trained']) {
      const colt = await createTestHorse(
        prisma,
        {
          name: `TestFixture-nextact-${label}-${rand()}`,
          sex: 'Colt',
          age: 5,
          dateOfBirth: gameCalendarDate(now, -5 * 365),
          healthStatus: 'Excellent',
          lastFedDate: new Date(),
          userId: user.id,
        },
        horseIds,
      );
      if (label === 'trained') {
        trainedId = colt.id;
        await assignTestTrainer(colt);
      }
    }
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('suggests training for the horse with a trainer only', async () => {
    const res = await getActions(user);
    expect(res.status).toBe(200);
    expect(res.body.data.actions.filter(a => a.type === 'train').map(a => a.horseId)).toEqual([trainedId]);
  });
});

// ─── A vet line is never dropped by the cap (Equoria-iua97) ──────────────────

describe('GET /api/v1/next-actions — the cap keeps every vet line (Equoria-iua97)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const userIds = [];
  registerCleanup(cleanup, { horseIds, userIds });

  let user;
  let injuredId;
  const now = new Date();

  beforeAll(async () => {
    user = await makeUser(userIds);
    // 12 trainable Colts, then one injured Colt fed today (a vet line, no feed line).
    for (let i = 0; i < 13; i += 1) {
      const injured = i === 12;
      const colt = await createTestHorse(
        prisma,
        {
          name: `TestFixture-nextact-vetcap-${i}-${rand()}`,
          sex: 'Colt',
          age: 5,
          dateOfBirth: gameCalendarDate(now, -5 * 365),
          healthStatus: injured ? 'Injured' : 'Excellent',
          lastFedDate: new Date(),
          userId: user.id,
        },
        horseIds,
      );
      if (injured) {
        injuredId = colt.id;
      } else {
        await assignTestTrainer(colt);
      }
    }
  }, 90000);

  afterAll(() => cleanup.run(), 60000);

  it('lists ten others and then the horse that needs the vet', async () => {
    const res = await getActions(user);
    expect(res.status).toBe(200);
    const { actions } = res.body.data;
    expect(actions.map(a => a.type)).toEqual([...Array(10).fill('train'), 'visit-vet']);
    expect(actions[10].horseId).toBe(injuredId);
    expect(actions.map(a => a.priority)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
});
