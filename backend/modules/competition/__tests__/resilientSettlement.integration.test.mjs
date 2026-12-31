/**
 * resilientSettlement.integration.test.mjs (Equoria-2014i)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): Resilient "cancels
 * one bad-trait effect". Through the real overnight executor and the real DB:
 *
 *   - Eventing, ridden (Fragile -1% and Excitable -3% both apply): a plain horse, a horse with
 *     both penalties, the same with an active Resilient (Excitable's -3 is cancelled, Fragile's
 *     -1 stays), Fragile alone with Resilient (cancelled), Resilient alone (no bonus), and a
 *     hidden and a dormant Resilient (inert).
 *   - Show Jumping, ridden (only Fragile applies): Fragile and Excitable with Resilient cancels
 *     Fragile, the one penalty that applies there.
 *   - Eventing as a parade row: nothing to cancel (Q-DESK-450).
 *   - The cancelled trait stays carried, visible and inheritable: after settlement the mare's
 *     trait column is unchanged, and her foal (the real foaling service, every trait roll
 *     passed) is born with Excitable active.
 *
 * Every horse is Steady (0% in Eventing and Show Jumping), health Good (0%), stats 100 (base
 * 100), no rider or tack, and luck is pinned to +1%.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createFoalFromPregnancy } from '../../horses/index.mjs';
import { temperamentMatrix } from '../rules/disciplineRules.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const dayMs = 24 * 60 * 60 * 1000;
const stats100 = {
  speed: 100,
  stamina: 100,
  agility: 100,
  balance: 100,
  precision: 100,
  intelligence: 100,
  strength: 100,
  flexibility: 100,
  obedience: 100,
  focus: 100,
};
const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const bothPenalties = { negative: ['fragile', 'excitable'] };

/** +1% luck for each entry, then distinct tie-break rolls. */
function rngSequence(entryCount) {
  const rolls = [...Array(entryCount).fill(0), 0.95, 0.75, 0.35, 0.15, 0.55, 0.05, 0.85, 0.25, 0.65];
  let i = 0;
  return () => (i < rolls.length ? rolls[i++] : 0.5);
}

let owner;
const horseIds = [];
const showIds = [];
const horses = {};

async function makeHorse(label, epigeneticModifiers, extra = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-2014i-${label}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: owner.id,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
      temperament: 'Steady',
      epigeneticModifiers,
      ...stats100,
      ...extra,
    },
    horseIds,
  );
}

