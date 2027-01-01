/**
 * Equoria-jyf8c.6: which Prestige ranks GET /api/v1/horses/:horseId/prestige sends, and to whom
 * (Q-DESK-850 A, Q-DESK-918 B). The highest rank of each kind of competition and overall, with
 * nothing about how it was reached. A rank that rests on a show still paying its placings is the
 * owner's alone until the last one is paid.
 *
 * Real database, real route, no mocks. The careers are seeded; every rank is written by the real
 * settlement writer or by the real catch-up, which is always handed its horses.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { checkMemory, createPrestigeStable, rankNamesOf } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { catchUpHorsePrestigeRanks, recordHorsePrestigeTx } from '../index.mjs';
import { shownPrestigeRanks } from '../services/horsePrestigeRanks.mjs';
import { championship, inHand, jumping, points, qualifier, settled } from './prestigeLedgerRows.mjs';

const fx = createPrestigeStable('TestFixture-jyf8c6');
let owner;
let visitor;

beforeAll(async () => {
  owner = await fx.makePlayer();
  visitor = await fx.makePlayer();
}, 60000);

afterEach(checkMemory);
afterAll(fx.cleanup, 120000);

const overall = rank => ({ showType: null, discipline: null, rank });
const dressage = rank => ({ showType: 'ridden', discipline: 'Dressage', rank });
const conformation = rank => ({ showType: 'conformation', discipline: 'Conformation', rank });
const parade = rank => ({ showType: 'parade', discipline: 'Parade', rank });

/** A horse with these results behind it and every rank they have earned. */
async function careerOf(...results) {
  const horse = await fx.makeHorse(owner);
  const eventIds = await fx.seed(horse, ...results);
  const { failed } = await catchUpHorsePrestigeRanks({ horseIds: [horse.id] });
  expect(failed).toEqual([]);
  return { horse, eventIds };
}

