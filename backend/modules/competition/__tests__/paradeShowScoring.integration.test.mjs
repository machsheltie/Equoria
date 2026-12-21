/**
 * paradeShowScoring.integration.test.mjs (Equoria-bb4i2)
 *
 * A Parade is scored by its own formula (Presentation scoring design, section 3,
 * approved 2026-12-15), never by the ridden scorer:
 *
 *   base  = 0.40 x Presentation + 0.30 x movement + temperament (20/10/0)
 *           + 0.10 x conformation + decorations
 *   Presentation = groomed dates of the 7 before the run x 50/7 + rider stars x 10
 *   final = round(base x (1 + (health% + luck%) / 100))
 *
 * Owner rulings: 10-15 weights; Q-DESK-450 (no horse traits: no Heart luck floor,
 * no rider trait items); Q-DESK-463 (Parade temperament row); Q-DESK-549
 * (grooming + rider stars); Q-DESK-625 (riding tack adds nothing); Q-DESK-627
 * (run-night rider; none = 0 rider points); Q-DESK-482 (broken data is never
 * scored on an invented value). Decorations: store-bought 2.5 each (Q-DESK-519);
 * the P-14a launch gate is open since the five store decorations went on sale
 * (Equoria-6y89o, 2026-12-21).
 *
 * Every horse: gaits 70/69/70/69 (movement 69.5), conformation 72 in all eight
 * regions, health Very Good (+3%). Luck is pinned to +1% for every entry.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const discipline = 'Dressage';
const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions72 = Object.fromEntries(
  ['head', 'neck', 'shoulders', 'back', 'legs', 'hooves', 'topline', 'hindquarters'].map(r => [r, 72]),
);
const gaits = { walk: 70, trot: 69, canter: 70, gallop: 69, gaiting: null };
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
const traits = (positive = []) => ({ positive, negative: [], hidden: [], dormant: [] });

/** +1% luck for each entry, then distinct tie-break rolls. */
function rngSequence(entryCount) {
  let i = 0;
  return () => {
    i += 1;
    return i <= entryCount ? 0 : 0.95 - ((i - entryCount - 1) % 10) * 0.1;
  };
}

let owner;
let groom;
const horseIds = [];
const riderIds = [];
const groomIds = [];
const showIds = [];
const horses = {};
let results;

async function makeHorse(label, overrides = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-bb4i2-${label}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: owner.id,
      ...careForHealth('Very Good'),
      lastFedDate: new Date(),
      temperament: 'Calm',
      bondScore: 60,
      conformationScores: regions72,
      gaitScores: gaits,
      epigeneticModifiers: traits(),
      ...stats100,
      ...overrides,
    },
    horseIds,
  );
  horses[label] = horse;
  return horse;
}

async function assignRider(horse, starLevel, items = []) {
  const rider = await prisma.rider.create({
    data: {
      userId: owner.id,
      firstName: 'TestFixture',
      lastName: `bb4i2-${uid()}`,
      personality: 'competitive',
      starLevel,
      prestige: 0,
    },
  });
  riderIds.push(rider.id);
  await prisma.riderGrowthProfile.create({ data: { riderId: rider.id, items } });
  await prisma.riderAssignment.create({
    data: { riderId: rider.id, horseId: horse.id, userId: owner.id, isActive: true },
  });
  return rider;
}

/** "Groom horse" presses on the given days before today (1 = yesterday). */
async function groomOn(horse, daysAgo) {
  await prisma.groomInteraction.createMany({
    data: daysAgo.map(d => ({
      interactionType: 'dailyCare',
      duration: 30,
      foalId: horse.id,
      groomId: groom.id,
      timestamp: noonOf(today - d),
    })),
  });
}