async function runShow(discipline, entrants, showType = 'ridden') {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-2014i-${showType}-${uid()}`,
      discipline,
      showType,
      entryFee: 0,
      levelMin: 0,
      levelMax: 999,
      prize: 0,
      runDate: pastClose,
      status: 'open',
      openDate: new Date(Date.now() - 8 * dayMs),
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
  // Callbacks run in registration order: results, entries, shows, foals, horses, then the owner.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: owner.id } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { damId: { in: horseIds } } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `r2014i-${uid()}@test.local`,
      username: `r2014i${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Resilient',
      lastName: 'Settlement',
      money: 0,
    },
  });
  horses.plain = await makeHorse('plain', traits());
  horses.both = await makeHorse('both', traits(bothPenalties));
  horses.bothResilient = await makeHorse('bothRes', traits({ positive: ['resilient'], ...bothPenalties }));
  horses.fragileResilient = await makeHorse('fragRes', traits({ positive: ['resilient'], negative: ['fragile'] }));
  horses.resilientOnly = await makeHorse('resOnly', traits({ positive: ['resilient'] }));
  horses.hiddenResilient = await makeHorse('resHidden', traits({ ...bothPenalties, hidden: ['resilient'] }));
  horses.dormantResilient = await makeHorse('resDormant', traits({ ...bothPenalties, dormant: ['resilient'] }));
  horses.jumpingResilient = await makeHorse('jumpRes', traits({ positive: ['resilient'], ...bothPenalties }));
  horses.jumpingControl = await makeHorse('jumpCtl', traits(bothPenalties));
  horses.paradeResilient = await makeHorse('paradeRes', traits({ positive: ['resilient'], ...bothPenalties }));
  horses.paradeControl = await makeHorse('paradeCtl', traits(bothPenalties));
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('Resilient at overnight settlement (Equoria-2014i)', () => {
  it('Steady is 0 in Eventing and Show Jumping in the live matrix', () => {
    expect(temperamentMatrix.Eventing.Steady).toBe(0);
    expect(temperamentMatrix['Show Jumping'].Steady).toBe(0);
  });

  it('ridden Eventing: Resilient cancels the larger penalty only; hidden and dormant do nothing; no bonus alone', async () => {
    const byHorse = await runShow('Eventing', [
      horses.plain,
      horses.both,
      horses.bothResilient,
      horses.fragileResilient,
      horses.resilientOnly,
      horses.hiddenResilient,
      horses.dormantResilient,
    ]);
    const row = h => byHorse.get(h.id);

    expect(Number(row(horses.plain).score)).toBe(101);
    expect(row(horses.plain).scoreInputs).toMatchObject({ resilientCancelled: null });

    expect(Number(row(horses.both).score)).toBe(97);
    expect(row(horses.both).scoreInputs).toMatchObject({
      fragilePercent: -1,
      excitablePercent: -3,
      resilientCancelled: null,
    });

    // 1 - 1 + 0: Excitable's -3 is cancelled, Fragile's -1 stays.
    expect(Number(row(horses.bothResilient).score)).toBe(100);
    expect(row(horses.bothResilient).scoreInputs).toMatchObject({
      fragilePercent: -1,
      excitablePercent: 0,
      resilientCancelled: { trait: 'excitable', percent: -3 },
    });

    expect(Number(row(horses.fragileResilient).score)).toBe(101);
    expect(row(horses.fragileResilient).scoreInputs).toMatchObject({
      fragilePercent: 0,
      resilientCancelled: { trait: 'fragile', percent: -1 },
    });

    // No universal bonus: Resilient alone records exactly what the plain horse records.
    expect(Number(row(horses.resilientOnly).score)).toBe(101);
    expect(row(horses.resilientOnly).scoreInputs).toEqual(row(horses.plain).scoreInputs);

    for (const inert of [horses.hiddenResilient, horses.dormantResilient]) {
      expect(Number(row(inert).score)).toBe(97);
      expect(row(inert).scoreInputs).toMatchObject({
        fragilePercent: -1,
        excitablePercent: -3,
        resilientCancelled: null,
      });
    }
  }, 60000);

  it('ridden Show Jumping: only Fragile applies there, so Fragile is the one cancelled', async () => {
    const byHorse = await runShow('Show Jumping', [horses.jumpingResilient, horses.jumpingControl]);
    const resilient = byHorse.get(horses.jumpingResilient.id);
    const control = byHorse.get(horses.jumpingControl.id);
    expect(Number(control.score)).toBe(100);
    expect(control.scoreInputs).toMatchObject({ fragilePercent: -1, excitablePercent: 0, resilientCancelled: null });
    expect(Number(resilient.score)).toBe(101);
    expect(resilient.scoreInputs).toMatchObject({
      fragilePercent: 0,
      excitablePercent: 0,
      resilientCancelled: { trait: 'fragile', percent: -1 },
    });
  }, 60000);

  it('a parade row has no trait penalties, so Resilient has nothing to cancel (Q-DESK-450)', async () => {
    const byHorse = await runShow('Eventing', [horses.paradeResilient, horses.paradeControl], 'parade');
    const resilient = byHorse.get(horses.paradeResilient.id);
    const control = byHorse.get(horses.paradeControl.id);
    // Equoria-bb4i2: was recorded 0s from the ridden scorer; a Parade now has its own scorer
    // with no trait penalty or Resilient term at all (Q-DESK-450, Q-DESK-549).
    for (const term of ['fragilePercent', 'excitablePercent', 'resilientCancelled']) {
      expect(resilient.scoreInputs).not.toHaveProperty(term);
    }
    expect(Number(resilient.score)).toBe(Number(control.score));
  }, 60000);

  it('the cancelled trait stays carried and visible, and her foal inherits it active', async () => {
    const stored = await prisma.horse.findUnique({
      where: { id: horses.bothResilient.id },
      select: { epigeneticModifiers: true },
    });
    expect(stored.epigeneticModifiers).toEqual(traits({ positive: ['resilient'], ...bothPenalties }));

    // Make the same mare in foal and foal her through the real service, passing every trait roll.
    const sire = await makeHorse('sire', traits(), { sex: 'Stallion', breedId: horses.bothResilient.breedId });
    await prisma.horse.update({
      where: { id: horses.bothResilient.id },
      data: {
        inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: {},
      },
    });
    const { foal } = await createFoalFromPregnancy({
      damId: horses.bothResilient.id,
      options: { traitRng: () => 0 },
    });
    const born = await prisma.horse.findUnique({
      where: { id: foal.id },
      select: { damId: true, epigeneticModifiers: true },
    });
    expect(born.damId).toBe(horses.bothResilient.id);
    expect(born.epigeneticModifiers.negative).toContain('excitable');
    expect(born.epigeneticModifiers.hidden ?? []).not.toContain('excitable');
  }, 60000);
});
// throwaway: run by name for Equoria-lvdh1
