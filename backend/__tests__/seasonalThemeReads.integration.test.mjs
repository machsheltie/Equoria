/**
 * Equoria-4m2ca.9.1: the seasonal reads behind the Seasonal Events page. The coming-up strip
 * names the next theme-show opening day and the dated crafts (Q-DESK-906 A, 582, 587), and
 * GET /api/v1/competition/theme-shows lists the open theme shows. Real app, auth and database,
 * no mocks. The year 2111 belongs to this file.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { allTackItems, authoredTackName } from '../modules/economy/index.mjs';
import { getThemeShows } from '../modules/competition/services/themeShowList.mjs';
import { getSeasonalComingUp } from '../app/queries/seasonalComingUpQuery.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-4m2ca91';
const piece = allTackItems().find(item => item.category === 'saddle');
const cleanup = createCleanupTracker();
let player;
let position = 1;

const uid = () => randomBytes(5).toString('hex');
/** Eastern standard time (January) unless the offset says summer. */
const est = (date, time = '12:00:00') => new Date(`${date}T${time}-05:00`);
const edt = (date, time = '12:00:00') => new Date(`${date}T${time}-04:00`);
const comingUp = now => getSeasonalComingUp(player.id, { now });

async function clearFixtures() {
  const mine = { theme: { name: { startsWith: prefix } } };
  await prisma.seasonalCraft.deleteMany({ where: mine });
  await prisma.seasonalThemeShow.deleteMany({ where: mine });
  await prisma.show.deleteMany({ where: { name: { startsWith: prefix } } });
  await prisma.seasonalTheme.deleteMany({ where: { name: { startsWith: prefix } } });
}

const makeTheme = (monthKey, data = {}) =>
  prisma.seasonalTheme.create({
    data: {
      monthKey,
      name: `${prefix} ${monthKey}`,
      status: 'published',
      publishedAt: new Date(),
      ...data,
    },
  });

const makeRow = (themeId, data = {}) =>
  prisma.seasonalThemeShow.create({
    data: {
      themeId,
      openingDay: 15,
      showType: 'ridden',
      discipline: 'Dressage',
      position: position++,
      levelMin: 1,
      levelMax: 5,
      entryFee: 100,
      ...data,
    },
  });

/** A show as the opener will make it: the game's own, of the class seasonalEvent. */
const makeShow = (extra = {}) => {
  const name = `${prefix}-${uid()}`;
  return prisma.show.create({
    data: {
      name,
      discipline: 'Dressage',
      showType: 'ridden',
      levelMin: 1,
      levelMax: 5,
      entryFee: 100,
      prize: 1000,
      status: 'open',
      openDate: est('2111-01-31'),
      closeDate: est('2111-02-07', '00:04:00'),
      runDate: est('2111-02-07', '00:04:00'),
      prestigeEventClass: 'seasonalEvent',
      prestigeOccurrenceKey: `seasonalEvent/${name}`,
      ...extra,
    },
  });
};

/** A row already opened on a show of its own. */
async function openedRow(themeId, show = {}, row = {}) {
  const made = await makeShow(show);
  await makeRow(themeId, {
    showId: made.id,
    openingDay: 1,
    showType: made.showType,
    discipline: made.discipline,
    ...row,
  });
  return made;
}

