/**
 * skittishSettlement.integration.test.mjs (Equoria-y1tql)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): Skittish has a 20%
 * chance of -5% in every show entry (ridden shows here; Conformation and Parade are
 * Equoria-eoa84). Through the real overnight executor, the real RiderAssignment lookup and the
 * real DB, two Show Jumping shows. Every entry's luck roll is 0 (+1%); each active Skittish
 * entry's startle roll is 0.1999 in the first show and 0.2 in the second:
 *
 *   show       horse            traits                       rider    luck rider  fear skit  score
 *   startles   startled         active Skittish              none      1    0     0   -5     96
 *   startles   startledDaring   active Skittish              daring    1    2     0   -5     98
 *   startles   plain            none                         none      1    0     0    0    101
 *   startles   hiddenSkittish   hidden Skittish              none      1    0     0    0    101
 *   startles   dormantSkittish  dormant Skittish             none      1    0     0    0    101
 *   startles   withResilient    active Skittish + Resilient  none      1    0     0    0    101
 *   startles   withFearful      active Skittish + Fearful    daring    1    2    -3   -5     95
 *   calm       calmSkittish     active Skittish              none      1    0     0    0    101
 *
 * Retry stability: a third show's settlement crashes right after its claim, which persisted
 * the scored ranking (startle roll 0.1, so -5). The real reaper releases it and re-drives it
 * through the real executor with Math.random; the paid entry keeps exactly the staged result.
 *
 * Every horse is Calm (0% in Show Jumping), health Good (0%), stats 100 (base 100), no tack;
 * every rider is a Rookie with 0 prestige and no hidden growth items.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup of every row the test creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { scoreOrdering, scoringHorseSelect } from '../shows/showOrdering.mjs';
import { temperamentPercent } from '../rules/disciplineRules.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { reapStaleExecutingShows, staleClaimThresholdMs } from '../../../services/jobs/impl/showExecutionReaper.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const discipline = 'Show Jumping';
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
const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const skittish = () => traits({ negative: ['skittish'] });

/**
 * +1% luck for each of `entryCount` entries, then `startle` for each of `startleCount`
 * startle rolls, then tie-break rolls that cycle through ten distinct values.
 */
function rngSequence(entryCount, startleCount, startle) {
  let i = 0;
  return () => {
    i += 1;
    if (i <= entryCount) {
      return 0;
    }
    if (i <= entryCount + startleCount) {
      return startle;
    }
    return 0.95 - ((i - entryCount - startleCount - 1) % 10) * 0.1;
  };
}

let owner;
const horseIds = [];
const riderIds = [];
const showIds = [];
const horses = {};
let results;

async function makeHorse(label, epigeneticModifiers) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-y1tql-${label}-${uid()}`,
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
  horses[label] = horse;
  return horse;
}

async function assignRider(horse, personality) {
  const rider = await prisma.rider.create({
    data: {
      userId: owner.id,
      firstName: 'TestFixture',
      lastName: `y1tql-${personality}-${uid()}`,
      personality,
      starLevel: 'rookie',
      prestige: 0,
    },
  });
  riderIds.push(rider.id);
  // No hidden growth items (owner ruling q331), so no random rider points move the scores.
  await prisma.riderGrowthProfile.create({ data: { riderId: rider.id, items: [] } });
  await prisma.riderAssignment.create({
    data: { riderId: rider.id, horseId: horse.id, userId: owner.id, isActive: true },
  });
}

async function makeShow(entrants) {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-y1tql-${uid()}`,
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
  return show;
}

async function settle(show, entrants, startleCount, startle) {
  await executeClosedShows({ body: { showIds: [show.id] } }, null, {
    scoreRng: rngSequence(entrants.length, startleCount, startle),
    statGainRng: () => 0.999,
  });
}

beforeAll(async () => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'riderAssignment');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-y1tql-${uid()}@test.local`,
      username: `tfy1tql${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Skittish',
      lastName: 'Settlement',
      money: 0,
    },
  });

  const startles = [
    await makeHorse('startled', skittish()),
    await makeHorse('startledDaring', skittish()),
    await makeHorse('plain', traits()),
    await makeHorse('hiddenSkittish', traits({ hidden: ['skittish'] })),
    await makeHorse('dormantSkittish', traits({ dormant: ['skittish'] })),
    await makeHorse('withResilient', traits({ positive: ['resilient'], negative: ['skittish'] })),
    await makeHorse('withFearful', traits({ negative: ['fearful', 'skittish'] })),
  ];
  await assignRider(horses.startledDaring, 'daring');
  await assignRider(horses.withFearful, 'daring');
  const calm = [await makeHorse('calmSkittish', skittish())];

  const startleShow = await makeShow(startles);
  // Four active Skittish entries draw a startle roll; hidden and dormant draw none.
  await settle(startleShow, startles, 4, 0.1999);
  const calmShow = await makeShow(calm);
  await settle(calmShow, calm, 1, 0.2);

  const rows = await prisma.competitionResult.findMany({
    where: { showId: { in: [startleShow.id, calmShow.id] } },
    select: { horseId: true, score: true, scoreInputs: true },
  });
  results = new Map(rows.map(r => [r.horseId, r]));
}, 120000);