/** A due show: closed at noon yesterday, so its scheduled run is today's date. */
async function runShow(showType, entrants) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-bb4i2-${showType}-${uid()}`,
      discipline,
      showType,
      entryFee: 0,
      levelMin: 0,
      levelMax: 999,
      prize: 0,
      runDate: noonOf(today - 1),
      status: 'open',
      openDate: noonOf(today - 8),
      closeDate: noonOf(today - 1),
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
    select: { horseId: true, score: true, placement: true, scoreInputs: true },
  });
  return { show, results: new Map(rows.map(r => [r.horseId, r])) };
}

beforeAll(async () => {
  // Callbacks run in registration order.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomInteraction');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'riderAssignment');
  cleanup.add(
    () => prisma.riderGrowthProfile.deleteMany({ where: { riderId: { in: riderIds } } }),
    'riderGrowthProfile',
  );
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-bb4i2-${uid()}@test.local`,
      username: `tfbb4i2${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Scorer',
      money: 0,
    },
  });
  groom = await prisma.groom.create({
    data: { name: `TestFixture-bb4i2-groom-${uid()}`, personality: 'gentle', userId: owner.id },
  });
  groomIds.push(groom.id);

  // Worked example 3.6 with only its two store decorations (no Rare item, no
  // Glitter Spray): 6 of 7 dates groomed, a 3-star rider, Calm, Show Ribbon and
  // Floral Browband at 2.5 each. Old contract (Equoria-dqnz1): the two scored 0
  // behind the shut launch gate. New (Equoria-6y89o, Q-DESK-486/519): they add 5.
  await makeHorse('example', { tack: { decorations: ['show-ribbon', 'floral-browband'] } });
  await assignRider(horses.example, 'intermediate');
  await groomOn(horses.example, [2, 3, 4, 5, 6, 7]);

  // The same horse (its two decorations included), plus everything only a ridden
  // show reads: an active Heart, Dressage saddle and bridle, trained Dressage
  // value, and a rider whose hidden items match the discipline and the Heart trait.
  await makeHorse('ridden', {
    epigeneticModifiers: traits(['heart']),
    tack: { saddle: 'dressage-saddle', bridle: 'double-bridle', decorations: ['show-ribbon', 'floral-browband'] },
    disciplineScores: { Dressage: 100 },
  });
  await assignRider(horses.ridden, 'intermediate', [
    { kind: 'discipline', value: discipline, sign: 'positive', revealed: false },
    { kind: 'trait', value: 'heart', sign: 'positive', revealed: false },
  ]);
  await groomOn(horses.ridden, [2, 3, 4, 5, 6, 7]);

  // No rider assigned on run night, groomed all 7 dates (plus one outside the window).
  await makeHorse('noRider');
  await groomOn(horses.noRider, [1, 2, 3, 4, 5, 6, 7, 8]);

  // Lazy (the 0 row: 10 points), a 5-star rider, never groomed.
  await makeHorse('lazy', { temperament: 'Lazy' });
  await assignRider(horses.lazy, 'expert');

  ({ results } = await runShow('parade', [horses.example, horses.ridden, horses.noRider, horses.lazy]));
}, 120000);

afterAll(() => cleanup.run(), 60000);

describe('the Parade scorer (Equoria-bb4i2)', () => {
  // 0.40 x (300/7 + 30) + 0.30 x 69.5 + 20 + 0.10 x 72 = 77.192857, plus 2 x 2.5
  // decorations = 82.192857; x (1 + (3 + 1)/100) = 85.4806, rounded 85.
  it('scores worked example 3.6 with two store decorations: base 82.19, +4%, final 85', () => {
    const row = results.get(horses.example.id);
    expect(row.scoreInputs).toMatchObject({
      version: 'paradeShow-bb4i2-v1',
      showType: 'parade',
      groomedDays: 6,
      riderStars: 3,
      riderPoints: 30,
      movement: 69.5,
      conformation: 72,
      temperamentPoints: 20,
      healthPercent: 3,
      luckPercent: 1,
      decorations: { gateOpen: true, worn: ['show-ribbon', 'floral-browband'], points: 5 },
    });
    expect(row.scoreInputs.groomingPoints).toBeCloseTo(300 / 7, 6);
    expect(row.scoreInputs.base).toBeCloseTo(82.192857, 5);
    expect(Number(row.score)).toBe(85);
  });

  it('gives no Heart floor, riding tack, training points or rider items: the same 85', () => {
    const example = results.get(horses.example.id);
    const ridden = results.get(horses.ridden.id);
    expect(Number(ridden.score)).toBe(85);
    expect(ridden.scoreInputs.luckPercent).toBe(1);
    expect(ridden.scoreInputs.base).toBe(example.scoreInputs.base);
    for (const rideOnly of [
      'tackPoints',
      'trainingPoints',
      'riderItemPoints',
      'riderPercent',
      'temperamentPercent',
      'rolledLuckPercent',
    ]) {
      expect(ridden.scoreInputs).not.toHaveProperty(rideOnly);
    }
  });

  it('with no rider on run night the rider half is 0 and only the window counts: final 71', () => {
    const row = results.get(horses.noRider.id);
    expect(row.scoreInputs).toMatchObject({
      riderId: null,
      riderStars: 0,
      riderPoints: 0,
      groomedDays: 7,
      groomingPoints: 50,
      presentation: 50,
    });
    expect(row.scoreInputs.base).toBeCloseTo(68.05, 6);
    expect(Number(row.score)).toBe(71);
  });

  it('pays the Parade temperament row (Lazy 10) and a 5-star rider 50: final 60', () => {
    const row = results.get(horses.lazy.id);
    expect(row.scoreInputs).toMatchObject({
      temperamentPoints: 10,
      riderStars: 5,
      riderPoints: 50,
      groomedDays: 0,
      groomingPoints: 0,
    });
    expect(row.scoreInputs.base).toBeCloseTo(58.05, 6);
    expect(Number(row.score)).toBe(60);
  });

  it('records the run-night rider and places every horse once', () => {
    const example = results.get(horses.example.id);
    expect(example.scoreInputs.riderId).toEqual(expect.any(Number));
    expect(riderIds).toContain(example.scoreInputs.riderId);
    const placements = [...results.values()].map(r => r.placement).sort();
    expect(placements).toEqual([1, 2, 3, 4]);
    expect(results.get(horses.noRider.id).placement).toBe(3);
    expect(results.get(horses.lazy.id).placement).toBe(4);
  });

  it('never scores a horse whose gaits are broken (Q-DESK-482): the Parade is held, not published', async () => {
    const brokenGaits = await makeHorse('brokenGaits', {
      gaitScores: { walk: 70, trot: 69, canter: null, gallop: 69, gaiting: null },
    });
    // Equoria-h80q4: the run holds the class (it no longer fails and counts toward quarantine);
    // the repair and withdrawal paths are in paradeBrokenDataHold.integration.test.mjs.
    await runShow('parade', [horses.lazy, brokenGaits]);
    const showId = showIds[showIds.length - 1];
    expect(await prisma.competitionResult.count({ where: { showId } })).toBe(0);
    const after = await prisma.show.findUnique({
      where: { id: showId },
      select: { status: true, executionAttempts: true, stagedOrdering: true },
    });
    expect(after.status).toBe('closed');
    expect(after.executionAttempts).toBe(0);
    expect(after.stagedOrdering.kind).toBe('paradeHold');
  }, 60000);
});