beforeAll(async () => {
  const suffix = uid();
  player = await prisma.user.create({
    data: {
      email: `${prefix}-${suffix}@test.com`.toLowerCase(),
      username: `${prefix}-${suffix}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Theme',
      lastName: 'Reads',
      emailVerified: true,
    },
  });
  cleanup.add(clearFixtures, 'rows, crafts, shows and themes');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: player.id } }), 'user');
});

beforeEach(clearFixtures);
afterAll(() => cleanup.run(), 60_000);

describe('the next theme-show opening day', () => {
  it('is the 15th until it begins, Eastern', async () => {
    const { id } = await makeTheme('2111-05');
    await makeRow(id);
    expect((await comingUp(edt('2111-05-01', '00:00:00'))).nextShowDay).toBe('2111-05-15');
    expect((await comingUp(edt('2111-05-14', '23:59:59'))).nextShowDay).toBe('2111-05-15');
    expect((await comingUp(edt('2111-05-15', '00:00:00'))).nextShowDay).toBeNull();
  });

  it('is not named for a draft theme or for next month', async () => {
    const draft = await makeTheme('2111-05', { status: 'draft', publishedAt: null });
    await makeRow(draft.id);
    await makeRow((await makeTheme('2111-06')).id);
    expect((await comingUp(edt('2111-05-10'))).nextShowDay).toBeNull();
  });

  it('is named only for ridden rows of day 15 that have not opened', async () => {
    const { id } = await makeTheme('2111-05');
    await makeRow(id, { openingDay: 1 });
    await makeRow(id, { showType: 'conformation' });
    await makeRow(id, { showType: 'parade' });
    await openedRow(id, {}, { openingDay: 15 });
    expect((await comingUp(edt('2111-05-10'))).nextShowDay).toBeNull();
  });
});

describe('the crafts', () => {
  const makeCraft = (themeId, name, startsOn, endsOn) =>
    prisma.seasonalCraft.create({
      data: { themeId, name, details: `${name} details`, startsOn, endsOn },
    });
  const names = async now => (await comingUp(now)).crafts.map(craft => craft.name);

  it('are there from seven days before the first day through the last, Eastern', async () => {
    const { id } = await makeTheme('2111-06');
    await makeCraft(id, 'Ribbons', '2111-06-20', '2111-06-25');
    expect(await names(edt('2111-06-12', '23:59:59'))).toEqual([]);
    expect(await names(edt('2111-06-13', '00:00:00'))).toEqual(['Ribbons']);
    expect(await names(edt('2111-06-25', '23:59:59'))).toEqual(['Ribbons']);
    expect(await names(edt('2111-06-26', '00:00:00'))).toEqual([]);
  });

  it('are chosen by date over a month change, first day first, names and dates only', async () => {
    const { id } = await makeTheme('2111-06');
    await makeCraft(id, 'Lanterns', '2111-07-02', '2111-07-04');
    await makeCraft(id, 'Garlands', '2111-06-28', '2111-07-05');
    await makeCraft(id, 'Sashes', '2111-07-02', '2111-07-03');
    expect((await comingUp(edt('2111-07-03'))).crafts).toStrictEqual(
      [
        ['Garlands', '2111-06-28', '2111-07-05'],
        ['Lanterns', '2111-07-02', '2111-07-04'],
        ['Sashes', '2111-07-02', '2111-07-03'],
      ].map(([name, startsOn, endsOn]) => ({ name, details: `${name} details`, startsOn, endsOn })),
    );
  });

  it('of a draft theme are never there', async () => {
    const { id } = await makeTheme('2111-06', { status: 'draft', publishedAt: null });
    await makeCraft(id, 'Ribbons', '2111-06-20', '2111-06-25');
    expect(await names(edt('2111-06-21'))).toEqual([]);
  });
});

describe('the theme shows', () => {
  const keys = [
    'discipline',
    'entryFee',
    'lastEntryDay',
    'levelMax',
    'levelMin',
    'materialName',
    'name',
    'pieceName',
    'prize',
    'showId',
    'showType',
    'themeName',
  ];
  /** Other suites' rows share the database: only this file's shows are asserted on. */
  const listed = async now => (await getThemeShows({ now })).filter(show => show.name.startsWith(prefix));

  it("lists a January 31 set on February 3 under January's theme and material", async () => {
    const january = await makeTheme('2111-01', { craftingMaterial: 'amberBeads' });
    await makeTheme('2111-02', { craftingMaterial: 'pearlThread' });
    const show = await openedRow(january.id, {}, { prizeItemId: piece.id });
    expect(await listed(est('2111-02-03'))).toStrictEqual([
      {
        showId: show.id,
        name: show.name,
        themeName: january.name,
        showType: 'ridden',
        discipline: 'Dressage',
        levelMin: 1,
        levelMax: 5,
        entryFee: 100,
        prize: 1000,
        // The close at 00:04 on the 7th leaves the 6th as the last day of entry.
        lastEntryDay: '2111-02-06',
        pieceName: authoredTackName(piece.id),
        materialName: 'Amber Beads',
      },
    ]);
  });

  it('takes a daytime close as its own last day, and a Parade without a piece', async () => {
    const { id } = await makeTheme('2111-01');
    const parade = await openedRow(id, {
      showType: 'parade',
      prize: 0,
      closeDate: est('2111-02-07', '15:00:00'),
      prestigeEventClass: 'regular',
      prestigeOccurrenceKey: null,
    });
    expect(await listed(est('2111-02-07', '14:59:59'))).toMatchObject([
      { showId: parade.id, lastEntryDay: '2111-02-07', pieceName: null },
    ]);
    expect(await listed(est('2111-02-07', '15:00:00'))).toEqual([]);
  });

  it('never lists cancelled, closed, ordinary, club or major-event shows', async () => {
    const { id } = await makeTheme('2111-01');
    await openedRow(id, { status: 'cancelled' });
    await openedRow(id, { status: 'completed' });
    await openedRow(id, { closeDate: est('2111-02-03', '12:00:00') });
    await openedRow(id, { prestigeEventClass: 'regular', prestigeOccurrenceKey: null });
    await openedRow(id, { createdByClubId: 1 });
    await openedRow(id, { createdByUserId: player.id });
    await openedRow(id, { prestigeEventClass: 'championship' });
    await makeShow(); // a show no row opened
    expect(await listed(est('2111-02-03'))).toEqual([]);
  });

  it('leaks nothing of an unopened row, a winner or what was given', async () => {
    const theme = await makeTheme('2111-05');
    await makeRow(theme.id, {
      discipline: 'Secret Discipline',
      entryFee: 98765,
      prizeItemId: piece.id,
    });
    await openedRow(
      theme.id,
      { closeDate: est('2111-05-20') },
      { winnerUserId: player.id, winnerHorseId: 77, winnerHorseName: 'SecretWinner' },
    );

    const strip = await comingUp(edt('2111-05-10'));
    expect(Object.keys(strip).sort()).toEqual([
      'crafts',
      'materialName',
      'nextShowDay',
      'showDays',
      'themeEndsOn',
      'themeName',
      'today',
      'weekEndsOn',
    ]);
    const shows = await listed(edt('2111-05-10'));
    expect(shows).toHaveLength(1);
    expect(Object.keys(shows[0]).sort()).toEqual(keys);
    for (const answer of [strip, shows]) {
      const text = JSON.stringify(answer);
      for (const secret of ['Secret Discipline', '98765', 'SecretWinner', player.id]) {
        expect(text).not.toContain(secret);
      }
    }
    expect(JSON.stringify(strip)).not.toContain(authoredTackName(piece.id));
    expect(shows[0].pieceName).toBeNull();
  });
});

describe('GET /api/v1/competition/theme-shows', () => {
  const path = '/api/v1/competition/theme-shows';

  it('needs a signed-in player', async () => {
    const res = await request(app).get(path).set('Origin', origin);
    expect(res.status).toBe(401);
  });

  it('answers the open theme shows, not to be stored', async () => {
    const { id } = await makeTheme('2111-01');
    const show = await openedRow(id);
    const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
    const res = await request(app).get(path).set('Origin', origin).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body.success).toBe(true);
    expect(res.body.data.find(entry => entry.showId === show.id)).toMatchObject({
      name: show.name,
      lastEntryDay: '2111-02-06',
    });
  });
});
// title probe