afterAll(() => cleanup.run(), 60000);

const resultOf = label => results.get(horses[label].id);

describe('Skittish at overnight settlement (Equoria-y1tql)', () => {
  it('the show is one where Calm is neutral, and every entry settled', () => {
    expect(temperamentPercent(discipline, 'Calm')).toBe(0);
    expect(results.size).toBe(8);
  });

  it('a startle roll below 0.20 costs -5%, with or without a rider', () => {
    expect(Number(resultOf('startled').score)).toBe(96);
    expect(resultOf('startled').scoreInputs).toMatchObject({
      luckPercent: 1,
      riderPercent: 0,
      skittishPercent: -5,
      resilientCancelled: null,
    });
    expect(Number(resultOf('startledDaring').score)).toBe(98);
    expect(resultOf('startledDaring').scoreInputs).toMatchObject({ riderPercent: 2, skittishPercent: -5 });
  });

  it('a startle roll of exactly 0.20 costs nothing', () => {
    expect(Number(resultOf('calmSkittish').score)).toBe(101);
    expect(resultOf('calmSkittish').scoreInputs).toMatchObject({ luckPercent: 1, skittishPercent: 0 });
  });

  it('a hidden or dormant Skittish is inert and leaves no trace in the recorded inputs', () => {
    expect(Number(resultOf('plain').score)).toBe(101);
    for (const label of ['hiddenSkittish', 'dormantSkittish']) {
      expect(Number(resultOf(label).score)).toBe(101);
      expect(resultOf(label).scoreInputs).toEqual(resultOf('plain').scoreInputs);
    }
  });

  it('an active Resilient cancels the startle', () => {
    expect(Number(resultOf('withResilient').score)).toBe(101);
    expect(resultOf('withResilient').scoreInputs).toMatchObject({
      skittishPercent: 0,
      resilientCancelled: { trait: 'skittish', percent: -5 },
    });
  });

  it('beside an active Fearful with a Daring rider, each carries its own term', () => {
    expect(Number(resultOf('withFearful').score)).toBe(95);
    expect(resultOf('withFearful').scoreInputs).toMatchObject({
      riderPercent: 2,
      fearfulPercent: -3,
      skittishPercent: -5,
    });
  });

  it('settlement leaves every trait column and stat as it was', async () => {
    const rows = await prisma.horse.findMany({
      where: { id: { in: Object.values(horses).map(h => h.id) } },
      select: { id: true, epigeneticModifiers: true, ...Object.fromEntries(Object.keys(stats100).map(k => [k, true])) },
    });
    for (const { id, epigeneticModifiers, ...stats } of rows) {
      expect(stats).toEqual(stats100);
      const label = Object.keys(horses).find(l => horses[l].id === id);
      expect(epigeneticModifiers).toEqual(horses[label].epigeneticModifiers);
    }
  });
});

describe("a retry or re-drive keeps the entry's startle result (Equoria-y1tql)", () => {
  it('a crashed claim re-driven by the reaper pays exactly the staged result', async () => {
    const entrants = [await makeHorse('retryStartled', skittish()), await makeHorse('retryPlain', traits())];
    const show = await makeShow(entrants);
    const loaded = await prisma.show.findUnique({
      where: { id: show.id },
      include: { entries: { include: { horse: { select: scoringHorseSelect } } } },
    });
    // The first attempt scores exactly as the claim does (luck +1 each, startle roll 0.1) ...
    const staged = await scoreOrdering(loaded, loaded.entries, rngSequence(2, 1, 0.1), new Date());
    const stagedStartled = staged.find(s => s.horseId === horses.retryStartled.id);
    expect(stagedStartled.scoreInputs).toMatchObject({ luckPercent: 1, skittishPercent: -5 });
    expect(stagedStartled.score).toBe(96);
    // ... and crashes right after the claim, which persisted that ranking in one statement.
    await prisma.show.update({
      where: { id: show.id },
      data: {
        status: 'executing',
        claimedAt: new Date(Date.now() - staleClaimThresholdMs - 60 * 60 * 1000),
        stagedOrdering: JSON.parse(JSON.stringify(staged)),
      },
    });

    // The real reaper releases and re-drives it through the real executor (Math.random rolls).
    const summary = await reapStaleExecutingShows({ showIds: [show.id] });
    expect(summary.recoveredCount).toBe(1);

    const rows = await prisma.competitionResult.findMany({
      where: { showId: show.id },
      select: { horseId: true, score: true, placement: true, scoreInputs: true },
    });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const stagedRow = staged.find(s => s.horseId === row.horseId);
      expect(Number(row.score)).toBe(stagedRow.score);
      expect(row.placement).toBe(stagedRow.placement);
      expect(row.scoreInputs).toEqual(JSON.parse(JSON.stringify(stagedRow.scoreInputs)));
    }
    const paid = rows.find(r => r.horseId === horses.retryStartled.id);
    expect(paid.scoreInputs.skittishPercent).toBe(-5);
    expect(Number(paid.score)).toBe(96);
  }, 90000);
});
