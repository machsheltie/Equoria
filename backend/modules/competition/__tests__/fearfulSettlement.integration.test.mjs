/**
 * fearfulSettlement.integration.test.mjs (Equoria-04snf)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): an active Fearful
 * horse scores -3% in a ridden show with a Daring or Competitive rider; an Intuitive rider
 * overcomes it and a Methodical rider is neutral. Through the real overnight executor, the
 * real RiderAssignment lookup and the real DB, one Show Jumping show:
 *
 *   horse              traits                        rider         luck  rider fear  score
 *   daringRider        active Fearful                daring         1     2    -3    100
 *   competitiveRider   active Fearful                competitive    1     2    -3    100
 *   intuitiveRider     active Fearful                intuitive      1     0     0    101
 *   methodicalRider    active Fearful                methodical     1     0     0    101
 *   noRider            active Fearful                none           1     0     0    101
 *   plainDaring        no trait                      daring         1     2     0    103
 *   hiddenFearful      hidden Fearful                daring         1     2     0    103
 *   dormantFearful     dormant Fearful               daring         1     2     0    103
 *   withResilient      active Fearful + Resilient    daring         1     2     0    103
 *   formerRider        active Fearful; an ended assignment to a Daring rider,
 *                      an active one to an Intuitive  intuitive      1     0     0    101
 *
 * Show Jumping: a Daring or Competitive rider has a high affinity (+2%), Methodical and
 * Intuitive none. Every horse is Calm (0% there), health Good (0%), stats 100 (base 100), no
 * tack; every rider is a Rookie with 0 prestige and no hidden growth items; luck is +1%.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup of every row the test creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { temperamentPercent } from '../rules/disciplineRules.mjs';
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
const fearful = () => traits({ negative: ['fearful'] });

/** +1% luck for each entry, then tie-break rolls that cycle through ten distinct values. */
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
const showIds = [];
const horses = {};
let results;

async function makeHorse(label, epigeneticModifiers) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-04snf-${label}-${uid()}`,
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

async function assignRider(horse, personality, { isActive = true } = {}) {
  const rider = await prisma.rider.create({
    data: {
      userId: owner.id,
      firstName: 'TestFixture',
      lastName: `04snf-${personality}-${uid()}`,
      personality,
      starLevel: 'rookie',
      prestige: 0,
    },
  });
  riderIds.push(rider.id);
  // No hidden growth items (owner ruling q331), so no random rider points move the scores.
  await prisma.riderGrowthProfile.create({ data: { riderId: rider.id, items: [] } });
  await prisma.riderAssignment.create({
    data: { riderId: rider.id, horseId: horse.id, userId: owner.id, isActive },
  });
  return rider;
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
      email: `testfixture-04snf-${uid()}@test.local`,
      username: `tf04snf${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Fearful',
      lastName: 'Settlement',
      money: 0,
    },
  });

  await assignRider(await makeHorse('daringRider', fearful()), 'daring');
  await assignRider(await makeHorse('competitiveRider', fearful()), 'competitive');
  await assignRider(await makeHorse('intuitiveRider', fearful()), 'intuitive');
  await assignRider(await makeHorse('methodicalRider', fearful()), 'methodical');
  await makeHorse('noRider', fearful());
  await assignRider(await makeHorse('plainDaring', traits()), 'daring');
  await assignRider(await makeHorse('hiddenFearful', traits({ hidden: ['fearful'] })), 'daring');
  await assignRider(await makeHorse('dormantFearful', traits({ dormant: ['fearful'] })), 'daring');
  await assignRider(
    await makeHorse('withResilient', traits({ positive: ['resilient'], negative: ['fearful'] })),
    'daring',
  );
  const formerRider = await makeHorse('formerRider', fearful());
  await assignRider(formerRider, 'daring', { isActive: false });
  await assignRider(formerRider, 'intuitive');

  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-04snf-${uid()}`,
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

describe('Fearful at overnight settlement (Equoria-04snf)', () => {
  it('the show is one where Calm is neutral, and every entry settled', () => {
    expect(temperamentPercent(discipline, 'Calm')).toBe(0);
    expect(results.size).toBe(Object.keys(horses).length);
  });

  it('a Daring or Competitive rider: -3% beside the rider affinity, 100', () => {
    for (const label of ['daringRider', 'competitiveRider']) {
      const r = resultOf(label);
      expect(Number(r.score)).toBe(100);
      expect(r.scoreInputs).toMatchObject({
        luckPercent: 1,
        riderPercent: 2,
        fearfulPercent: -3,
        resilientCancelled: null,
      });
    }
    expect(Number(resultOf('plainDaring').score)).toBe(103);
    expect(resultOf('plainDaring').scoreInputs).toMatchObject({ riderPercent: 2, fearfulPercent: 0 });
  });

  it('an Intuitive rider overcomes it and a Methodical rider is neutral; no rider gives nothing', () => {
    for (const label of ['intuitiveRider', 'methodicalRider', 'noRider']) {
      const r = resultOf(label);
      expect(Number(r.score)).toBe(101);
      expect(r.scoreInputs).toMatchObject({ riderPercent: 0, fearfulPercent: 0 });
    }
  });

  it('a hidden or dormant Fearful is inert and leaves no trace in the recorded inputs', () => {
    for (const label of ['hiddenFearful', 'dormantFearful']) {
      expect(Number(resultOf(label).score)).toBe(103);
      expect(resultOf(label).scoreInputs).toEqual(resultOf('plainDaring').scoreInputs);
    }
  });

  it('an active Resilient cancels the Fearful penalty', () => {
    const r = resultOf('withResilient');
    expect(Number(r.score)).toBe(103);
    expect(r.scoreInputs).toMatchObject({ fearfulPercent: 0, resilientCancelled: { trait: 'fearful', percent: -3 } });
  });

  it("the rider is the horse's active assignment, not an ended one", () => {
    const r = resultOf('formerRider');
    expect(Number(r.score)).toBe(101);
    expect(r.scoreInputs).toMatchObject({ riderPercent: 0, fearfulPercent: 0 });
  });

  it('settlement leaves every trait column and stat as it was', async () => {
    const rows = await prisma.horse.findMany({
      where: { id: { in: horseIds } },
      select: { id: true, epigeneticModifiers: true, ...Object.fromEntries(Object.keys(stats100).map(k => [k, true])) },
    });
    for (const { id, epigeneticModifiers, ...stats } of rows) {
      expect(stats).toEqual(stats100);
      const label = Object.keys(horses).find(l => horses[l].id === id);
      expect(epigeneticModifiers).toEqual(horses[label].epigeneticModifiers);
    }
  });
});
