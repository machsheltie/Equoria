/**
 * paradeTraitsInertSettlement.integration.test.mjs (Equoria-tm61p)
 *
 * Owner ruling 2026-12-07 (Q-DESK-450): conformation and parade classes use gaits,
 * conformation scores and temperament, never a horse's normal traits. Parade shows run
 * through the overnight executor and may carry a ridden discipline name on their show row;
 * Fragile, Biddable, Competitive and Excitable must still record 0 and leave parade scores
 * untouched, while the exact same horses and riders still receive every effect in a ridden
 * show.
 *
 * Eventing is on Fragile's 12-discipline list (-1%), Willing +1 in the temperament matrix
 * for Biddable (+3%), a canonical discipline for Competitive (+3% with a Competitive rider),
 * and on Excitable's 11-discipline list (-3%). Every horse is Calm (Eventing +5%), health
 * Good (0%), stats 100 (base 100), no tack; riders are Rookie with 0 prestige and no hidden
 * growth items; luck is pinned to +1%.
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
const discipline = 'Eventing';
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
const traits = ({ positive = [], negative = [] } = {}) => ({
  positive,
  negative,
  hidden: [],
  dormant: [],
});

/** +1% luck for each entry, then distinct tie-break rolls. */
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
const groomIds = [];
const showIds = [];
const horses = {};
let parade;
let ridden;

async function makeHorse(label, epigeneticModifiers) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-tm61p-${label}-${uid()}`,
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
  horses[label] = horse;
  return horse;
}

async function assignCompetitiveRider(horse, items = []) {
  const rider = await prisma.rider.create({
    data: {
      userId: owner.id,
      firstName: 'TestFixture',
      lastName: `tm61p-comp-${uid()}`,
      personality: 'competitive',
      starLevel: 'rookie',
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

async function makeShow(showDiscipline, showType) {
  const pastClose = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-tm61p-${showType}-${uid()}`,
      discipline: showDiscipline,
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
  return show;
}

async function resultsOf(showId) {
  const rows = await prisma.competitionResult.findMany({
    where: { showId },
    select: { horseId: true, score: true, scoreInputs: true },
  });
  return new Map(rows.map(r => [r.horseId, r]));
}

