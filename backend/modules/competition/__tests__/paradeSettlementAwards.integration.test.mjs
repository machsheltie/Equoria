/**
 * paradeSettlementAwards.integration.test.mjs (Equoria-k1p62.10)
 *
 * What a Parade pays when the overnight executor settles it (Presentation scoring
 * design, vault 05_Rulings_and_Scratch, sections 3.5 and 4):
 *
 *   P-16 / P-16b  Horse Points 10/5/3, 1 for every other finisher; every game-run
 *                 Parade is part of a monthly-theme event, so it pays double
 *                 (20/10/6/2). A club Parade pays the normal 10/5/3/1.
 *   P-23          The owners of the top three get player experience 20/15/10
 *                 (never doubled; Q-DESK-487).
 *   P-27e / P-29  The rider assigned on run night counts, and that rider (not the
 *                 one the horse was entered with) gets the show toward its growth
 *                 (Q-DESK-626, Q-DESK-627).
 *   P-21 / C-17   Tied final scores are ordered by a fresh luck re-roll among the tied
 *                 horses, and every roll is stored with the result (Q-DESK-478).
 *   B-6 / C-17    The inputs used are stored, versioned, on the result.
 *   P-18 / P-20   Every finisher gets a ribbon by place: Blue, Red, Yellow, then White for
 *                 every other finisher (the colours of Q-DESK-487, in the order of the live
 *                 conformation ribbons). The ribbon follows from the recorded place and is
 *                 read back with the results; nothing is written to statGains (P-16a).
 *
 * Every horse: gaits 70/69/70/69, conformation 72 in all eight regions, Calm, health
 * Very Good (+3%), never groomed. Luck is pinned to +1% for every entry, so the rider's
 * stars alone set the order. Each owner enters one horse.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { staffLevels } from '../../../constants/staffLevels.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { resolveReward } from '../services/conformationShowScoring.mjs';
import {
  getHorseShowResults,
  getShowResultsView,
  readRecordedAwards,
  toHorseShowRow,
} from '../services/competitionResultRecord.mjs';

const uid = () => randomBytes(6).toString('hex');
const prefix = 'TestFixture-k1p6210';
const cleanup = createCleanupTracker();
const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions72 = Object.fromEntries(
  ['head', 'neck', 'shoulders', 'back', 'legs', 'hooves', 'topline', 'hindquarters'].map(r => [r, 72]),
);
const gaits = { walk: 70, trot: 69, canter: 70, gallop: 69, gaiting: null };

const userIds = [];
const horseIds = [];
const riderIds = [];
const showIds = [];
const clubIds = [];

async function makeUser() {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${tag}@test.local`,
      username: `tfk1p6210${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Awards',
      money: 0,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeRider(owner, starLevel) {
  const rider = await prisma.rider.create({
    data: {
      userId: owner.id,
      firstName: 'TestFixture',
      lastName: `k1p6210-${uid()}`,
      personality: 'gentle',
      starLevel,
      prestige: 0,
    },
  });
  riderIds.push(rider.id);
  await prisma.riderGrowthProfile.create({ data: { riderId: rider.id, items: [] } });
  return rider;
}

/** One owner, one horse and its rider (assigned now) at the given star level. */
async function makeEntrant(label, starLevel) {
  const owner = await makeUser();
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-${label}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: owner.id,
      ...careForHealth('Very Good'),
      lastFedDate: new Date(),
      temperament: 'Calm',
      conformationScores: regions72,
      gaitScores: gaits,
      epigeneticModifiers: { positive: [], negative: [], hidden: [], dormant: [] },
    },
    horseIds,
  );
  const rider = await makeRider(owner, starLevel);
  await prisma.riderAssignment.create({
    data: { riderId: rider.id, horseId: horse.id, userId: owner.id, isActive: true },
  });
  return { owner, horse, rider };
}

