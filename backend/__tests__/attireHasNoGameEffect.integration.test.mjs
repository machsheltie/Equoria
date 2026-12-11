/**
 * Equoria-e31ko.1 (slice 4): the behavioural twin test, design draft X-02c. Two players
 * own identical twin horses. One player has a saved avatar and attire entries, the other
 * has `avatar: null` and no wardrobe. Run through the real scoring, Hall of Fame and horse
 * XP code, every result must be identical, so a future avatar effect, or cosmetic data
 * copied into a generic store, fails here even if it never imports the catalog.
 *
 * Real equoria_test database and real services; no mocks. The wardrobe is granted through
 * the real seam and the look is saved through the real save service (with the fixture
 * catalog, because the real catalog stays `ready: false` until the art lands). Every row
 * is removed fail-loud in afterEach; the per-test memory guard comes from the suite setup.
 *
 * Covered here: ridden scoring (complete breakdown, same injected rng), conformation
 * scoring, Hall of Fame status and nomination, and horse XP status. Left to later slices:
 * the shop quotes, training outcome, stud fee, bond gain, show settlement, the event-bus
 * and notification channel checks, and the request-level extra `avatar` field.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { testHorseData } from './helpers/createTestHorse.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { saveAvatar } from '../modules/users/services/avatarSaveService.mjs';
import { grantAttireEntryTx } from '../modules/users/services/attireEntryService.mjs';
import { avatarTestCatalog, testLook } from '../modules/users/__tests__/fixtures/avatarTestCatalog.mjs';
import { scoreShowEntries } from '../modules/competition/services/competitionScoring.mjs';
import { calculateConformationShowScore } from '../modules/competition/services/conformationShowScoring.mjs';
import { getHorseHallOfFameStatus, nominateHorse } from '../modules/community/services/hallOfFameService.mjs';
import { getHorseXpStatus } from '../modules/horses/services/horseXpModelService.mjs';

const PREFIX = 'TestFixture-e31ko1twin';
const fixedNow = new Date('2091-03-04T15:00:00.000Z');

let cleanup;
let userIds;
let horseIds;

afterEach(async () => {
  await cleanup.run();
}, 30_000);

function startFixtures() {
  cleanup = createCleanupTracker();
  userIds = [];
  horseIds = [];
  cleanup.add(async () => {
    await prisma.hallOfFameNomination.deleteMany({ where: { horseId: { in: horseIds } } });
    await prisma.horse.deleteMany({ where: { id: { in: horseIds } } });
    await prisma.attireEntry.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }, 'twin fixtures');
}

async function makeUser(label) {
  const uid = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `${PREFIX}-${label}-${uid}@example.com`,
      username: `${PREFIX}-${label}-${uid}`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Twin',
      lastName: label,
      emailVerified: true,
      money: 1000,
    },
  });
  userIds.push(user.id);
  return user;
}

const sameColor = fixtureColor();

async function makeHorse(owner, ageYears) {
  const row = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...sameColor,
      name: `${PREFIX}-${randomBytes(4).toString('hex')}`,
      sex: 'Mare',
      age: ageYears,
      dateOfBirth: gameCalendarDate(fixedNow, -(ageYears * 7 + 1)),
      userId: owner.id,
      speed: 61,
      stamina: 57,
      agility: 63,
      precision: 59,
      boldness: 55,
      bondScore: 40,
    }),
  });
  horseIds.push(row.id);
  return row;
}

/** Twin A has a saved look and a worn, owned jacket; twin B has avatar null and no wardrobe. */
async function makeTwins() {
  const dressed = await makeUser('dressed');
  const plain = await makeUser('plain');
  await prisma.$transaction(tx =>
    grantAttireEntryTx(
      tx,
      { userId: dressed.id, itemId: 'tshow1', color: 'tcol02', origin: 'ownerGrant' },
      { catalog: avatarTestCatalog },
    ),
  );
  const entry = await prisma.attireEntry.findFirst({ where: { userId: dressed.id, itemId: 'tshow1' } });
  const look = testLook();
  look.outfit.jacket = { item: 'tshow1', color: 'tcol02', entry: entry.id };
  const saved = await saveAvatar(dressed.id, look, avatarTestCatalog);
  expect(saved.ok).toBe(true);

  // The setup itself must differ, or the comparison proves nothing.
  const storedDressed = await prisma.user.findUnique({ where: { id: dressed.id }, select: { avatar: true } });
  const storedPlain = await prisma.user.findUnique({ where: { id: plain.id }, select: { avatar: true } });
  expect(storedDressed.avatar).not.toBeNull();
  expect(storedPlain.avatar).toBeNull();
  expect(await prisma.attireEntry.count({ where: { userId: dressed.id } })).toBe(1);
  expect(await prisma.attireEntry.count({ where: { userId: plain.id } })).toBe(0);
  return { dressed, plain };
}

