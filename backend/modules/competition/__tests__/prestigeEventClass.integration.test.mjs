/**
 * Equoria-jyf8c.3: a settled show pays Horse Prestige by the event class stored on it, and
 * its ledger rows keep the class, the weight and the occurrence key (bible vol 13 V6).
 * Before, every show settled as regular, and a ledger row is never rewritten.
 *
 * Only the game sets a class: a player's or a club's show is regular whatever the request
 * says, and one that holds a class anyway fails its settlement.
 *
 * The Parades the game opens for a month's theme are its Seasonal Events, so they pay x1.25
 * (bible vol 13, "Game-run Seasonal Event"; Equoria-ro4f9). A club's Parade stays regular.
 *
 * Real run, real routes, real database, no mocks. Each show has five new horses of five
 * owners, so the field is valid, its weight is 1.00 and no win is a repeat.
 *
 * Exclusive: it commits Championship titles, which change the gold frame for every horse in the
 * game while they stand (Equoria-3siaj.9).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { registryBreedFor } from '../../../__tests__/helpers/schemaRows.mjs';
import { recordHorsePrestigeTx } from '../../horses/index.mjs';
import { createEventParade } from '../shows/eventParadeService.mjs';
import { openThemeParades } from '../shows/themeParadeService.mjs';
import { createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-jyf8c3';
const uid = () => randomBytes(5).toString('hex');
const hourMs = 60 * 60 * 1000;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const fx = createRunOwnerFixtures(prefix);
const themeIds = [];

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  try {
    await fx.cleanup();
  } finally {
    await prisma.seasonalTheme.deleteMany({ where: { id: { in: themeIds } } });
  }
}, 120000);

/** The show's ledger rows with their event facts, best placing first. */
const eventLedgerOf = showId => prisma.$queryRaw`
  SELECT "horseId", "placement", "eventClass", "eventClassWeight"::float8 AS "eventClassWeight",
         "prestigeOccurrenceKey", "prestigeAwarded"
  FROM "horse_prestige_events" WHERE "showId" = ${showId} ORDER BY "placement"`;

const eventOf = id =>
  prisma.show.findUnique({ where: { id }, select: { prestigeEventClass: true, prestigeOccurrenceKey: true } });

/** Every horse of the field has a row with this class, weight and key, paying `awards`. */
async function expectSettledAs(show, { eventClass, weight, occurrenceKey, awards }) {
  const rows = await eventLedgerOf(show.id);
  expect(rows).toEqual(
    show.horses.map((horse, i) => ({
      horseId: horse.id,
      placement: i + 1,
      eventClass,
      eventClassWeight: weight,
      prestigeOccurrenceKey: occurrenceKey,
      prestigeAwarded: awards[i] ?? 0,
    })),
  );
  return rows;
}

/** Enter five new horses of five owners in an open show, best first, and close it an hour ago. */
async function fillAndClose(kind, id) {
  const horses = [];
  for (const [i, player] of (await fx.makePlayers(5)).entries()) {
    const horse = await fx.makeHorse(player, 95 - i * 13);
    await fx.enter(kind, id, player, horse);
    horses.push(horse);
  }
  const closeDate = new Date(Date.now() - hourMs);
  const openDate = new Date(closeDate.getTime() - 7 * 24 * hourMs);
  await prisma.show.update({ where: { id }, data: { openDate, closeDate, runDate: closeDate } });
  return { kind, id, horses };
}

/**
 * Make a due show one the game created for an event: no host, no creator, a class and a key.
 * Each call has its own key (one Championship per event and level, Equoria-0p4lt). Every
 * Registry show of this file is made here, so the breed it will need goes in one place.
 */
async function makeGameEvent(show, eventClass) {
  const occurrenceKey = `${eventClass}/${prefix}-${uid()}`;
  await prisma.show.update({
    where: { id: show.id },
    data: {
      hostUserId: null,
      createdByUserId: null,
      prestigeEventClass: eventClass,
      prestigeOccurrenceKey: occurrenceKey,
      ...(await registryBreedFor(eventClass)),
    },
  });
  return occurrenceKey;
}

// All seven classes: 10, 6 and 4 by the class weight, halves rounded up.
const classPay = [
  ['regular', 1, [10, 6, 4]],
  ['seasonalEvent', 1.25, [13, 8, 5]],
  ['qualifier', 1.35, [14, 8, 5]],
  ['championship', 1.65, [17, 10, 7]],
  ['prestigeInvitational', 1.75, [18, 11, 7]],
  ['registryChampionship', 1.75, [18, 11, 7]],
  ['seasonalChampionship', 2, [20, 12, 8]],
];

describe('a show the game created settles with its own class', () => {
  it.each([
    ...['ridden', 'conformation'].flatMap(kind => classPay.map(pay => [kind, ...pay])),
    ['parade', ...classPay[1]],
  ])(
    '%s, %s: weight %s',
    async (kind, eventClass, weight, awards) => {
      const show = await fx.dueShow(kind);
      const occurrenceKey = await makeGameEvent(show, eventClass);
      expect(await fx.runShow(show)).toBeNull();
      await expectSettledAs(show, { eventClass, weight, occurrenceKey, awards });
    },
    120000,
  );

  it('settling it again adds and changes nothing', async () => {
    const show = await fx.dueShow('ridden');
    const occurrenceKey = await makeGameEvent(show, 'championship');
    expect(await fx.runShow(show)).toBeNull();
    const settled = { eventClass: 'championship', weight: 1.65, occurrenceKey, awards: [17, 10, 7] };
    const before = await expectSettledAs(show, settled);

    expect(await fx.runShow(show)).toBeNull();
    const row = await prisma.show.findUnique({ where: { id: show.id } });
    const field = show.horses.map((horse, i) => ({
      horseId: horse.id,
      ownerId: show.players[i].id,
      placement: i + 1,
    }));
    for (const { horseId } of field) {
      const replayed = await prisma.$transaction(tx =>
        recordHorsePrestigeTx(tx, { show: row, field, horseId, settledAt: new Date() }),
      );
      expect(replayed).toBeNull();
    }
    expect(await expectSettledAs(show, settled)).toEqual(before);
  }, 120000);
});