/** A due Parade (closed at noon yesterday) with the given creator, run by the executor. */
async function runParade(creator, entrants, scoreRng) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-parade-${uid()}`,
      discipline: 'Dressage',
      showType: 'parade',
      entryFee: 0,
      levelMin: 0,
      levelMax: 999,
      prize: 0,
      runDate: noonOf(today - 1),
      status: 'open',
      openDate: noonOf(today - 8),
      closeDate: noonOf(today - 1),
      ...creator,
    },
  });
  showIds.push(show.id);
  await prisma.showEntry.createMany({
    data: entrants.map(e => ({ showId: show.id, horseId: e.horse.id, userId: e.owner.id, feePaid: 0 })),
  });
  await executeClosedShows({ body: { showIds: [show.id] } }, null, {
    scoreRng,
    statGainRng: () => 0.999,
  });
  const after = await prisma.show.findUnique({ where: { id: show.id }, select: { status: true } });
  const rows = await prisma.competitionResult.findMany({ where: { showId: show.id } });
  return { showId: show.id, status: after.status, byHorse: new Map(rows.map(r => [r.horseId, r])) };
}

/** +1% luck for each entry; any later call (a tie re-roll) reads the next value in `tieRolls`. */
function pinnedLuck(entryCount, tieRolls = []) {
  let i = 0;
  return () => {
    i += 1;
    return i <= entryCount ? 0 : (tieRolls[i - entryCount - 1] ?? 0.5);
  };
}

const horseXpOf = async horseId =>
  (await prisma.horse.findUnique({ where: { id: horseId }, select: { horseXp: true } })).horseXp;
const userXpOf = async userId => (await prisma.user.findUnique({ where: { id: userId }, select: { xp: true } })).xp;

// Four entrants per Parade, riders 4, 3, 2 and 1 stars: placed 1st to 4th (4 stars, not the
// 5-star top, so a show still counts toward the next star, P-29).
const podiumLevels = [staffLevels[3], staffLevels[2], staffLevels[1], staffLevels[0]];
let gameRun;
let clubRun;
let gameEntrants;
let clubEntrants;
let enteredRider;
let runNightRider;

beforeAll(async () => {
  // Callbacks run in registration order.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'riderAssignment');
  cleanup.add(
    () => prisma.riderGrowthProfile.deleteMany({ where: { riderId: { in: riderIds } } }),
    'riderGrowthProfile',
  );
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');

  // A game-run (monthly-theme event) Parade: no host and no club.
  gameEntrants = [];
  for (const [i, level] of podiumLevels.entries()) {
    gameEntrants.push(await makeEntrant(`game${i + 1}`, level));
  }
  // The winner's entered rider leaves after entry; another rider (also 4 stars) is
  // assigned on run night (Q-DESK-627). The run-night rider gets the growth credit.
  const winner = gameEntrants[0];
  enteredRider = winner.rider;
  runNightRider = await makeRider(winner.owner, staffLevels[3]);
  await prisma.riderAssignment.updateMany({
    where: { riderId: enteredRider.id, horseId: winner.horse.id },
    data: { isActive: false },
  });
  await prisma.riderAssignment.create({
    data: { riderId: runNightRider.id, horseId: winner.horse.id, userId: winner.owner.id, isActive: true },
  });
  gameRun = await runParade({ createdByUserId: null, createdByClubId: null }, gameEntrants, pinnedLuck(4));
}, 120000);

afterAll(() => cleanup.run(), 60000);

describe('a game-run Parade pays double Horse Points (P-16, P-16b)', () => {
  it('pays 20/10/6/2 Horse Points, records them on the result and adds them to the horse', async () => {
    const { status, byHorse } = gameRun;
    expect(status).toBe('completed');
    const expected = [20, 10, 6, 2];
    for (const [i, { horse }] of gameEntrants.entries()) {
      const result = byHorse.get(horse.id);
      expect(result.placement).toBe(i + 1);
      expect(result.horsePointsAwarded).toBe(expected[i]);
      expect(await horseXpOf(horse.id)).toBe(expected[i]);
    }
  });

  it('gives the owners of the top three 20/15/10 player experience, not doubled', async () => {
    const expected = [20, 15, 10, 0];
    for (const [i, { owner }] of gameEntrants.entries()) {
      expect(await userXpOf(owner.id)).toBe(expected[i]);
    }
  });
});

describe('a club Parade pays the normal Horse Points (P-16b)', () => {
  beforeAll(async () => {
    const leader = await makeUser();
    const club = await prisma.club.create({
      data: {
        name: `${prefix}-${uid()}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'parade awards test club',
        leaderId: leader.id,
        treasuryBalance: 100_000,
      },
    });
    clubIds.push(club.id);
    clubEntrants = [];
    for (const [i, level] of podiumLevels.entries()) {
      clubEntrants.push(await makeEntrant(`club${i + 1}`, level));
    }
    clubRun = await runParade({ createdByUserId: null, createdByClubId: club.id }, clubEntrants, pinnedLuck(4));
  }, 120000);

  it('pays 10/5/3/1 Horse Points and 20/15/10 player experience', async () => {
    expect(clubRun.status).toBe('completed');
    const horsePoints = [10, 5, 3, 1];
    const playerXp = [20, 15, 10, 0];
    for (const [i, { horse, owner }] of clubEntrants.entries()) {
      const result = clubRun.byHorse.get(horse.id);
      expect(result.placement).toBe(i + 1);
      expect(result.horsePointsAwarded).toBe(horsePoints[i]);
      expect(await horseXpOf(horse.id)).toBe(horsePoints[i]);
      expect(await userXpOf(owner.id)).toBe(playerXp[i]);
    }
  });
});

