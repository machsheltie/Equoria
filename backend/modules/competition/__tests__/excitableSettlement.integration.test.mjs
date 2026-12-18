/**
 * excitableSettlement.integration.test.mjs (Equoria-p0jtz)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): an active Excitable horse scores -3% in a ridden
 * show in eleven calm or precise disciplines, and 0% elsewhere; a hidden or dormant
 * Excitable does nothing. Conformation and parade never use a horse's normal traits
 * (Q-DESK-450). Through the real overnight executors and the real DB:
 *
 *   - Dressage (listed): plain, active, hidden and dormant Excitable: 106 / 103 / 106 / 106.
 *   - Racing (not listed): plain and active Excitable: 101 / 101.
 *   - Eventing (on both the Excitable and the Fragile lists): plain 106; an active
 *     Excitable that is also Fragile records -3 and -1, each once: 102.
 *   - A parade-type show carrying the Dressage name: the active Excitable records 0 and
 *     scores what the plain horse scores, while the same horse loses 3% in a ridden
 *     Dressage show.
 *   - A conformation show: the active Excitable scores exactly what the plain horse
 *     scores, presented by identical Energetic grooms.
 *
 * Every ridden horse is Calm (Dressage and Eventing +5%, Racing 0%), health Good (0%),
 * stats 100 (base 100), no rider or tack, and luck is pinned to +1%. The recorded score
 * inputs carry the Excitable term on its own.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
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
const conformation70 = {
  head: 70,
  neck: 70,
  shoulders: 70,
  back: 70,
  legs: 70,
  hooves: 70,
  topline: 70,
  hindquarters: 70,
};
const noTraits = () => ({ positive: [], negative: [], hidden: [], dormant: [] });
const activeExcitable = () => ({ positive: [], negative: ['excitable'], hidden: [], dormant: [] });
const hiddenExcitable = () => ({ positive: [], negative: [], hidden: ['excitable'], dormant: [] });
const dormantExcitable = () => ({ positive: [], negative: [], hidden: [], dormant: ['excitable'] });
const excitableAndFragile = () => ({
  positive: [],
  negative: ['excitable', 'fragile'],
  hidden: [],
  dormant: [],
});

/** +1% luck for each entry, then distinct tie-break rolls. */
function rngSequence(entryCount) {
  const rolls = [...Array(entryCount).fill(0), 0.95, 0.75, 0.35, 0.15, 0.55, 0.45];
  let i = 0;
  return () => (i < rolls.length ? rolls[i++] : 0.5);
}

let owner;
const horseIds = [];
const showIds = [];
const groomIds = [];

async function makeHorse(label, epigeneticModifiers) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-p0jtz-${label}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: owner.id,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
      temperament: 'Calm',
      bondScore: 60,
      conformationScores: conformation70,
      epigeneticModifiers,
      ...stats100,
    },
    horseIds,
  );
}

