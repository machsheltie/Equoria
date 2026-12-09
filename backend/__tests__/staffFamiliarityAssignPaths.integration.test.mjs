/**
 * Equoria-40uae: every rider and trainer assign path opens the horse–person pair,
 * a groom pair opens with the pair's first "groom horse" press (the one canonical
 * groom pair, GroomHorseSynergy, as it always has), a new pair starts at the
 * owner's starting score, a returning pair resumes, and the owner can read it all
 * (owner rulings 2026-12-02 and Q-DESK-445).
 *
 * Starting score of a genuinely new pair: 0; 5 with People Trusting (groom, rider
 * or trainer); 10 for a new rider with Adaptable once a prior rider pair of the
 * horse reached 80 (79 is not enough); both together start at 10, never 15; a
 * returning pair never gets a start again.
 *
 * The owner's read, GET /api/v1/horses/:id/staff-familiarity, names the person and
 * gives the score, the active assignment days, today's gain and its breakdown,
 * and never names a hidden trait.
 *
 * Real database, real HTTP (riders, trainers, the read), the real groom
 * assignment services. No mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs
 * accrueAssignedStaffFamiliarity over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { gameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import {
  accrueAssignedStaffFamiliarity,
  accrueStaffFamiliarityTx,
} from '../modules/horses/services/staffFamiliarityService.mjs';

const RUN = randomBytes(4).toString('hex');
const ORIGIN = 'http://localhost:3000';

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;
let otherUser;
let otherToken;

const traitsOf = (positive = [], negative = [], hidden = []) => ({ positive, negative, hidden });

function makeHorse(label, { temperament = 'Independent', modifiers = traitsOf(), age = 8 } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-40uae-${label}-${RUN}`,
      sex: 'Mare',
      age,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament,
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
}

const makeGroom = (label, personality = 'gentle') =>
  prisma.groom.create({
    data: {
      name: `TestFixture-40uae-${label}-${RUN}`,
      personality,
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });

const makeRider = (label, personality = 'methodical') =>
  prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `40uae-${label}-${RUN}`,
      personality,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality = 'focused') =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `40uae-${label}-${RUN}`,
      personality,
      speciality: 'Dressage',
      userId: user.id,
    },
  });

async function send(method, path, body) {
  const csrf = await fetchCsrf(app);
  const agent = request(app);
  return agent[method](path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

async function assignRider(riderId, horseId) {
  const res = await send('post', '/api/v1/riders/assignments', { riderId, horseId });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function assignTrainer(trainerId, horseId) {
  const res = await send('post', '/api/v1/trainers/assignments', { trainerId, horseId });
  expect(res.status).toBe(201);
  return res.body.data;
}

const groomPair = (horseId, groomId) =>
  prisma.groomHorseSynergy.findUnique({ where: { groomIdHorseId: { groomId, horseId } } });

const riderPair = (horseId, riderId) =>
  prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId } } });

/** A rider pair of `horse` whose score is already `score` (a long shared history). */
async function priorRider(horse, label, score) {
  const rider = await makeRider(label);
  await assignRider(rider.id, horse.id);
  await prisma.horseRiderRelationship.update({
    where: { horseRiderPair: { horseId: horse.id, riderId: rider.id } },
    data: { score },
  });
  return rider;
}

const readFamiliarity = (horseId, bearer = token) =>
  request(app)
    .get(`/api/v1/horses/${horseId}/staff-familiarity`)
    .set('Authorization', `Bearer ${bearer}`)
    .set('Origin', ORIGIN);