describe('stored inputs (B-6, C-17)', () => {
  it('stores the versioned Parade inputs on every result', () => {
    const { byHorse } = gameRun;
    for (const { horse } of gameEntrants) {
      const inputs = byHorse.get(horse.id).scoreInputs;
      expect(inputs).toMatchObject({
        showType: 'parade',
        groomedDays: 0,
        groomingPoints: 0,
        movement: 69.5,
        conformation: 72,
        temperamentPoints: 20,
        healthPercent: 3,
        luckPercent: 1,
        tieRolls: [],
      });
      expect(typeof inputs.version).toBe('string');
      // Old contract (Equoria-dqnz1): the real launch gate was shut. New
      // (Equoria-6y89o, Q-DESK-486/519): it is open; these horses wear nothing.
      expect(inputs.decorations).toMatchObject({ gateOpen: true, points: 0 });
    }
  });
});

describe('the run-night rider counts and gets the growth credit (P-27e, P-29, Q-DESK-626, 627)', () => {
  it('records the run-night rider on the result and credits that rider, never the one entered', async () => {
    const winnerResult = gameRun.byHorse.get(gameEntrants[0].horse.id);
    expect(winnerResult.scoreInputs).toMatchObject({ riderId: runNightRider.id, riderStars: 4, riderPoints: 40 });
    const read = riderId =>
      prisma.rider.findUnique({
        where: { id: riderId },
        select: { totalCompetitions: true, totalWins: true, growthProfile: { select: { showsAtLevel: true } } },
      });
    expect(await read(runNightRider.id)).toEqual({
      totalCompetitions: 1,
      totalWins: 1,
      growthProfile: { showsAtLevel: 1 },
    });
    expect(await read(enteredRider.id)).toEqual({
      totalCompetitions: 0,
      totalWins: 0,
      growthProfile: { showsAtLevel: 0 },
    });
  });
});