/** A fixed, repeatable luck sequence, the scorer's own `rng` parameter. */
const sequence = values => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('attire and avatar have no game effect (X-02c twin test)', () => {
  it('ridden scoring: the complete breakdown and score match at the same rng', async () => {
    startFixtures();
    const { dressed, plain } = await makeTwins();
    const horses = [await makeHorse(dressed, 8), await makeHorse(plain, 8)];
    const results = [];
    for (const horse of horses) {
      const row = await prisma.horse.findUnique({ where: { id: horse.id } });
      const scored = scoreShowEntries({
        show: { id: 'twinShow', discipline: 'Dressage', showType: 'ridden' },
        entries: [{ horseId: row.id, horse: row }],
        assignmentByHorseId: new Map(),
        rng: sequence([0.25, 0.75, 0.5]),
        now: fixedNow,
      });
      results.push(scored.map(({ score, breakdown }) => ({ score, breakdown })));
    }
    expect(results[0]).toHaveLength(1);
    expect(results[0][0].breakdown).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('conformation scoring: finalScore and the full result match', async () => {
    startFixtures();
    const { dressed, plain } = await makeTwins();
    const horses = [await makeHorse(dressed, 8), await makeHorse(plain, 8)];
    const results = [];
    for (const horse of horses) {
      const row = await prisma.horse.findUnique({ where: { id: horse.id } });
      results.push(
        calculateConformationShowScore({
          conformation: row.speed,
          movement: row.agility,
          temperamentPoints: 2,
          bond: row.bondScore ?? 0,
          showHandling: { points: 3 },
          turnout: { points: 2 },
          readiness: { familiarityPoints: 1, foalPoints: 0 },
          tackPoints: 0,
          healthPercent: 0,
          luckPercent: 3,
        }),
      );
    }
    expect(typeof results[0].finalScore).toBe('number');
    expect(results[0]).toEqual(results[1]);
  });

  it('Hall of Fame: status and nomination match for a retired and a young twin horse', async () => {
    startFixtures();
    const { dressed, plain } = await makeTwins();
    const retired = [await makeHorse(dressed, 21), await makeHorse(plain, 21)];
    const young = [await makeHorse(dressed, 20), await makeHorse(plain, 20)];
    const owners = [dressed, plain];

    const before = await Promise.all(
      [...retired, ...young].map((horse, i) => getHorseHallOfFameStatus(horse.id, owners[i % 2].id, fixedNow)),
    );
    expect(before[0]).toEqual(before[1]);
    expect(before[2]).toEqual(before[3]);
    expect(before[0].canNominate).toBe(true);
    expect(before[2].canNominate).toBe(false);

    const nominated = [];
    for (let i = 0; i < 2; i += 1) {
      const row = await nominateHorse(retired[i].id, owners[i].id, fixedNow);
      nominated.push({ weekStart: row.weekStart.toISOString() });
    }
    expect(nominated[0]).toEqual(nominated[1]);

    const refusals = [];
    for (let i = 0; i < 2; i += 1) {
      const error = await nominateHorse(young[i].id, owners[i].id, fixedNow).catch(e => e);
      refusals.push({ status: error.status, code: error.code, message: error.message });
    }
    expect(refusals[0].code).toBeDefined();
    expect(refusals[0]).toEqual(refusals[1]);

    const after = await Promise.all(
      [...retired, ...young].map((horse, i) => getHorseHallOfFameStatus(horse.id, owners[i % 2].id, fixedNow)),
    );
    expect(after[0]).toEqual(after[1]);
    expect(after[2]).toEqual(after[3]);
    expect(after[0].nominated).toBe(true);
  });

  it('horse XP status reads the same for both twins', async () => {
    startFixtures();
    const { dressed, plain } = await makeTwins();
    const statuses = [];
    for (const owner of [dressed, plain]) {
      const horse = await makeHorse(owner, 8);
      const status = await getHorseXpStatus(horse.id);
      statuses.push(
        JSON.parse(
          JSON.stringify(status, (key, value) => (['horseId', 'id', 'horseName'].includes(key) ? undefined : value)),
        ),
      );
    }
    expect(statuses[0]).toBeTruthy();
    expect(statuses[0]).toEqual(statuses[1]);
  });
});
