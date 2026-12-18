/**
 * braveSettlement.integration.test.mjs (Equoria-s5zpx)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A): an active Brave horse scores +3% in a ridden show
 * whose discipline the temperament matrix marks Bold as good (+1), and 0% elsewhere; a
 * hidden or dormant Brave does nothing. Through the real overnight executor and the real DB:
 *
 *   - Roping (Bold +1): a plain horse, an active Brave, a hidden Brave and a dormant Brave.
 *   - Dressage (Bold 0): a plain horse and an active Brave.
 *
 * Every horse is Calm (Roping +5%, Dressage +5%), health Good (0%), stats 100 (base 100), no
 * rider or tack, and luck is pinned to +1%. Roping: 106 / 109 / 106 / 106. Dressage: 106 / 106.
 * The recorded score inputs carry the Brave term on its own.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { temperamentMatrix } from '../rules/disciplineRules.mjs';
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
const plainTraits = { positive: [], negative: [], hidden: [], dormant: [] };
const activeBrave = { positive: ['brave'], negative: [], hidden: [], dormant: [] };
const hiddenBrave = { positive: [], negative: [], hidden: ['brave'], dormant: [] };
const dormantBrave = { positive: [], negative: [], hidden: [], dormant: ['brave'] };

/** +1% luck for each entry, then distinct tie-break rolls. */
function rngSequence(entryCount) {
  const rolls = [...Array(entryCount).fill(0), 0.95, 0.75, 0.35, 0.15];
  let i = 0;
  return () => (i < rolls.length ? rolls[i++] : 0.5);
}

let owner;
const horseIds = [];
const showIds = [];
const horses = {};

async function makeHorse(label, epigeneticModifiers) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-s5zpx-${label}-${uid()}`,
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
}

async function runShow(discipline, entrants) {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-s5zpx-${uid()}`,
      discipline,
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
    data: entrants.map(h => ({ showId: show.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
  });
  await executeClosedShows({ body: { showIds: [show.id] } }, null, {
    scoreRng: rngSequence(entrants.length),
    statGainRng: () => 0.999,
  });
  const rows = await prisma.competitionResult.findMany({
    where: { showId: show.id },
    select: { horseId: true, score: true, scoreInputs: true },
  });
  return new Map(rows.map(r => [r.horseId, r]));
}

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
      email: `s5zpx-${uid()}@test.local`,
      username: `s5zpx${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Brave',
      lastName: 'Settlement',
      money: 0,
    },
  });
  horses.ropingPlain = await makeHorse('rp', plainTraits);
  horses.ropingActive = await makeHorse('ra', activeBrave);
  horses.ropingHidden = await makeHorse('rh', hiddenBrave);
  horses.ropingDormant = await makeHorse('rd', dormantBrave);
  horses.dressagePlain = await makeHorse('dp', plainTraits);
  horses.dressageActive = await makeHorse('da', activeBrave);
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('Brave at overnight settlement (Equoria-s5zpx)', () => {
  it('the two shows sit on opposite sides of the live matrix', () => {
    expect(temperamentMatrix.Roping.Bold).toBe(1);
    expect(temperamentMatrix.Dressage.Bold).toBe(0);
  });

  it('Roping (Bold +1): active Brave +3%, hidden and dormant Brave nothing', async () => {
    const byHorse = await runShow('Roping', [
      horses.ropingPlain,
      horses.ropingActive,
      horses.ropingHidden,
      horses.ropingDormant,
    ]);
    const plain = byHorse.get(horses.ropingPlain.id);
    const active = byHorse.get(horses.ropingActive.id);
    expect(Number(plain.score)).toBe(106);
    expect(Number(active.score)).toBe(109);
    expect(plain.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, bravePercent: 0 });
    expect(active.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, bravePercent: 3 });
    for (const inert of [horses.ropingHidden, horses.ropingDormant]) {
      const row = byHorse.get(inert.id);
      expect(Number(row.score)).toBe(106);
      expect(row.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, bravePercent: 0 });
    }
  }, 60000);

  it('Dressage (Bold 0): an active Brave scores what a plain horse scores', async () => {
    const byHorse = await runShow('Dressage', [horses.dressagePlain, horses.dressageActive]);
    const plain = byHorse.get(horses.dressagePlain.id);
    const active = byHorse.get(horses.dressageActive.id);
    expect(Number(plain.score)).toBe(106);
    expect(Number(active.score)).toBe(106);
    expect(active.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, bravePercent: 0 });
  }, 60000);

  it('settlement leaves the Brave horses’ stats, boldness included, as they were', async () => {
    const rows = await prisma.horse.findMany({
      where: { id: { in: [horses.ropingActive.id, horses.dressageActive.id] } },
      select: Object.fromEntries(Object.keys(stats100).map(k => [k, true])),
    });
    for (const row of rows) {
      expect(row).toEqual(stats100);
    }
  });
});