async function runShow(showDiscipline, entrants, showType) {
  const show = await makeShow(showDiscipline, showType);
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
  // Callbacks run in registration order: results, entries, shows, staff assignments, staff,
  // horses, then the owner.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'riderAssignment');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignment');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-tm61p-${uid()}@test.local`,
      username: `tftm61p${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Gate',
      money: 0,
    },
  });

  const entrants = [
    await makeHorse('plain', traits()),
    await makeHorse('fragile', traits({ negative: ['fragile'] })),
    await makeHorse('biddable', traits({ positive: ['biddable'] })),
    await makeHorse('excitable', traits({ negative: ['excitable'] })),
    await makeHorse('plainCompRider', traits()),
    await makeHorse('competitive', traits({ positive: ['competitive'] })),
    await makeHorse('allFour', traits({ positive: ['biddable', 'competitive'], negative: ['fragile', 'excitable'] })),
    await makeHorse('heart', traits({ positive: ['heart'] })),
    await makeHorse('plainTraitRider', traits()),
    await makeHorse('braveTraitRider', traits({ positive: ['brave'] })),
  ];
  await assignCompetitiveRider(horses.plainCompRider);
  await assignCompetitiveRider(horses.competitive);
  await assignCompetitiveRider(horses.allFour);
  const braveRiderItem = [{ kind: 'trait', value: 'brave', sign: 'positive', revealed: false }];
  await assignCompetitiveRider(horses.plainTraitRider, braveRiderItem);
  await assignCompetitiveRider(horses.braveTraitRider, braveRiderItem);

  parade = await runShow(discipline, entrants, 'parade');
  ridden = await runShow(discipline, entrants, 'ridden');
}, 120000);

afterAll(() => cleanup.run(), 60000);

const zeroTraitInputs = {
  fragilePercent: 0,
  biddablePercent: 0,
  competitivePercent: 0,
  excitablePercent: 0,
};

describe('parade shows carrying a ridden discipline name never apply trait effects (Q-DESK-450, Equoria-tm61p)', () => {
  it('Fragile records 0 and matches plain on a parade show carrying Eventing', () => {
    const plain = parade.get(horses.plain.id);
    const fragile = parade.get(horses.fragile.id);
    expect(fragile.scoreInputs).toMatchObject(zeroTraitInputs);
    expect(Number(fragile.score)).toBe(Number(plain.score));
    expect(fragile.scoreInputs).toEqual(plain.scoreInputs);
  });

  it('Biddable records 0 and matches plain on a parade show carrying Eventing', () => {
    const plain = parade.get(horses.plain.id);
    const biddable = parade.get(horses.biddable.id);
    expect(biddable.scoreInputs).toMatchObject(zeroTraitInputs);
    expect(Number(biddable.score)).toBe(Number(plain.score));
    expect(biddable.scoreInputs).toEqual(plain.scoreInputs);
  });

  it('Competitive with a Competitive rider records 0 and matches plain with the same rider on a parade show carrying Eventing', () => {
    const plainComp = parade.get(horses.plainCompRider.id);
    const competitive = parade.get(horses.competitive.id);
    expect(competitive.scoreInputs).toMatchObject(zeroTraitInputs);
    expect(Number(competitive.score)).toBe(Number(plainComp.score));
    expect(competitive.scoreInputs).toEqual(plainComp.scoreInputs);
  });

  it('Excitable records 0 and matches plain on a parade show carrying Eventing', () => {
    const plain = parade.get(horses.plain.id);
    const excitable = parade.get(horses.excitable.id);
    expect(excitable.scoreInputs).toMatchObject(zeroTraitInputs);
    expect(Number(excitable.score)).toBe(Number(plain.score));
    expect(excitable.scoreInputs).toEqual(plain.scoreInputs);
  });

  it('a horse carrying all four traits with a Competitive rider records 0 for all four on a parade show carrying Eventing', () => {
    const plainComp = parade.get(horses.plainCompRider.id);
    const allFour = parade.get(horses.allFour.id);
    expect(allFour.scoreInputs).toMatchObject(zeroTraitInputs);
    expect(Number(allFour.score)).toBe(Number(plainComp.score));
    expect(allFour.scoreInputs).toEqual(plainComp.scoreInputs);
  });

  it("Heart does not floor a parade's luck roll", () => {
    const plain = parade.get(horses.plain.id);
    const heart = parade.get(horses.heart.id);
    expect(heart.scoreInputs).toMatchObject({ rolledLuckPercent: 1, luckPercent: 1 });
    expect(Number(heart.score)).toBe(Number(plain.score));
    expect(heart.scoreInputs).toEqual(plain.scoreInputs);
  });

  it("a rider's trait item does not match a horse trait in a parade", () => {
    const plain = parade.get(horses.plainTraitRider.id);
    const brave = parade.get(horses.braveTraitRider.id);
    expect(brave.scoreInputs).toMatchObject({ bravePercent: 0, riderItemPoints: 0 });
    expect(Number(brave.score)).toBe(Number(plain.score));
    expect(brave.scoreInputs).toEqual(plain.scoreInputs);
  });
});

describe('ridden shows still score every trait effect identically (Equoria-tm61p)', () => {
  it('the exact same horses in a ridden Eventing show still receive Fragile -1%, Biddable +3%, Competitive +3% and Excitable -3%', () => {
    const plain = ridden.get(horses.plain.id);
    expect(Number(plain.score)).toBe(106);
    expect(plain.scoreInputs).toMatchObject({ luckPercent: 1, temperamentPercent: 5, ...zeroTraitInputs });

    const fragile = ridden.get(horses.fragile.id);
    expect(Number(fragile.score)).toBe(105);
    expect(fragile.scoreInputs).toMatchObject({ ...zeroTraitInputs, fragilePercent: -1 });

    const biddable = ridden.get(horses.biddable.id);
    expect(Number(biddable.score)).toBe(109);
    expect(biddable.scoreInputs).toMatchObject({ ...zeroTraitInputs, biddablePercent: 3 });

    const excitable = ridden.get(horses.excitable.id);
    expect(Number(excitable.score)).toBe(103);
    expect(excitable.scoreInputs).toMatchObject({ ...zeroTraitInputs, excitablePercent: -3 });

    const plainComp = ridden.get(horses.plainCompRider.id);
    const competitive = ridden.get(horses.competitive.id);
    const allFour = ridden.get(horses.allFour.id);
    expect(plainComp.scoreInputs).toMatchObject(zeroTraitInputs);
    expect(competitive.scoreInputs).toMatchObject({
      riderPercent: plainComp.scoreInputs.riderPercent,
      ...zeroTraitInputs,
      competitivePercent: 3,
    });
    expect(Number(competitive.score)).toBe(Number(plainComp.score) + 3);

    expect(allFour.scoreInputs).toMatchObject({
      riderPercent: plainComp.scoreInputs.riderPercent,
      fragilePercent: -1,
      biddablePercent: 3,
      competitivePercent: 3,
      excitablePercent: -3,
    });
    expect(Number(allFour.score)).toBe(Number(plainComp.score) + 2);
  });

  it("the ridden controls still apply Heart and a rider's trait item", () => {
    const plain = ridden.get(horses.plain.id);
    const heart = ridden.get(horses.heart.id);
    expect(heart.scoreInputs).toMatchObject({ rolledLuckPercent: 1, luckPercent: 5 });
    expect(Number(heart.score)).toBe(Number(plain.score) + 4);

    const plainTraitRider = ridden.get(horses.plainTraitRider.id);
    const braveTraitRider = ridden.get(horses.braveTraitRider.id);
    expect(braveTraitRider.scoreInputs).toMatchObject({ bravePercent: 3, riderItemPoints: 1 });
    expect(Number(braveTraitRider.score)).toBe(Number(plainTraitRider.score) + 4);
  });
});

describe('conformation shows never apply normal traits (Q-DESK-450)', () => {
  it('a conformation show scores a horse carrying all four traits identically to a plain horse', async () => {
    const show = await makeShow('conformation', 'conformation');
    for (const horse of [horses.plain, horses.allFour]) {
      const groom = await prisma.groom.create({
        data: {
          name: `TestFixture-tm61p-groom-${uid()}`,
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
    // Luck of 1-10% is ruled for Conformation (owner, Q-DESK-478 and the score
    // design), so each horse rolls its own luck. Pin the roll to one value so the
    // two horses get equal luck and any score difference could only come from a
    // trait. The assertion is unchanged: normal traits change nothing.
    const settled = await executeConformationShow(show.id, { rng: () => 0.5 });
    expect(settled).toHaveLength(2);
    const results = await resultsOf(show.id);
    expect(Number(results.get(horses.allFour.id).score)).toBe(Number(results.get(horses.plain.id).score));
  }, 60000);
});
