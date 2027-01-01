/**
 * Horse Prestige and the Prestige Event Ledger (Equoria-jyf8c, audit COMP-04).
 *
 * Old contract (compete2, q255): placeholder numbers, 10/6/4 + 5 for a field of
 * 10+ + 5 for every win after the first, projected from CompetitionResult rows.
 * New ruling (owner Q-3F-3 and Q-3F-3-FINAL, 2026-12-04): the competition bible
 * vol 13 V6 formula, a 5-horse/5-owner validity gate, an overall repeat-win
 * streak bonus min(3, streak - 1) after rounding, recorded in a durable ledger at
 * settlement, post-launch results only. The literals below are the ruled numbers.
 *
 * Real DB: the ledger writer runs in a real transaction against real horse and
 * show rows; the history route is the real one.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import config from '../../../config/config.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  computeHorsePrestige,
  horsePrestigeByDiscipline,
  recordHorsePrestigeTx,
  scoreHorsePrestigeEvent,
} from '../services/horsePrestige.mjs';

const prefix = 'TestFixture-jyf8c';
const tag = () => randomBytes(4).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const cleanup = createCleanupTracker();
let owner;
let token;

async function makeHorse() {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-06-15'),
      age: 7,
      userId: owner.id,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

async function makeShow({ discipline = 'Dressage', level = 1 } = {}) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${tag()}`,
      discipline,
      entryFee: 0,
      levelMin: level,
      levelMax: level,
      prize: 0,
      runDate: new Date(),
      status: 'completed',
    },
  });
  showIds.push(show.id);
  return show;
}

/** A field of `size` horses: `horseId` places `placement`; `owners` distinct owners. */
function fieldOf(horseId, placement, size, owners) {
  const field = [{ horseId, ownerId: 'ownerA', placement }];
  for (let i = 1; i < size; i++) {
    field.push({
      horseId: -i,
      ownerId: `owner${i % owners === 0 ? 'A' : i % owners}`,
      placement: i < placement ? i : i + 1,
    });
  }
  return field;
}

let clock = Date.parse('2026-12-20T03:00:00.000Z');
async function settle(horse, show, field) {
  clock += 60 * 60 * 1000;
  const settledAt = new Date(clock);
  return prisma.$transaction(tx => recordHorsePrestigeTx(tx, { show, field, horseId: horse.id, settledAt }));
}

const ledgerOf = horseId =>
  prisma.$queryRaw`SELECT * FROM "horse_prestige_events" WHERE "horseId" = ${horseId} ORDER BY "id"`;

