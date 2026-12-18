/**
 * biddableSettlement.integration.test.mjs (Equoria-hvvt5)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): an active Biddable horse scores +3% in a ridden
 * show whose discipline the temperament matrix marks Willing as Positive, and 0% elsewhere;
 * a hidden Biddable does nothing. Through the real overnight executor and the real DB:
 *
 *   - Dressage (Willing +1): a plain horse, an active Biddable and a hidden Biddable.
 *   - Racing (Willing 0): a plain horse and an active Biddable.
 *
 * Every horse is Calm (Dressage +5%, Racing 0%), health Good (0%), stats 100 (base 100), no
 * rider or tack, and luck is pinned to +1%. Dressage: 106 / 109 / 106. Racing: 101 / 101.
 * The recorded score inputs carry the Biddable term on its own.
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
const activeBiddable = { positive: ['biddable'], negative: [], hidden: [], dormant: [] };
const hiddenBiddable = { positive: [], negative: [], hidden: ['biddable'], dormant: [] };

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
      name: `TestFixture-hvvt5-${label}-${uid()}`,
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
      name: `TestFixture-hvvt5-${uid()}`,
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
      email: `hvvt5-${uid()}@test.local`,
      username: `hvvt5${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Biddable',
      lastName: 'Settlement',
      money: 0,
    },
  });
  horses.dressagePlain = await makeHorse('dp', { positive: [], negative: [], hidden: [], dormant: [] });
  horses.dressageActive = await makeHorse('da', activeBiddable);
  horses.dressageHidden = await makeHorse('dh', hiddenBiddable);
  horses.racingPlain = await makeHorse('rp', { positive: [], negative: [], hidden: [], dormant: [] });
  horses.racingActive = await makeHorse('ra', activeBiddable);
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('Biddable at overnight settlement (Equoria-hvvt5)', () => {
  it('the two shows sit on opposite sides of the live matrix', () => {
    expect(temperamentMatrix.Dressage.Willing).toBe(1);
    expect(temperamentMatrix.Racing.Willing).toBe(0);
  });

  it('Dressage (Willing +1): active Biddable +3%, hidden Biddable nothing', async () => {
    const byHorse = await runShow('Dressage', [horses.dressagePlain, horses.dressageActive, horses.dressageHidden]);
    const plain = byHorse.get(horses.dressagePlain.id);
    const active = byHorse.get(horses.dressageActive.id);
    const hidden = byHorse.get(horses.dressageHidden.id);
    expect(Number(plain.score)).toBe(106);
    expect(Number(active.score)).toBe(109);
    expect(Number(hidden.score)).toBe(106);
    expect(plain.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, biddablePercent: 0 });
    expect(active.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, biddablePercent: 3 });
    expect(hidden.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, biddablePercent: 0 });
  }, 60000);

  it('Racing (Willing 0): an active Biddable scores what a plain horse scores', async () => {
    const byHorse = await runShow('Racing', [horses.racingPlain, horses.racingActive]);
    const plain = byHorse.get(horses.racingPlain.id);
    const active = byHorse.get(horses.racingActive.id);
    expect(Number(plain.score)).toBe(101);
    expect(Number(active.score)).toBe(101);
    expect(active.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 0, biddablePercent: 0 });
  }, 60000);

  it('settlement leaves the Biddable horses’ stats as they were', async () => {
    const rows = await prisma.horse.findMany({
      where: { id: { in: [horses.dressageActive.id, horses.racingActive.id] } },
      select: Object.fromEntries(Object.keys(stats100).map(k => [k, true])),
    });
    for (const row of rows) {
      expect(row).toEqual(stats100);
    }
  });
});
