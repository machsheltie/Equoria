/**
 * competitiveSettlement.integration.test.mjs (Equoria-8fvwf)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): an active Competitive horse scores +3% in a ridden
 * show only when the rider actually assigned to it has the canonical Competitive
 * personality. Through the real overnight executor, the real RiderAssignment lookup and the
 * real DB, one Show Jumping show:
 *
 *   horse                                             rider        luck aff  bidd comp  score
 *   competitiveRider   active Competitive             competitive   1    2    0    3    106
 *   plainRider         no trait                       competitive   1    2    0    0    103
 *   daringRider        active Competitive             daring        1    2    0    0    103
 *   methodicalRider    active Competitive             methodical    1    0    0    0    101
 *   intuitiveRider     active Competitive             intuitive     1    0    0    0    101
 *   noRider            active Competitive             none          1    0    0    0    101
 *   staffOnly          active Competitive, Competitive trainer and a groom named
 *                      Competitive, no rider          none          1    0    0    0    101
 *   hiddenCompetitive  hidden Competitive             competitive   1    2    0    0    103
 *   withBiddable       active Competitive + Biddable  competitive   1    2    3    3    109
 *   formerRider        active Competitive; an ended assignment to a Competitive rider,
 *                      an active one to a Methodical  methodical    1    0    0    0    101
 *
 * Show Jumping: a Competitive or Daring rider has a high affinity (+2%), Methodical and
 * Intuitive none, and the matrix marks Willing +1 (Biddable +3%). Every horse is Calm (0%
 * there), health Good (0%), stats 100 (base 100), no tack; every rider is a Rookie with 0
 * prestige and no hidden growth items; luck is pinned to +1%.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup of every row the test creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { temperamentMatrix, temperamentPercent } from '../rules/disciplineRules.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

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
  flexibility: 100,
  obedience: 100,
  focus: 100,
};
const traits = (positive, hidden = []) => ({ positive, negative: [], hidden, dormant: [] });

/**
 * +1% luck for each entry, then tie-break rolls that cycle through ten distinct luck
 * values, so any tied group of up to ten is ordered in one round.
 */
function rngSequence(entryCount) {
  let i = 0;
  return () => {
    i += 1;
    return i <= entryCount ? 0 : 0.95 - ((i - entryCount - 1) % 10) * 0.1;
  };
}

let owner;
const horseIds = [];
const riderIds = [];
const trainerIds = [];
const groomIds = [];
const showIds = [];
const horses = {};
let results;

async function makeHorse(label, epigeneticModifiers) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-8fvwf-${label}-${uid()}`,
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

async function makeRider(personality) {
  const rider = await prisma.rider.create({
    data: {
      userId: owner.id,
      firstName: 'TestFixture',
      lastName: `8fvwf-${personality}-${uid()}`,
      personality,
      starLevel: 'rookie',
      prestige: 0,
    },
  });
  riderIds.push(rider.id);
  // No hidden growth items (owner ruling q331), so no random rider points move the scores.
  await prisma.riderGrowthProfile.create({ data: { riderId: rider.id, items: [] } });
  return rider;
}

async function assignRider(horse, personality, { isActive = true } = {}) {
  const rider = await makeRider(personality);
  await prisma.riderAssignment.create({
    data: { riderId: rider.id, horseId: horse.id, userId: owner.id, isActive },
  });
  return rider;
}

beforeAll(async () => {
  // Callbacks run in registration order: results, entries, shows, staff assignments, staff,
  // horses, then the owner. Growth profiles cascade with their rider; XP events, monthly
  // totals and notifications cascade with their horse or user.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'riderAssignment');
  cleanup.add(
    () => prisma.trainerAssignment.deleteMany({ where: { trainerId: { in: trainerIds } } }),
    'trainerAssignment',
  );
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignment');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainer');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-8fvwf-${uid()}@test.local`,
      username: `tf8fvwf${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Competitive',
      lastName: 'Settlement',
      money: 0,
    },
  });

  await assignRider(await makeHorse('competitiveRider', traits(['competitive'])), 'competitive');
  await assignRider(await makeHorse('plainRider', traits([])), 'competitive');
  await assignRider(await makeHorse('daringRider', traits(['competitive'])), 'daring');
  await assignRider(await makeHorse('methodicalRider', traits(['competitive'])), 'methodical');
  await assignRider(await makeHorse('intuitiveRider', traits(['competitive'])), 'intuitive');
  await makeHorse('noRider', traits(['competitive']));

  const staffOnly = await makeHorse('staffOnly', traits(['competitive']));
  const trainer = await prisma.trainer.create({
    data: {
      userId: owner.id,
      firstName: 'Competitive',
      lastName: `TestFixture-8fvwf-${uid()}`,
      personality: 'competitive',
      skillLevel: 'novice',
      speciality: discipline,
      sessionRate: 0,
    },
  });
  trainerIds.push(trainer.id);
  await prisma.trainerAssignment.create({
    data: { trainerId: trainer.id, horseId: staffOnly.id, userId: owner.id },
  });
  // A groom's personality is one of four (grooms_personality_check); this one is named
  // Competitive so nothing can match it by name either.
  const groom = await prisma.groom.create({
    data: {
      name: `Competitive TestFixture-8fvwf-${uid()}`,
      speciality: 'general',
      personality: 'strict',
      skillLevel: 'novice',
      starLevel: 'rookie',
      userId: owner.id,
    },
  });
  groomIds.push(groom.id);
  await prisma.groomAssignment.create({
    data: { groomId: groom.id, foalId: staffOnly.id, userId: owner.id, isActive: true },
  });

  await assignRider(await makeHorse('hiddenCompetitive', traits([], ['competitive'])), 'competitive');
  await assignRider(await makeHorse('withBiddable', traits(['competitive', 'biddable'])), 'competitive');

  const formerRider = await makeHorse('formerRider', traits(['competitive']));
  await assignRider(formerRider, 'competitive', { isActive: false });
  await assignRider(formerRider, 'methodical');

  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-8fvwf-${uid()}`,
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
  const entrants = Object.values(horses);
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
  results = new Map(rows.map(r => [r.horseId, r]));
}, 120000);