describe('ties are ordered by a luck re-roll and every roll is kept (P-21, C-17, Q-DESK-478)', () => {
  it('two horses on the same final score: the higher re-roll places first, both rolls stored', async () => {
    const twins = [await makeEntrant('tieA', staffLevels[2]), await makeEntrant('tieB', staffLevels[2])];
    // Luck +1% for both, then tie re-rolls 0.05 (the lower id) and 0.95 (the higher id).
    const run = await runParade({ createdByUserId: null, createdByClubId: null }, twins, pinnedLuck(2, [0.05, 0.95]));
    expect(run.status).toBe('completed');
    const [low, high] = [...twins].sort((a, b) => a.horse.id - b.horse.id);
    const lowResult = run.byHorse.get(low.horse.id);
    const highResult = run.byHorse.get(high.horse.id);
    expect(Number(lowResult.score)).toBe(Number(highResult.score));
    expect(highResult.placement).toBe(1);
    expect(lowResult.placement).toBe(2);
    expect(highResult.scoreInputs.tieRolls).toHaveLength(1);
    expect(lowResult.scoreInputs.tieRolls).toHaveLength(1);
    expect(highResult.scoreInputs.tieRolls[0].roll).toBeGreaterThan(lowResult.scoreInputs.tieRolls[0].roll);
    // The shown score is unchanged by the re-roll; Horse Points follow the place (game-run: doubled).
    expect([highResult.horsePointsAwarded, lowResult.horsePointsAwarded]).toEqual([20, 10]);
  });
});

describe('every Parade finisher gets a ribbon by place (P-18, P-20)', () => {
  const parade = placement => readRecordedAwards('Dressage', null, { showType: 'parade', placement });

  it('Blue, Red and Yellow for 1st to 3rd, White for every other finisher', () => {
    expect([1, 2, 3, 4, 5, 12].map(p => parade(p).paradeAward)).toEqual([
      { ribbon: 'Blue' },
      { ribbon: 'Red' },
      { ribbon: 'Yellow' },
      { ribbon: 'White' },
      { ribbon: 'White' },
      { ribbon: 'White' },
    ]);
  });

  it('uses the same colour for each place as the live conformation ribbons', () => {
    for (let placement = 1; placement <= 10; placement += 1) {
      expect(parade(placement).paradeAward.ribbon).toBe(resolveReward(placement).ribbon);
    }
  });

  it('gives no ribbon to an entry with no place, and no Parade award to any other show', () => {
    expect(parade(null).paradeAward).toBeNull();
    expect(parade('0').paradeAward).toBeNull();
    expect(readRecordedAwards('Dressage', null, { showType: 'ridden', placement: 1 })).not.toHaveProperty(
      'paradeAward',
    );
    expect(readRecordedAwards('conformation', null, { showType: 'conformation', placement: 1 })).not.toHaveProperty(
      'paradeAward',
    );
  });

  it('shows no ribbon yet on a Parade that has not run', () => {
    const row = toHorseShowRow(
      { id: 1, name: 'Parade', showType: 'parade', discipline: 'Dressage', status: 'open', runDate: null },
      null,
    );
    expect(row.paradeAward).toBeNull();
  });

  it('the settled Parade stores no statGains; its results and each horse history read the ribbon by place', async () => {
    const ribbons = ['Blue', 'Red', 'Yellow', 'White'];
    for (const { horse } of gameEntrants) {
      expect(gameRun.byHorse.get(horse.id).statGains).toBeNull();
    }
    const view = await getShowResultsView(gameRun.showId, gameEntrants[0].owner.id);
    expect(view.results.map(r => [r.horseId, r.placement, r.paradeAward, r.conformationAward])).toEqual(
      gameEntrants.map(({ horse }, i) => [horse.id, i + 1, { ribbon: ribbons[i] }, null]),
    );
    for (const [i, { horse }] of gameEntrants.entries()) {
      const { rows } = await getHorseShowResults(horse.id, { skip: 0, take: 10 });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ showId: gameRun.showId, placement: i + 1, paradeAward: { ribbon: ribbons[i] } });
    }
  });
});
