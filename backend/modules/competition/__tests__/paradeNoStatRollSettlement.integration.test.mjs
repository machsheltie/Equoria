/**
 * paradeNoStatRollSettlement.integration.test.mjs (Equoria-giu86, design P-16a)
 *
 * A Parade gives no post-show +1 stat roll: BF-08 ties the roll to a discipline's three
 * scoring stats and a Parade scores none. Horse XP, owner XP, Horse Points, prizes and
 * the result are unchanged. The same horses in a ridden show still roll.
 *
 * The roll is forced to always succeed (statGainRng 0), so a top-three Parade horse that
 * still rolled would gain a point. Real DB through the real overnight executor;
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
const statNames = [
  'speed',
  'stamina',
  'agility',
  'balance',
  'precision',
  'intelligence',
  'boldness',
  'strength',
  'flexibility',
  'obedience',
  'focus',
];
const stats100 = Object.fromEntries(statNames.map(s => [s, 100]));
const statSum = horse => statNames.reduce((sum, s) => sum + horse[s], 0);

let owner;
const horseIds = [];
const showIds = [];
let entrants;

async function makeHorse(label) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-giu86-${label}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: owner.id,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
      temperament: 'Calm',
      bondScore: 60,
      ...stats100,
    },
    horseIds,
  );
}

async function statSums() {
  const horses = await prisma.horse.findMany({ where: { id: { in: entrants.map(h => h.id) } } });
  return new Map(horses.map(h => [h.id, statSum(h)]));
}

async function runShow(showType) {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-giu86-${showType}-${uid()}`,
      discipline: 'Eventing',
      showType,
      entryFee: 0,
      levelMin: 0,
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
    data: entrants.map(h => ({ showId: show.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
  });
  let i = 0;
  await executeClosedShows({ body: { showIds: [show.id] } }, null, {
    scoreRng: () => 0.95 - (i++ % 10) * 0.1,
    statGainRng: () => 0,
  });
  const results = await prisma.competitionResult.findMany({
    where: { showId: show.id },
    select: { horseId: true, placement: true, statGains: true },
  });
  return { results, sums: await statSums() };
}

beforeAll(async () => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-giu86-${uid()}@test.local`,
      username: `tfgiu86${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'NoRoll',
      money: 0,
    },
  });
  entrants = [await makeHorse('a'), await makeHorse('b'), await makeHorse('c'), await makeHorse('d')];
}, 120000);

afterAll(() => cleanup.run(), 60000);

describe('Parade settlement has no post-show stat roll (P-16a, Equoria-giu86)', () => {
  it('a top-three Parade horse keeps every stat, even when the roll would always succeed', async () => {
    const before = await statSums();
    const { results, sums } = await runShow('parade');
    const podium = results.filter(r => r.placement <= 3);
    expect(podium).toHaveLength(3);
    for (const r of results) {
      expect(sums.get(r.horseId)).toBe(before.get(r.horseId));
      expect(r.statGains ?? null).toBeNull();
    }
  }, 60000);

  it('the same horses in a ridden show still roll and gain a point in the top three', async () => {
    const before = await statSums();
    const { results, sums } = await runShow('ridden');
    const podium = results.filter(r => r.placement <= 3);
    expect(podium).toHaveLength(3);
    for (const r of podium) {
      expect(sums.get(r.horseId)).toBe(before.get(r.horseId) + 1);
      expect(r.statGains).not.toBeNull();
    }
  }, 60000);
});