async function makeShow(discipline, showType) {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-p0jtz-${uid()}`,
      discipline,
      showType,
      entryFee: 0,
      levelMin: 0,
      levelMax: 999,
      prize: 0,
      runDate: pastClose,
      status: 'open',
      openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      closeDate: pastClose,
    },
  });
  showIds.push(show.id);
  return show;
}

async function resultsOf(showId) {
  const rows = await prisma.competitionResult.findMany({
    where: { showId },
    select: { horseId: true, score: true, scoreInputs: true },
  });
  return new Map(rows.map(r => [r.horseId, r]));
}

/** A ridden-executor show (ridden or parade type), settled overnight. */
async function runShow(discipline, entrants, showType = 'ridden') {
  const show = await makeShow(discipline, showType);
  await prisma.showEntry.createMany({
    data: entrants.map(h => ({ showId: show.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
  });
  await executeClosedShows({ body: { showIds: [show.id] } }, null, {
    scoreRng: rngSequence(entrants.length),
    statGainRng: () => 0.999,
  });
  return resultsOf(show.id);
}

beforeAll(async () => {
  // Callbacks run in registration order: results, entries, shows, assignments, grooms,
  // horses, then the owner.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignment');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `p0jtz-${uid()}@test.local`,
      username: `p0jtz${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Excitable',
      lastName: 'Settlement',
      money: 0,
    },
  });
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('Excitable at overnight ridden settlement (Equoria-p0jtz)', () => {
  it('Dressage (listed): active Excitable -3%; hidden and dormant Excitable nothing', async () => {
    const plain = await makeHorse('dp', noTraits());
    const active = await makeHorse('da', activeExcitable());
    const hidden = await makeHorse('dh', hiddenExcitable());
    const dormant = await makeHorse('dd', dormantExcitable());
    const byHorse = await runShow('Dressage', [plain, active, hidden, dormant]);
    expect(Number(byHorse.get(plain.id).score)).toBe(106);
    expect(Number(byHorse.get(active.id).score)).toBe(103);
    expect(Number(byHorse.get(hidden.id).score)).toBe(106);
    expect(Number(byHorse.get(dormant.id).score)).toBe(106);
    const inputs = { luckPercent: 1, temperamentPercent: 5 };
    expect(byHorse.get(plain.id).scoreInputs).toMatchObject({ ...inputs, excitablePercent: 0 });
    expect(byHorse.get(active.id).scoreInputs).toMatchObject({ ...inputs, excitablePercent: -3 });
    expect(byHorse.get(hidden.id).scoreInputs).toMatchObject({ ...inputs, excitablePercent: 0 });
    expect(byHorse.get(dormant.id).scoreInputs).toMatchObject({ ...inputs, excitablePercent: 0 });
  }, 60000);

  it('Racing (not listed): an active Excitable scores what a plain horse scores', async () => {
    const plain = await makeHorse('rp', noTraits());
    const active = await makeHorse('ra', activeExcitable());
    const byHorse = await runShow('Racing', [plain, active]);
    expect(Number(byHorse.get(plain.id).score)).toBe(101);
    expect(Number(byHorse.get(active.id).score)).toBe(101);
    expect(byHorse.get(active.id).scoreInputs).toMatchObject({
      luckPercent: 1,
      temperamentPercent: 0,
      excitablePercent: 0,
    });
  }, 60000);

  it('Eventing (on both lists): Excitable -3% and Fragile -1% apply once each', async () => {
    const plain = await makeHorse('ep', noTraits());
    const both = await makeHorse('eb', excitableAndFragile());
    const byHorse = await runShow('Eventing', [plain, both]);
    expect(Number(byHorse.get(plain.id).score)).toBe(106);
    // 100 x (1 + (1 + 5 - 1 - 3) / 100)
    expect(Number(byHorse.get(both.id).score)).toBe(102);
    expect(byHorse.get(both.id).scoreInputs).toMatchObject({
      luckPercent: 1,
      temperamentPercent: 5,
      fragilePercent: -1,
      excitablePercent: -3,
    });
  }, 60000);

  it('settlement leaves the Excitable horses’ stats as they were', async () => {
    const rows = await prisma.horse.findMany({
      where: { id: { in: horseIds } },
      select: Object.fromEntries(Object.keys(stats100).map(k => [k, true])),
    });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toEqual(stats100);
    }
  });
});

describe('conformation and parade never use Excitable (Q-DESK-450)', () => {
  it('a parade-type show carrying the Dressage name records 0; the same horse loses 3% when ridden', async () => {
    const plain = await makeHorse('pp', noTraits());
    const active = await makeHorse('pa', activeExcitable());
    const parade = await runShow('Dressage', [plain, active], 'parade');
    expect(Number(parade.get(active.id).score)).toBe(Number(parade.get(plain.id).score));
    // Equoria-bb4i2: was a recorded 0 from the ridden scorer; a Parade now has its own scorer
    // with no trait term at all (Q-DESK-450, Q-DESK-549).
    expect(parade.get(active.id).scoreInputs).not.toHaveProperty('excitablePercent');
    expect(parade.get(plain.id).scoreInputs).not.toHaveProperty('excitablePercent');

    const ridden = await runShow('Dressage', [plain, active]);
    expect(ridden.get(active.id).scoreInputs).toMatchObject({ excitablePercent: -3 });
    expect(Number(ridden.get(active.id).score)).toBe(Number(ridden.get(plain.id).score) - 3);
  }, 60000);

  it('a conformation show scores an active Excitable exactly as a plain horse; ridden Dressage does not', async () => {
    const plain = await makeHorse('cp', noTraits());
    const active = await makeHorse('ca', activeExcitable());
    const show = await makeShow('conformation', 'conformation');
    for (const horse of [plain, active]) {
      const groom = await prisma.groom.create({
        data: {
          name: `TestFixture-p0jtz-groom-${uid()}`,
          personality: 'energetic',
          starLevel: 'rookie',
          userId: owner.id,
        },
      });
      groomIds.push(groom.id);
      await prisma.groomAssignment.create({
        data: { groomId: groom.id, foalId: horse.id, userId: owner.id, isActive: true },
      });
      await prisma.showEntry.create({
        data: { showId: show.id, horseId: horse.id, userId: owner.id, groomId: groom.id },
      });
    }
    // Each horse rolls luck at a conformation show since Equoria-k1p62.9 (owner
    // ruling Q-DESK-478; before, the score had no luck): pinned to +6% so only
    // Excitable could separate the two.
    const settled = await executeConformationShow(show.id, { rng: () => 0.5 });
    expect(settled).toHaveLength(2);
    const conformation = await resultsOf(show.id);
    expect(Number(conformation.get(active.id).score)).toBe(Number(conformation.get(plain.id).score));

    // The same two horses in a ridden Dressage show: only there does Excitable count.
    const ridden = await runShow('Dressage', [plain, active]);
    expect(Number(ridden.get(plain.id).score)).toBe(106);
    expect(Number(ridden.get(active.id).score)).toBe(103);
  }, 60000);
});
