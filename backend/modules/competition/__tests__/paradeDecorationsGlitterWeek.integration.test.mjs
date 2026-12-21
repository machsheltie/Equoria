/**
 * paradeDecorationsGlitterWeek.integration.test.mjs (Equoria-uhk47, design B-9)
 *
 * Real horse rows (tack document stored in the database) scored by the real
 * Parade scorer: Glitter Spray's seven-day week and its place among the four
 * Parade items, and what the stored score payload records for it (C-17).
 * Owner rulings: Q-DESK-486, 522, 523.
 *
 * Part 1 forces the P-14a launch gate open (scoreParadeEntries `decorationsOpen`).
 * Part 2 runs the nightly executor with the real gate. Old contract
 * (Equoria-dqnz1): the real gate was shut (every decoration comingSoon), so
 * Glitter's week was recorded and scored 0. New (Equoria-6y89o, Q-DESK-486/519):
 * the five store decorations are on sale, the real gate is open, and the run
 * scores them 2.5 each, the active spray included.
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { scoringHorseSelect } from '../shows/showOrdering.mjs';
import { scoreParadeEntries } from '../services/paradeShowScoring.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions72 = Object.fromEntries(
  ['head', 'neck', 'shoulders', 'back', 'legs', 'hooves', 'topline', 'hindquarters'].map(r => [r, 72]),
);
const gaits = { walk: 70, trot: 69, canter: 70, gallop: 69, gaiting: null };
const four = ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'floral-browband'];

let owner;
const horseIds = [];
const showIds = [];
const horses = {};

async function makeHorse(label, tack) {
  horses[label] = await createTestHorse(
    prisma,
    {
      name: `TestFixture-uhk47-${label}-${uid()}`,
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
      tack,
    },
    horseIds,
  );
}

/** Score the named horses as Parade entries on the real rows, gate forced open. */
async function score(labels, closeDate) {
  const rows = await prisma.horse.findMany({
    where: { id: { in: labels.map(l => horses[l].id) } },
    select: { id: true, ...scoringHorseSelect },
  });
  const byId = new Map(rows.map(r => [r.id, r]));
  const scored = scoreParadeEntries({
    show: { id: 0, closeDate },
    entries: labels.map(l => ({ horseId: horses[l].id, userId: owner.id, horse: byId.get(horses[l].id) })),
    assignmentByHorseId: new Map(),
    groomedDaysByHorseId: new Map(),
    rng: () => 0,
    decorationsOpen: true,
  });
  return new Map(scored.map(s => [s.entry.horseId, s.breakdown.decorations]));
}

beforeAll(async () => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-uhk47-${uid()}@test.local`,
      username: `tfuhk47${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Glitter',
      money: 0,
    },
  });
  // The show closed at noon yesterday, so its scheduled run is today's Eastern date.
  const sprayedAt = day => ({ sprayedAt: noonOf(day).toISOString() });
  await makeHorse('sprayedThreeDaysAgo', { decorations: four.slice(0, 3), glitterSpray: sprayedAt(today - 3) });
  await makeHorse('sprayedSixDaysAgo', { decorations: four, glitterSpray: sprayedAt(today - 6) });
  await makeHorse('sprayedSevenDaysAgo', { decorations: four, glitterSpray: sprayedAt(today - 7) });
  await makeHorse('sprayedTomorrow', { decorations: four.slice(0, 2), glitterSpray: sprayedAt(today + 1) });
  await makeHorse('noSpray', { decorations: four });
}, 120000);

afterAll(() => cleanup.run(), 60000);

describe('Glitter Spray week in the Parade scorer (B-9, gate forced open)', () => {
  it('counts Glitter on days 0..6 and drops it on day 7, one place among the four', async () => {
    const closeDate = noonOf(today - 1);
    const result = await score(
      ['sprayedThreeDaysAgo', 'sprayedSixDaysAgo', 'sprayedSevenDaysAgo', 'sprayedTomorrow', 'noSpray'],
      closeDate,
    );
    // Three decorations plus Glitter (2.5 each): 10.
    expect(result.get(horses.sprayedThreeDaysAgo.id)).toMatchObject({ points: 10, glitterSpray: { active: true } });
    // Last day of the week: Glitter holds a place, so only three of the four count: still 10.
    const sixth = result.get(horses.sprayedSixDaysAgo.id);
    expect(sixth).toMatchObject({ points: 10, glitterSpray: { active: true } });
    expect(sixth.worn).toEqual(four.slice(0, 3));
    // Day 7: the week is over, all four decorations count: 10, Glitter inactive.
    const seventh = result.get(horses.sprayedSevenDaysAgo.id);
    expect(seventh).toMatchObject({ points: 10, glitterSpray: { active: false } });
    expect(seventh.worn).toEqual(four);
    // A spray dated after the run night is not yet on the horse: it does not count.
    expect(result.get(horses.sprayedTomorrow.id)).toMatchObject({ points: 5, glitterSpray: { active: false } });
    expect(result.get(horses.noSpray.id)).toMatchObject({ points: 10 });
    expect(result.get(horses.noSpray.id)).not.toHaveProperty('glitterSpray');
  });

  it('judges the week on the show run night, not on today: a show run 4 days earlier misses a spray from 3 days ago', async () => {
    const result = await score(['sprayedThreeDaysAgo'], noonOf(today - 5));
    expect(result.get(horses.sprayedThreeDaysAgo.id)).toMatchObject({ points: 7.5, glitterSpray: { active: false } });
  });

  it("a show closing after the 12:00 run hour runs the next Eastern night, so that night's spray counts", async () => {
    // Closes 13:00 on day today-4: the scheduled run is day today-3, the day the spray went on.
    const afterNoon = new Date(noonOf(today - 4).getTime() + 60 * 60 * 1000);
    const result = await score(['sprayedThreeDaysAgo'], afterNoon);
    expect(result.get(horses.sprayedThreeDaysAgo.id)).toMatchObject({ points: 10, glitterSpray: { active: true } });
  });
});

describe('Glitter Spray in a real nightly Parade run (real gate, open)', () => {
  it('stores whether the week was active at the run and scores the decorations', async () => {
    const show = await prisma.show.create({
      data: {
        name: `TestFixture-uhk47-parade-${uid()}`,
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
        createdByUserId: owner.id,
      },
    });
    showIds.push(show.id);
    const entrants = [horses.sprayedThreeDaysAgo, horses.noSpray];
    await prisma.showEntry.createMany({
      data: entrants.map(h => ({ showId: show.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
    });
    await executeClosedShows({ body: { showIds: [show.id] } }, null, {
      scoreRng: () => 0,
      statGainRng: () => 0.999,
    });
    const rows = await prisma.competitionResult.findMany({
      where: { showId: show.id },
      select: { horseId: true, scoreInputs: true },
    });
    const byHorse = new Map(rows.map(r => [r.horseId, r.scoreInputs.decorations]));
    // Three decorations plus the running spray, 2.5 each: 10.
    expect(byHorse.get(horses.sprayedThreeDaysAgo.id)).toMatchObject({
      gateOpen: true,
      points: 10,
      glitterSpray: { active: true },
    });
    // Four decorations, no spray: 10.
    expect(byHorse.get(horses.noSpray.id)).toMatchObject({ gateOpen: true, points: 10 });
    expect(byHorse.get(horses.noSpray.id)).not.toHaveProperty('glitterSpray');
  }, 60000);
});