beforeAll(async () => {
  const makeUser = async label => {
    const suffix = randomBytes(5).toString('hex');
    const created = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `tf40uae-${label}-${suffix}`,
        email: `tf40uae-${label}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Familiar',
        lastName: label,
        money: 100000,
      },
    });
    return {
      created,
      bearer: generateTestToken({ id: created.id, email: created.email, role: 'user' }),
    };
  };
  ({ created: user, bearer: token } = await makeUser('owner'));
  ({ created: otherUser, bearer: otherToken } = await makeUser('other'));
  const ids = () => [...horseIds];
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: ids() } } }), 'groomInteractions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: ids() } } }), 'foalActivities');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: ids() } } }), 'groomSynergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignments');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { userId: user.id } }), 'riderAssignments');
  cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { userId: user.id } }), 'trainerAssignments');
  // The pair rows go with their horse and their person (ON DELETE CASCADE).
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: user.id } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: [user.id, otherUser.id] } } }), 'users');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('every assign path opens the pair at its starting score', () => {
  it('a plain horse starts every new person at 0', async () => {
    const horse = await makeHorse('plain');
    const groom = await makeGroom('plain');
    const rider = await makeRider('plain');
    const trainer = await makeTrainer('plain');
    await createAssignment(groom.id, horse.id, user.id);
    await assignRider(rider.id, horse.id);
    await assignTrainer(trainer.id, horse.id);
    const rows = await Promise.all([
      prisma.horseRiderRelationship.findMany({ where: { horseId: horse.id } }),
      prisma.horseTrainerRelationship.findMany({ where: { horseId: horse.id } }),
    ]);
    for (const list of rows) {
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ score: 0, startingScore: 0, activeAssignmentDays: 0 });
    }
    // The groom pair opens with the first grooming together: from 0, plus that day
    // (an Independent horse and a Gentle groom: the base 2).
    expect(await groomPair(horse.id, groom.id)).toBeNull();
    await groomHorse({ horseId: horse.id });
    expect(await groomPair(horse.id, groom.id)).toMatchObject({ synergyScore: 2, sessionsTogether: 1 });
  });

  // The foal case used the foal-assignment door (assignGroomToFoal). That service was
  // deleted (Equoria-wjwhq) after its route, POST /grooms/assign, was retired
  // (Equoria-s6cd0); the foal is now assigned through the one live door,
  // createAssignment, and its assertions are unchanged.
  it('People Trusting starts a new groom, rider and trainer at 5 (a foal too)', async () => {
    const trusting = traitsOf(['peopleTrusting']);
    const horse = await makeHorse('trusting', { modifiers: trusting });
    const groom = await makeGroom('trusting');
    const rider = await makeRider('trusting');
    const trainer = await makeTrainer('trusting');
    await createAssignment(groom.id, horse.id, user.id);
    await assignRider(rider.id, horse.id);
    await assignTrainer(trainer.id, horse.id);
    const foal = await makeHorse('trustingFoal', { modifiers: trusting, age: 1 });
    const foalGroom = await makeGroom('trustingFoal');
    await createAssignment(foalGroom.id, foal.id, user.id);

    expect(await riderPair(horse.id, rider.id)).toMatchObject({ score: 5, startingScore: 5 });
    expect(
      await prisma.horseTrainerRelationship.findUnique({
        where: { horseTrainerPair: { horseId: horse.id, trainerId: trainer.id } },
      }),
    ).toMatchObject({ score: 5, startingScore: 5 });

    // Each groom pair opens at 5 with its first day together, which adds the base 2.
    await groomHorse({ horseId: horse.id });
    await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, { kind: 'groom', horseId: foal.id, staffId: foalGroom.id }),
    );
    for (const row of [await groomPair(horse.id, groom.id), await groomPair(foal.id, foalGroom.id)]) {
      expect(row).toMatchObject({ synergyScore: 7, sessionsTogether: 1, lastDailyGain: 2 });
    }
  });

  it('a hidden or dormant People Trusting gives no start', async () => {
    const hidden = await makeHorse('trustHidden', { modifiers: traitsOf([], [], ['peopleTrusting']) });
    const dormant = await makeHorse('trustDormant', {
      modifiers: { ...traitsOf(), dormant: ['peopleTrusting'] },
    });
    for (const horse of [hidden, dormant]) {
      const rider = await makeRider(`inert${horse.id}`);
      await assignRider(rider.id, horse.id);
      expect(await riderPair(horse.id, rider.id)).toMatchObject({ score: 0, startingScore: 0 });
    }
  });

  it('Adaptable: a prior rider at 79 gives a new rider 0, at 80 gives 10', async () => {
    const adaptable = traitsOf(['adaptable']);
    const below = await makeHorse('adapt79', { modifiers: adaptable });
    await priorRider(below, 'adapt79Prior', 79);
    const newBelow = await makeRider('adapt79New');
    await assignRider(newBelow.id, below.id);
    expect(await riderPair(below.id, newBelow.id)).toMatchObject({ score: 0, startingScore: 0 });

    const at = await makeHorse('adapt80', { modifiers: adaptable });
    await priorRider(at, 'adapt80Prior', 80);
    const newAt = await makeRider('adapt80New');
    await assignRider(newAt.id, at.id);
    expect(await riderPair(at.id, newAt.id)).toMatchObject({ score: 10, startingScore: 10 });

    // Adaptable's start is for riders only: a new trainer on the same horse starts at 0.
    const trainer = await makeTrainer('adapt80Trainer');
    await assignTrainer(trainer.id, at.id);
    const trainerPair = await prisma.horseTrainerRelationship.findUnique({
      where: { horseTrainerPair: { horseId: at.id, trainerId: trainer.id } },
    });
    expect(trainerPair.score).toBe(0);
  });

  it('People Trusting with Adaptable starts at 10, not 15; without a high prior rider, at 5', async () => {
    const both = traitsOf(['peopleTrusting', 'adaptable']);
    const high = await makeHorse('bothHigh', { modifiers: both });
    await priorRider(high, 'bothHighPrior', 95);
    const newHigh = await makeRider('bothHighNew');
    await assignRider(newHigh.id, high.id);
    expect(await riderPair(high.id, newHigh.id)).toMatchObject({ score: 10, startingScore: 10 });

    const low = await makeHorse('bothLow', { modifiers: both });
    const firstLow = await makeRider('bothLowFirst');
    await assignRider(firstLow.id, low.id);
    expect(await riderPair(low.id, firstLow.id)).toMatchObject({ score: 5, startingScore: 5 });
  });

  it('a returning rider resumes the stored score and never gets a start again', async () => {
    const horse = await makeHorse('returning', { modifiers: traitsOf(['adaptable', 'peopleTrusting']) });
    const loved = await priorRider(horse, 'returningLoved', 85);
    const lovedRow = await riderPair(horse.id, loved.id);
    expect(lovedRow.startingScore).toBe(5);

    const stand = await makeRider('returningStand');
    const standAssignment = await assignRider(stand.id, horse.id);
    expect(await riderPair(horse.id, stand.id)).toMatchObject({ score: 10, startingScore: 10 });
    await prisma.horseRiderRelationship.update({
      where: { horseRiderPair: { horseId: horse.id, riderId: stand.id } },
      data: { score: 12 },
    });

    // Unassigned: the record survives.
    const removed = await send('delete', `/api/v1/riders/assignments/${standAssignment.id}`);
    expect(removed.status).toBe(200);
    expect(await riderPair(horse.id, stand.id)).toMatchObject({ score: 12, startingScore: 10 });

    // Both come back: each resumes, nobody is restarted at 10 or 5.
    await assignRider(loved.id, horse.id);
    await assignRider(stand.id, horse.id);
    expect(await riderPair(horse.id, loved.id)).toMatchObject({
      id: lovedRow.id,
      score: 85,
      startingScore: 5,
    });
    expect(await riderPair(horse.id, stand.id)).toMatchObject({ score: 12, startingScore: 10 });
    expect(await prisma.horseRiderRelationship.count({ where: { horseId: horse.id } })).toBe(2);
  });

  it('a groom and a trainer survive unassignment and resume on reassignment', async () => {
    const horse = await makeHorse('survive');
    const groom = await makeGroom('survive');
    const trainer = await makeTrainer('survive');
    await createAssignment(groom.id, horse.id, user.id);
    const trainerAssignment = await assignTrainer(trainer.id, horse.id);
    // A long history together with the groom, on the one groom pair.
    await prisma.groomHorseSynergy.create({
      data: { groomId: groom.id, horseId: horse.id, synergyScore: 40, sessionsTogether: 20 },
    });
    await prisma.horseTrainerRelationship.updateMany({ where: { horseId: horse.id }, data: { score: 30 } });

    await prisma.groomAssignment.updateMany({
      where: { foalId: horse.id },
      data: { isActive: false, endDate: new Date() },
    });
    expect((await send('delete', `/api/v1/trainers/assignments/${trainerAssignment.id}`)).status).toBe(200);

    await createAssignment(groom.id, horse.id, user.id);
    await assignTrainer(trainer.id, horse.id);
    expect(await prisma.groomHorseSynergy.findMany({ where: { horseId: horse.id } })).toEqual([
      expect.objectContaining({ groomId: groom.id, synergyScore: 40, sessionsTogether: 20 }),
    ]);
    expect(await prisma.horseTrainerRelationship.findMany({ where: { horseId: horse.id } })).toEqual([
      expect.objectContaining({ score: 30, startingScore: 0 }),
    ]);
  });
});

describe("GET /api/v1/horses/:id/staff-familiarity (the owner's read)", () => {
  it("names each person with the score, days together, today's gain and its breakdown", async () => {
    const horse = await makeHorse('read', {
      temperament: 'Nervous',
      modifiers: traitsOf([], ['insecure'], ['affectionate']),
    });
    const groom = await makeGroom('read', 'patient');
    const rider = await makeRider('read', 'daring');
    await createAssignment(groom.id, horse.id, user.id);
    await assignRider(rider.id, horse.id);
    const now = new Date();
    await groomHorse({ horseId: horse.id, now });

    const res = await readFamiliarity(horse.id);
    expect(res.status).toBe(200);
    const { relationships } = res.body.data;
    const groomView = relationships.find(r => r.staffType === 'groom');
    const riderView = relationships.find(r => r.staffType === 'rider');

    // The groom was groomed with today: Insecure day 1 (2 - 1), a good fit (+1).
    expect(groomView).toMatchObject({
      staff: { id: groom.id, name: groom.name },
      isAssigned: true,
      score: 2,
      activeAssignmentDays: 1,
      today: { accrued: true },
    });
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: true, gain: 2 }. The stored day keeps it.
    expect(groomView.today).not.toHaveProperty('gain');
    expect((await groomPair(horse.id, groom.id)).lastDailyGain).toBe(2);
    // Q-DESK-505 + q164 (Equoria-tj2j9): the owner's read carries each line's words, never its points
    // (old contract: the same lines with points 2, -1 and 1).
    // Q-DESK-546 A (Equoria-07ymp): the owner's read never names a groom's personality fit,
    // so a groom row carries no personalityMatch line. Old contract: it carried { key: 'personalityMatch', label: 'Personalities suit each other' }.
    expect(groomView.today.breakdown).toEqual([
      { key: 'timeTogether', label: 'Time together' },
      { key: 'insecureFirstDays', label: 'Insecure' },
    ]);

    // The rider's day is still to come tonight: Insecure day 1 and a Daring clash.
    expect(riderView).toMatchObject({
      staff: { id: rider.id, name: `${rider.firstName} ${rider.lastName}` },
      isAssigned: true,
      score: 0,
      activeAssignmentDays: 0,
      today: { accrued: false, gain: 0 },
    });
    expect(riderView.today.breakdown.map(line => line.key)).toEqual([
      'timeTogether',
      'insecureFirstDays',
      'personalityClash',
    ]);

    // Hidden Affectionate is inert and never named, by id or by its authored name.
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/affectionate/i);
    // Code names never reach the player in a label.
    for (const view of [groomView, riderView]) {
      for (const line of view.today.breakdown) {
        expect(line.label).not.toMatch(/^[a-z]+[A-Z]/);
        // Q-DESK-505 + q164 (Equoria-tj2j9): words only, no fit or bonding numbers.
        expect(Object.keys(line).sort()).toEqual(['key', 'label']);
        expect(line.label).not.toMatch(/\d|%/);
      }
    }
  });

  // Owner rulings Q-DESK-505 and Q-DESK-546 A (Equoria-07ymp): a groom's personality fit shows only
  // once the groom's stars reveal it; none of it is shown on this panel. Old contract: a groom row
  // carried a 'Personalities suit each other' or 'Personalities clash' line.
  it("never names a groom's personality fit, for a suiting or a clashing groom, done day or coming day", async () => {
    // Nervous suits a patient groom and clashes with a strict one.
    for (const [label, personality] of [
      ['fitSuits', 'patient'],
      ['fitClashes', 'strict'],
    ]) {
      // Insecure, so a Daring rider clashes and the rider's row has a fit line to keep.
      const horse = await makeHorse(label, {
        temperament: 'Nervous',
        modifiers: traitsOf([], ['insecure'], []),
      });
      const groom = await makeGroom(label, personality);
      await createAssignment(groom.id, horse.id, user.id);
      const rider = await makeRider(label, 'daring');
      await assignRider(rider.id, horse.id);

      // Groomed together on an earlier day, so the pair has its record: today is a coming day,
      // then a done day.
      await groomHorse({ horseId: horse.id, now: new Date(Date.now() - 36 * 60 * 60 * 1000) });
      const coming = await readFamiliarity(horse.id);
      expect(coming.status).toBe(200);
      await groomHorse({ horseId: horse.id });
      const done = await readFamiliarity(horse.id);
      expect(done.status).toBe(200);

      for (const res of [coming, done]) {
        const groomRow = res.body.data.relationships.find(r => r.staffType === 'groom');
        expect(groomRow.today.breakdown.map(line => line.key)).toEqual(['timeTogether', 'insecureFirstDays']);
        expect(JSON.stringify(groomRow.today)).not.toMatch(/personalit|suit|clash/i);
      }
      // The rider's row is not a groom's: its fit line stays.
      const riderRow = coming.body.data.relationships.find(r => r.staffType === 'rider');
      expect(riderRow.today.breakdown.map(line => line.key)).toContain('personalityClash');
    }
  });

  // Q-DESK-546 A (Equoria-07ymp fix round 1): the groom row must not give the fit away by any
  // other field either. A Nervous, Insecure horse earns +2 a day with a suiting (Patient) groom
  // and +0 with a clashing (Strict) one; the two rows must read the same.
  it('a suiting and a clashing groom on the same kind of horse read identically, gain included', async () => {
    const readsFor = async (label, personality, modifiers = traitsOf([], ['insecure'], [])) => {
      const horse = await makeHorse(label, { temperament: 'Nervous', modifiers });
      const groom = await makeGroom(label, personality);
      await createAssignment(groom.id, horse.id, user.id);
      await groomHorse({ horseId: horse.id, now: new Date(Date.now() - 36 * 60 * 60 * 1000) });
      const coming = await readFamiliarity(horse.id);
      await groomHorse({ horseId: horse.id });
      const done = await readFamiliarity(horse.id);
      const groomToday = res => {
        expect(res.status).toBe(200);
        return res.body.data.relationships.find(r => r.staffType === 'groom').today;
      };
      // The stored day still holds the real gain: rules and points are unchanged.
      const pair = await groomPair(horse.id, groom.id);
      return { coming: groomToday(coming), done: groomToday(done), storedGain: pair.lastDailyGain };
    };
    const suits = await readsFor('fitIdenticalSuits', 'patient');
    const clashes = await readsFor('fitIdenticalClashes', 'strict');

    // The mechanics still differ (so this test can tell a leak apart)...
    expect(suits.storedGain).toBe(2);
    expect(clashes.storedGain).toBe(0);
    // ...but what the owner reads does not.
    expect(suits.coming).toEqual(clashes.coming);
    expect(suits.done).toEqual(clashes.done);
    for (const today of [suits.coming, suits.done]) {
      expect(today).not.toHaveProperty('gain');
    }
    expect(suits.coming).toEqual({
      accrued: false,
      breakdown: [
        { key: 'timeTogether', label: 'Time together' },
        { key: 'insecureFirstDays', label: 'Insecure' },
      ],
    });

    // A line that exists only because of the pairing: Confident softens a clash, so it shows
    // only with the clashing groom. Withheld for both, with the gain (3 vs 2 stored).
    const confident = traitsOf(['confident'], [], []);
    const suitsConfident = await readsFor('fitIdenticalConfSuits', 'patient', confident);
    const clashesConfident = await readsFor('fitIdenticalConfClashes', 'strict', confident);
    expect(suitsConfident.storedGain).not.toBe(clashesConfident.storedGain);
    expect(suitsConfident.coming).toEqual(clashesConfident.coming);
    expect(suitsConfident.done).toEqual(clashesConfident.done);
    expect(clashesConfident.done).toEqual({
      accrued: true,
      breakdown: [{ key: 'timeTogether', label: 'Time together' }],
    });
  });

  it("shows the groom's preview only on a day the groom press would be accepted (Equoria-40uae)", async () => {
    const horse = await makeHorse('previewGate', { temperament: 'Nervous' });
    const groom = await makeGroom('previewGate', 'patient');
    await createAssignment(groom.id, horse.id, user.id);
    const groomToday = async () =>
      (await readFamiliarity(horse.id)).body.data.relationships.find(r => r.staffType === 'groom').today;

    // Groomed together on an earlier day, so the pair has its record.
    await groomHorse({ horseId: horse.id, now: new Date(Date.now() - 36 * 60 * 60 * 1000) });

    // Ungroomed today and the groom can work: the press would be accepted, so the preview shows.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain (it differs by
    // personality fit). Old contract: { accrued: false, gain: 3 }.
    const preview = await groomToday();
    expect(preview).toMatchObject({ accrued: false });
    expect(preview).not.toHaveProperty('gain');

    // The groom's fee is unpaid: the press would be refused, so there is no promise.
    await prisma.groom.update({ where: { id: groom.id }, data: { feeUnpaidSince: new Date() } });
    expect(await groomToday()).toBeNull();
    await prisma.groom.update({ where: { id: groom.id }, data: { feeUnpaidSince: null } });
    expect(await groomToday()).toMatchObject({ accrued: false });

    // The horse was already groomed today (an interaction exists): refused, no preview.
    await prisma.groomInteraction.create({
      data: {
        foalId: horse.id,
        groomId: groom.id,
        interactionType: 'groomHorse',
        duration: 0,
        bondingChange: 0,
        quality: 'good',
        timestamp: new Date(),
      },
    });
    expect(await groomToday()).toBeNull();
  });

  it('shows a person no longer assigned with their remembered score and no day to come', async () => {
    const horse = await makeHorse('readAway');
    const first = await makeRider('readAwayFirst');
    const second = await makeRider('readAwaySecond');
    await assignRider(first.id, horse.id);
    await prisma.horseRiderRelationship.updateMany({
      where: { horseId: horse.id, riderId: first.id },
      data: { score: 33, activeAssignmentDays: 16 },
    });
    await assignRider(second.id, horse.id);
    const res = await readFamiliarity(horse.id);
    expect(res.status).toBe(200);
    const away = res.body.data.relationships.find(r => r.staff.id === first.id);
    expect(away).toMatchObject({
      staffType: 'rider',
      isAssigned: false,
      score: 33,
      activeAssignmentDays: 16,
      today: null,
    });
  });

  it("after the nightly pass the rider shows today's gain as accrued", async () => {
    const horse = await makeHorse('readNight');
    const rider = await makeRider('readNight');
    await assignRider(rider.id, horse.id);
    await accrueAssignedStaffFamiliarity({ now: new Date() });
    const res = await readFamiliarity(horse.id);
    const view = res.body.data.relationships.find(r => r.staff.id === rider.id);
    // Q-DESK-505 + q164 (Equoria-tj2j9): the owner's read carries each line's words, never its points
    // (old contract: the line carried points 2).
    expect(view.today).toEqual({
      accrued: true,
      gain: 2,
      breakdown: [{ key: 'timeTogether', label: 'Time together' }],
    });
    expect((await riderPair(horse.id, rider.id)).lastAccruedGameDay).toBe(gameDayIndex(new Date()));
  });

  it("another player's horse answers 404, and the read needs a login", async () => {
    const horse = await makeHorse('readPrivate');
    expect((await readFamiliarity(horse.id, otherToken)).status).toBe(404);
    const anonymous = await request(app).get(`/api/v1/horses/${horse.id}/staff-familiarity`).set('Origin', ORIGIN);
    expect(anonymous.status).toBe(401);
  });
});