beforeAll(async () => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResults');
  // Ledger rows cascade with their show and horse.
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag()}`,
      email: `${prefix}-${tag()}@example.com`,
      password: 'irrelevant-hash',
      firstName: 'Prestige',
      lastName: 'Owner',
    },
  });
  userIds.push(owner.id);
  token = jwt.sign({ id: owner.id, role: owner.role }, config.jwtSecret, { expiresIn: '1h' });
}, 60000);

afterAll(() => cleanup.run(), 60000);

const base = {
  placement: 1,
  fieldSize: 5,
  distinctOwnerCount: 5,
  eventLevel: 1,
  eventClass: 'regular',
  streakBefore: 0,
};
const award = over => scoreHorsePrestigeEvent({ ...base, ...over });

describe('V6 Prestige formula (pure)', () => {
  it('placement base 10/6/4, nothing below 3rd', () => {
    expect([1, 2, 3, 4, 9].map(placement => award({ placement }).basePrestige)).toEqual([10, 6, 4, 0, 0]);
  });

  it('validity gate: 4 horses, or 5 horses with 4 owners, earn nothing; 5/5 earns', () => {
    expect(award({ fieldSize: 4, distinctOwnerCount: 4 })).toMatchObject({
      prestigeValid: false,
      prestigeAwarded: 0,
      fieldWeight: null,
    });
    expect(award({ fieldSize: 5, distinctOwnerCount: 4 })).toMatchObject({ prestigeValid: false, prestigeAwarded: 0 });
    expect(award({ fieldSize: 5, distinctOwnerCount: 5 })).toMatchObject({ prestigeValid: true, prestigeAwarded: 10 });
  });

  it('field weight boundaries 7/8/12/13/20/21/35/36/50/51', () => {
    const weights = [5, 7, 8, 12, 13, 20, 21, 35, 36, 50, 51, 500].map(fieldSize => award({ fieldSize }).fieldWeight);
    expect(weights).toEqual([1, 1, 1.1, 1.1, 1.25, 1.25, 1.45, 1.45, 1.65, 1.65, 1.8, 1.8]);
  });

  it('level weight 1 + 0.04 per level, capped at 1.40 from level 11', () => {
    expect([1, 2, 8, 10, 11, 20].map(eventLevel => award({ eventLevel }).levelWeight)).toEqual([
      1, 1.04, 1.28, 1.36, 1.4, 1.4,
    ]);
  });

  it('each event class weight, and an unknown class is refused', () => {
    const classes = [
      'regular',
      'seasonalEvent',
      'qualifier',
      'championship',
      'prestigeInvitational',
      'registryChampionship',
      'seasonalChampionship',
    ];
    expect(classes.map(eventClass => award({ eventClass }).eventClassWeight)).toEqual([
      1, 1.25, 1.35, 1.65, 1.75, 1.75, 2,
    ]);
    expect(() => award({ eventClass: 'clubShowcase' })).toThrow(/Unknown Prestige event class/);
  });

  it('rounds half up: the bible worked examples A-D', () => {
    expect(award({ fieldSize: 40 }).basePrestige).toBe(17); // 16.5 -> 17
    expect(award({ eventLevel: 8 }).basePrestige).toBe(13); // 12.8
    expect(award({ eventLevel: 8, eventClass: 'championship' }).basePrestige).toBe(21); // 21.12
    expect(award({ fieldSize: 40, eventClass: 'seasonalChampionship' }).basePrestige).toBe(33);
  });

  it('repeat-win bonus is added after rounding: +0/+1/+2/+3/+3', () => {
    expect([0, 1, 2, 3, 7].map(streakBefore => award({ fieldSize: 40, streakBefore }).prestigeAwarded)).toEqual([
      17, 18, 19, 20, 20,
    ]);
  });
});

describe('Prestige Event Ledger (real DB)', () => {
  it('streak counts wins across disciplines; a valid non-win resets it; an invalid field does neither', async () => {
    const horse = await makeHorse();
    const disciplines = ['Dressage', 'Show Jumping', 'Racing', 'Dressage'];
    const awards = [];
    for (const discipline of disciplines) {
      const show = await makeShow({ discipline });
      awards.push(await settle(horse, show, fieldOf(horse.id, 1, 5, 5)));
    }
    expect(awards).toEqual([10, 11, 12, 13]);
    // Invalid field (5 horses, 4 owners): a win and a loss both leave the streak at 4.
    expect(await settle(horse, await makeShow(), fieldOf(horse.id, 1, 5, 4))).toBe(0);
    expect(await settle(horse, await makeShow(), fieldOf(horse.id, 4, 6, 3))).toBe(0);
    expect(await settle(horse, await makeShow(), fieldOf(horse.id, 1, 5, 5))).toBe(13); // streak 5: +3 cap
    expect(await settle(horse, await makeShow(), fieldOf(horse.id, 2, 5, 5))).toBe(6); // valid 2nd resets
    expect(await settle(horse, await makeShow(), fieldOf(horse.id, 1, 5, 5))).toBe(10); // fresh streak: +0

    const rows = await ledgerOf(horse.id);
    expect(rows.map(r => [r.prestigeValid, r.streakBefore, r.streakAfter])).toEqual([
      [true, 0, 1],
      [true, 1, 2],
      [true, 2, 3],
      [true, 3, 4],
      [false, 4, 4],
      [false, 4, 4],
      [true, 4, 5],
      [true, 5, 0],
      [true, 0, 1],
    ]);
    expect(rows[0]).toMatchObject({
      eventClass: 'regular',
      eventLevel: 1,
      fieldSize: 5,
      distinctOwnerCount: 5,
      placementBase: 10,
      showType: 'ridden',
    });

    const total = 10 + 11 + 12 + 13 + 13 + 6 + 10;
    expect(await computeHorsePrestige(horse.id)).toBe(total);
    const byDiscipline = await horsePrestigeByDiscipline(horse.id);
    expect(byDiscipline.reduce((sum, d) => sum + d.prestige, 0)).toBe(total);
    expect(byDiscipline.find(d => d.discipline === 'Show Jumping').prestige).toBe(11);
  });

  it('a withdrawn horse gets no row and is not in the field', async () => {
    const horse = await makeHorse();
    const withdrawn = await makeHorse();
    const show = await makeShow();
    const field = [...fieldOf(horse.id, 1, 5, 5), { horseId: withdrawn.id, ownerId: 'ownerZ', placement: null }];
    expect(await settle(withdrawn, show, field)).toBeNull();
    expect(await settle(horse, show, field)).toBe(10);
    expect(await ledgerOf(withdrawn.id)).toHaveLength(0);
    expect((await ledgerOf(horse.id))[0].fieldSize).toBe(5);
    // A field of 4 that a withdrawal shrank from 5 is invalid.
    const small = await makeShow();
    const shrunk = [...fieldOf(horse.id, 1, 4, 4), { horseId: withdrawn.id, ownerId: 'ownerZ', placement: null }];
    expect(await settle(horse, small, shrunk)).toBe(0);
  });

  it('a replayed settlement writes nothing more and does not advance the streak', async () => {
    const horse = await makeHorse();
    const show = await makeShow();
    expect(await settle(horse, show, fieldOf(horse.id, 1, 5, 5))).toBe(10);
    expect(await settle(horse, show, fieldOf(horse.id, 1, 5, 5))).toBeNull();
    const rows = await ledgerOf(horse.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].streakAfter).toBe(1);
  });

  it("the award is fixed at settlement: the show's level, not the horse's level later", async () => {
    const horse = await makeHorse();
    const show = await makeShow({ level: 8 });
    expect(await settle(horse, show, fieldOf(horse.id, 1, 5, 5))).toBe(13);
    await prisma.show.update({ where: { id: show.id }, data: { levelMin: 20, levelMax: 20 } });
    await prisma.horse.update({ where: { id: horse.id }, data: { speed: 100, stamina: 100 } });
    expect(await computeHorsePrestige(horse.id)).toBe(13);
  });

  it('results already in the database before the ledger earn nothing (no backfill)', async () => {
    const horse = await makeHorse();
    const show = await makeShow();
    await prisma.competitionResult.create({
      data: {
        horseId: horse.id,
        showId: show.id,
        score: 90,
        placement: 1,
        discipline: 'Dressage',
        runDate: new Date(),
        showName: show.name,
      },
    });
    expect(await computeHorsePrestige(horse.id)).toBe(0);
  });

  it("the horse's competition history reports the ledger total", async () => {
    const horse = await makeHorse();
    // A settlement writes the result and its ledger row together.
    for (const [placement, size] of [
      [1, 40],
      [3, 5],
    ]) {
      const show = await makeShow();
      await prisma.competitionResult.create({
        data: {
          horseId: horse.id,
          showId: show.id,
          score: 80,
          placement,
          discipline: 'Dressage',
          runDate: new Date(),
          showName: show.name,
        },
      });
      await settle(horse, show, fieldOf(horse.id, placement, size, 5));
    }
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}/competition-history`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.statistics.prestige).toBe(17 + 4);
  });
});
// title probe