describe("the Parades of the month's theme are Seasonal Events (Equoria-ro4f9)", () => {
  // The months of 2033 belong to this file.
  async function publishTheme(monthKey, paradeDisciplines = []) {
    const theme = await prisma.seasonalTheme.create({
      data: {
        monthKey,
        name: `${prefix} ${uid()}`,
        status: 'published',
        publishedAt: new Date(),
        paradeDisciplines,
        paradeEntryFee: 0,
      },
    });
    themeIds.push(theme.id);
  }

  it('the set the game opens on the 1st holds the class and a key per discipline, and pays x1.25', async () => {
    await publishTheme('2033-01', ['Dressage', 'Racing', 'Dressage']);
    // 00:04 Eastern on January 1, 2033.
    const { opened } = await openThemeParades({ now: new Date('2033-01-01T05:04:00.000Z') });
    fx.ids.show.push(...opened.map(show => show.id));
    const events = await Promise.all(opened.map(show => eventOf(show.id)));
    const keys = ['Dressage', 'Racing', 'Dressage'].map(name => `seasonalEvent/2033-01-01/parade/${name}`);
    expect(events).toEqual(keys.map(key => ({ prestigeEventClass: 'seasonalEvent', prestigeOccurrenceKey: key })));

    const show = await fillAndClose('parade', opened[0].id);
    expect(await fx.runShow(show)).toBeNull();
    await expectSettledAs(show, {
      eventClass: 'seasonalEvent',
      weight: 1.25,
      occurrenceKey: keys[0],
      awards: [13, 8, 5],
    });
  }, 120000);

  it('the key holds the Eastern opening date, for a theme published late in the month', async () => {
    await publishTheme('2033-03');
    // 22:00 Eastern on March 31, already April 1 in UTC.
    const show = await createEventParade(
      { name: `${prefix}-late-${uid()}`, discipline: 'Show Jumping', entryFee: 0 },
      { now: new Date('2033-04-01T02:00:00.000Z') },
    );
    fx.ids.show.push(show.id);
    expect(await eventOf(show.id)).toEqual({
      prestigeEventClass: 'seasonalEvent',
      prestigeOccurrenceKey: 'seasonalEvent/2033-03-31/parade/Show Jumping',
    });
  });
});

describe('a player or a club cannot give a show a class', () => {
  const claimed = { prestigeEventClass: 'championship', prestigeOccurrenceKey: 'championship/claimed' };

  async function post(user, path, body) {
    const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    return request(app)
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ name: `${prefix}-${uid()}`, discipline: 'Dressage', entryFee: 0, ...claimed, ...body });
  }

  /** The created show is stored as regular, says nothing of a class, and settles as regular. */
  async function expectRegular(res, kind) {
    expect(res.status).toBe(201);
    const { id } = res.body.data.show;
    fx.ids.show.push(id);
    expect(JSON.stringify(res.body)).not.toMatch(/prestigeEventClass|prestigeOccurrenceKey|championship\/claimed/);
    expect(await eventOf(id)).toEqual({ prestigeEventClass: 'regular', prestigeOccurrenceKey: null });

    const show = await fillAndClose(kind, id);
    expect(await fx.runShow(show)).toBeNull();
    await expectSettledAs(show, { eventClass: 'regular', weight: 1, occurrenceKey: null, awards: [10, 6, 4] });
  }

  it('a player show that asks for one is regular', async () => {
    const host = await fx.makePlayer();
    await expectRegular(await post(host, '/api/v1/shows/create', {}), 'ridden');
  }, 120000);

  it.each([
    ['regular', 'ridden'],
    ['showcase', 'ridden'],
    ['championship', 'ridden'],
    ['regular', 'parade'],
  ])(
    'a club show that asks for one is regular: %s, %s',
    async (kind, showType) => {
      const president = await fx.makePlayer();
      const club = await prisma.club.create({
        data: {
          name: `${prefix}-club-${uid()}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'jyf8c.3 event class test club',
          leaderId: president.id,
          treasuryBalance: 100_000,
        },
      });
      fx.ids.club.push(club.id);
      await prisma.clubMembership.create({ data: { clubId: club.id, userId: president.id, role: 'president' } });
      const res = await post(president, '/api/v1/shows/club', { clubId: club.id, kind, showType });
      await expectRegular(res, showType);
      const { id } = res.body.data.show;
      expect(await prisma.show.findUnique({ where: { id }, select: { clubShowKind: true, showType: true } })).toEqual({
        clubShowKind: kind,
        showType,
      });
    },
    120000,
  );

  // The database accepts such a row, so the settlement is what refuses it.
  it.each(['ridden', 'club', 'conformation'])(
    'a class on a %s show somebody made fails its settlement instead of paying',
    async kind => {
      const show = await fx.dueShow(kind);
      await prisma.show.update({
        where: { id: show.id },
        data: { prestigeEventClass: 'championship', prestigeOccurrenceKey: `championship/${prefix}-${uid()}` },
      });
      expect((await fx.runShow(show))?.message).toMatch(/player or a club/);
      expect(await eventLedgerOf(show.id)).toEqual([]);
    },
    120000,
  );
});
