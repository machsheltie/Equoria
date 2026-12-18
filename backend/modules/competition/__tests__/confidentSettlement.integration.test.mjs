/**
 * confidentSettlement.integration.test.mjs (Equoria-dmuf0)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A): Confident "cancels the Nervous show penalty". Through
 * the real overnight executor and the real DB:
 *
 *   - Dressage (Nervous -5, Calm +5), ridden: a plain Nervous horse, a Nervous horse with an
 *     active Confident, a hidden Confident and a dormant Confident, and a Calm horse with and
 *     without an active Confident.
 *   - The same discipline as a parade row: a Nervous horse with an active Confident keeps the
 *     -5, since parade never uses a horse's normal traits (Q-DESK-450).
 *
 * Every horse has health Good (0%), stats 100 (base 100), no rider or tack, and luck is pinned
 * to +1%. Ridden: Nervous 96, Nervous + Confident 101, hidden / dormant 96, Calm 106 both.
 * The stored temperament stays Nervous and Confident stays in the horse's trait column.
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
const activeConfident = { positive: ['confident'], negative: [], hidden: [], dormant: [] };
const hiddenConfident = { positive: [], negative: [], hidden: ['confident'], dormant: [] };
const dormantConfident = { positive: [], negative: [], hidden: [], dormant: ['confident'] };

/** +1% luck for each entry, then distinct tie-break rolls. */
function rngSequence(entryCount) {
  const rolls = [...Array(entryCount).fill(0), 0.95, 0.75, 0.35, 0.15, 0.55, 0.05];
  let i = 0;
  return () => (i < rolls.length ? rolls[i++] : 0.5);
}

let owner;
const horseIds = [];
const showIds = [];
const horses = {};

async function makeHorse(label, temperament, epigeneticModifiers) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-dmuf0-${label}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: owner.id,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
      temperament,
      epigeneticModifiers,
      ...stats100,
    },
    horseIds,
  );
}

async function runShow(discipline, entrants, showType = 'ridden') {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-dmuf0-${showType}-${uid()}`,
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
      email: `dmuf0-${uid()}@test.local`,
      username: `dmuf0${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Confident',
      lastName: 'Settlement',
      money: 0,
    },
  });
  horses.nervousPlain = await makeHorse('np', 'Nervous', plainTraits);
  horses.nervousActive = await makeHorse('na', 'Nervous', activeConfident);
  horses.nervousHidden = await makeHorse('nh', 'Nervous', hiddenConfident);
  horses.nervousDormant = await makeHorse('nd', 'Nervous', dormantConfident);
  horses.calmPlain = await makeHorse('cp', 'Calm', plainTraits);
  horses.calmActive = await makeHorse('ca', 'Calm', activeConfident);
  horses.paradeNervousPlain = await makeHorse('pp', 'Nervous', plainTraits);
  horses.paradeNervousActive = await makeHorse('pa', 'Nervous', activeConfident);
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('Confident at overnight settlement (Equoria-dmuf0)', () => {
  it('Dressage marks Nervous negative and Calm positive in the live matrix', () => {
    expect(temperamentMatrix.Dressage.Nervous).toBe(-1);
    expect(temperamentMatrix.Dressage.Calm).toBe(1);
  });

  it('ridden Dressage: active Confident turns the Nervous -5 into 0; hidden and dormant do nothing; Calm is unchanged', async () => {
    const byHorse = await runShow('Dressage', [
      horses.nervousPlain,
      horses.nervousActive,
      horses.nervousHidden,
      horses.nervousDormant,
      horses.calmPlain,
      horses.calmActive,
    ]);
    const row = h => byHorse.get(h.id);

    expect(Number(row(horses.nervousPlain).score)).toBe(96);
    expect(row(horses.nervousPlain).scoreInputs).toMatchObject({
      luckPercent: 1,
      temperamentPercent: -5,
      matrixTemperamentPercent: -5,
    });

    expect(Number(row(horses.nervousActive).score)).toBe(101);
    expect(row(horses.nervousActive).scoreInputs).toMatchObject({
      luckPercent: 1,
      temperamentPercent: 0,
      matrixTemperamentPercent: -5,
    });

    for (const inert of [horses.nervousHidden, horses.nervousDormant]) {
      expect(Number(row(inert).score)).toBe(96);
      expect(row(inert).scoreInputs).toMatchObject({ temperamentPercent: -5, matrixTemperamentPercent: -5 });
    }

    for (const calm of [horses.calmPlain, horses.calmActive]) {
      expect(Number(row(calm).score)).toBe(106);
      expect(row(calm).scoreInputs).toMatchObject({ temperamentPercent: 5, matrixTemperamentPercent: 5 });
    }
    // No other term carries a Confident bonus: the two Calm rows record the same inputs.
    expect(row(horses.calmActive).scoreInputs).toEqual(row(horses.calmPlain).scoreInputs);
  }, 60000);

  it('a parade row keeps the Nervous -5 with an active Confident (Q-DESK-450)', async () => {
    const byHorse = await runShow('Dressage', [horses.paradeNervousPlain, horses.paradeNervousActive], 'parade');
    const plain = byHorse.get(horses.paradeNervousPlain.id);
    const confident = byHorse.get(horses.paradeNervousActive.id);
    // Equoria-bb4i2: was the ridden matrix's -5 recorded on the Parade; a Parade now has its own
    // scorer and temperament row (Q-DESK-463: Nervous = 0 of 20), with no ridden matrix term.
    expect(confident.scoreInputs).toMatchObject({ temperamentPoints: 0 });
    expect(confident.scoreInputs).not.toHaveProperty('temperamentPercent');
    expect(Number(confident.score)).toBe(Number(plain.score));
  }, 60000);

  it('settlement leaves the stored temperament Nervous and Confident in the trait column', async () => {
    const stored = await prisma.horse.findUnique({
      where: { id: horses.nervousActive.id },
      select: { temperament: true, epigeneticModifiers: true },
    });
    expect(stored.temperament).toBe('Nervous');
    expect(stored.epigeneticModifiers).toMatchObject({ positive: ['confident'] });
  });
});