async function read(horse, user) {
  const res = await request(app)
    .get(`/api/v1/horses/${horse.id}/prestige`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: 'user' })}`);
  expect(res.status).toBe(200);
  return res.body;
}

/** The ranks each of them is sent; undefined when the field is left out. */
const ranksSeen = async horse => ({
  owner: (await read(horse, owner)).ranks,
  visitor: (await read(horse, visitor)).ranks,
});
const bothSee = ranks => ({ owner: ranks, visitor: ranks });

const showOf = async eventId =>
  (await prisma.horsePrestigeEvent.findUnique({ where: { id: eventId }, select: { showId: true } })).showId;
/** The show of this result has placings left to pay; `false` once the last one is paid. */
const setStillPaying = async (eventId, still = true) =>
  prisma.show.update({
    where: { id: await showOf(eventId) },
    data: { stagedOrdering: still ? [{ placement: 2 }] : Prisma.DbNull },
  });

describe('the ranks a horse holds', () => {
  it('none below 300 Prestige: no field at all', async () => {
    const { horse } = await careerOf(points(299));
    expect(await ranksSeen(horse)).toEqual(bothSee(undefined));
    expect(await read(horse, visitor)).toMatchObject({ total: 299 });
  });

  it('300 in Dressage: Recognized overall and in Dressage, and nothing else about them', async () => {
    const { horse } = await careerOf(points(300));
    expect(await ranksSeen(horse)).toEqual(bothSee([overall('recognized'), dressage('recognized')]));
    expect(JSON.stringify(await read(horse, visitor))).not.toMatch(
      /evidence|legendaryPath|reachedAt|rulesVersion|prestigeEventId|prestigeTotal|scopeKey|owner|breeder|username|userId/i,
    );
  });

  it('15 in Conformation Shows: a rank there and none overall', async () => {
    const { horse } = await careerOf(points(15, inHand));
    expect(await ranksSeen(horse)).toEqual(bothSee([conformation('recognized')]));
  });

  it('Parades under two riding disciplines: one rank for Parades', async () => {
    const { horse } = await careerOf(
      points(150, { showType: 'parade', discipline: 'Dressage' }),
      points(150, { showType: 'parade', discipline: 'Reining' }),
    );
    expect(await ranksSeen(horse)).toEqual(bothSee([overall('recognized'), parade('recognized')]));
  });

  it('several in one kind: only the highest, whatever order they were stored in', async () => {
    const { horse } = await careerOf(points(980), qualifier(1, { points: 20 }));
    // Accomplished comes before Recognized in the alphabet and shares its date.
    await prisma.horsePrestigeRank.updateMany({ where: { horseId: horse.id }, data: { reachedAt: settled(1) } });
    expect(await rankNamesOf(horse.id)).toEqual(expect.arrayContaining(['overall recognized', 'overall accomplished']));
    expect(await ranksSeen(horse)).toEqual(bothSee([overall('accomplished'), dressage('accomplished')]));
  });

  it('two horses read together keep their own', async () => {
    const [{ horse: first }, { horse: second }, { horse: third }] = [
      await careerOf(points(300)),
      await careerOf(points(15, inHand)),
      await careerOf(points(10)),
    ];
    const shown = await shownPrestigeRanks(prisma, [first.id, second.id, third.id]);
    expect(shown).toEqual(
      new Map([
        [first.id, [overall('recognized'), dressage('recognized')]],
        [second.id, [conformation('recognized')]],
      ]),
    );
  });
});

describe('a show that is still paying its placings', () => {
  it('its rank is the owner’s alone until the last placing is paid', async () => {
    const horse = await fx.makeHorse(owner);
    await fx.seed(horse, points(290));
    // The real settlement writer pays the winner first, while the others are still owed.
    const show = await prisma.show.create({
      data: {
        name: `TestFixture-jyf8c6-paying-${horse.id}`,
        discipline: 'Dressage',
        showType: 'ridden',
        entryFee: 0,
        levelMin: 1,
        levelMax: 1,
        prize: 0,
        runDate: new Date(),
        status: 'completed',
        stagedOrdering: [{ placement: 2 }],
      },
    });
    fx.ids.show.push(show.id);
    const field = [1, 2, 3, 4, 5].map(placement => ({
      horseId: placement === 1 ? horse.id : -placement,
      ownerId: `owner${placement}`,
      placement,
    }));
    await prisma.$transaction(tx =>
      recordHorsePrestigeTx(tx, { show, field, horseId: horse.id, settledAt: settled(10) }),
    );

    const reached = [overall('recognized'), dressage('recognized')];
    expect(await ranksSeen(horse)).toEqual({ owner: reached, visitor: undefined });
    expect(await read(horse, visitor)).toMatchObject({ total: 290 });

    await prisma.show.update({ where: { id: show.id }, data: { stagedOrdering: Prisma.DbNull } });
    expect(await ranksSeen(horse)).toEqual(bothSee(reached));
  });

  it('others still see the rank held before it', async () => {
    const { horse, eventIds } = await careerOf(points(980), championship(1, { points: 20 }));
    await setStillPaying(eventIds[1]);
    expect(await ranksSeen(horse)).toEqual({
      owner: [overall('accomplished'), dressage('accomplished')],
      visitor: [overall('recognized'), dressage('recognized')],
    });
  });

  it('a rank completed by a later, settled show rests on it too', async () => {
    const { horse, eventIds } = await careerOf(points(200), points(100));
    await setStillPaying(eventIds[0]);
    const reached = [overall('recognized'), dressage('recognized')];
    expect(await ranksSeen(horse)).toEqual({ owner: reached, visitor: undefined });
    await setStillPaying(eventIds[0], false);
    expect(await ranksSeen(horse)).toEqual(bothSee(reached));
  });

  it('two shows still paying: nothing resting on either is shown to others', async () => {
    // Recognized is completed by the first result, Accomplished by the second.
    const { horse, eventIds } = await careerOf(points(300), championship(1, { points: 700 }));
    await setStillPaying(eventIds[0]);
    await setStillPaying(eventIds[1]);
    const reached = [overall('accomplished'), dressage('accomplished')];
    expect(await ranksSeen(horse)).toEqual({ owner: reached, visitor: undefined });

    await setStillPaying(eventIds[0], false);
    expect(await ranksSeen(horse)).toEqual({
      owner: reached,
      visitor: [overall('recognized'), dressage('recognized')],
    });
  });

  it('a rank reached before it stays in view', async () => {
    const { horse, eventIds } = await careerOf(points(300), points(5, jumping));
    await setStillPaying(eventIds[1]);
    expect(await ranksSeen(horse)).toEqual(bothSee([overall('recognized'), dressage('recognized')]));
  });

  it('hides nothing of another horse read with it', async () => {
    const { horse: paying, eventIds } = await careerOf(points(300));
    const { horse: settledHorse } = await careerOf(points(300));
    await setStillPaying(eventIds[0]);
    const shown = await shownPrestigeRanks(prisma, [paying.id, settledHorse.id]);
    expect([...shown.keys()]).toEqual([settledHorse.id]);
  });
});

it('a rank outlives the show that completed it', async () => {
  const { horse, eventIds } = await careerOf(points(300));
  await prisma.show.delete({ where: { id: await showOf(eventIds[0]) } });
  expect(await read(horse, visitor)).toMatchObject({
    total: 0,
    byType: [],
    shows: [],
    ranks: [overall('recognized'), dressage('recognized')],
  });
});
// title probe