afterAll(() => cleanup.run(), 60000);

const resultOf = label => results.get(horses[label].id);

describe('Competitive at overnight settlement (Equoria-8fvwf)', () => {
  it('the show is one where Calm is neutral and Willing is positive', () => {
    expect(temperamentPercent(discipline, 'Calm')).toBe(0);
    expect(temperamentMatrix[discipline].Willing).toBe(1);
    expect(results.size).toBe(Object.keys(horses).length);
  });

  it('a Competitive rider adds +3% on top of its own +2% affinity', () => {
    const r = resultOf('competitiveRider');
    expect(Number(r.score)).toBe(106);
    expect(r.scoreInputs).toMatchObject({ luckPercent: 1, riderPercent: 2, biddablePercent: 0, competitivePercent: 3 });
    const plain = resultOf('plainRider');
    expect(Number(plain.score)).toBe(103);
    expect(plain.scoreInputs).toMatchObject({ riderPercent: 2, competitivePercent: 0 });
  });

  it('Daring, Methodical and Intuitive riders give Competitive nothing', () => {
    expect(Number(resultOf('daringRider').score)).toBe(103);
    expect(resultOf('daringRider').scoreInputs).toMatchObject({ riderPercent: 2, competitivePercent: 0 });
    for (const label of ['methodicalRider', 'intuitiveRider']) {
      expect(Number(resultOf(label).score)).toBe(101);
      expect(resultOf(label).scoreInputs).toMatchObject({ riderPercent: 0, competitivePercent: 0 });
    }
  });

  it('no rider gives nothing, and a Competitive trainer or a groom named Competitive never counts', () => {
    const noRider = resultOf('noRider');
    const staffOnly = resultOf('staffOnly');
    expect(Number(noRider.score)).toBe(101);
    expect(Number(staffOnly.score)).toBe(101);
    expect(noRider.scoreInputs).toMatchObject({ riderPercent: 0, competitivePercent: 0 });
    expect(staffOnly.scoreInputs).toEqual(noRider.scoreInputs);
  });

  it('a hidden Competitive is inert and leaves no trace in the recorded inputs', () => {
    const hidden = resultOf('hiddenCompetitive');
    expect(Number(hidden.score)).toBe(103);
    // Same rider personality and stats as the horse with no trait: identical inputs.
    expect(hidden.scoreInputs).toEqual(resultOf('plainRider').scoreInputs);
  });

  it('Competitive, Biddable and the rider affinity each apply once', () => {
    const r = resultOf('withBiddable');
    expect(r.scoreInputs).toMatchObject({
      luckPercent: 1,
      riderPercent: 2,
      temperamentPercent: 0,
      biddablePercent: 3,
      competitivePercent: 3,
    });
    expect(Number(r.score)).toBe(109);
  });

  it("the rider is the horse's active assignment, not an ended one", () => {
    const r = resultOf('formerRider');
    expect(Number(r.score)).toBe(101);
    expect(r.scoreInputs).toMatchObject({ riderPercent: 0, competitivePercent: 0 });
  });

  it("settlement leaves the Competitive horses' stats as they were", async () => {
    const rows = await prisma.horse.findMany({
      where: { id: { in: horseIds } },
      select: Object.fromEntries(Object.keys(stats100).map(k => [k, true])),
    });
    for (const row of rows) {
      expect(row).toEqual(stats100);
    }
  });
});
