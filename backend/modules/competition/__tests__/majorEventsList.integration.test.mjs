/**
 * GET /api/v1/competition/major-events and the major events on the open-show list
 * (Equoria-3siaj.6).
 *
 * Real app, JWT and database, no mocks. Other suites leave events open in the same database, so
 * every check names this file's own shows. The weeks opened here lie in 2036.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { competitionDateOfBirth } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { getMajorEvents } from '../services/majorEventsView.mjs';
import { openMajorEvents } from '../shows/majorEventService.mjs';
import { conformationScope, giveRank, majorEventColumns, riddenScope } from './helpers/prestigeRankFixtures.mjs';

const prefix = 'TestFixture-3siaj6';
const origin = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const uid = () => randomBytes(5).toString('hex');
// Sorts before every other suite's open show, so page one of the list holds these.
const closeDate = new Date(Date.now() + 5 * 24 * hourMs);
const runDate = new Date('2001-02-03T04:05:06.000Z');

const userIds = [];
const horseIds = [];
const showIds = [];
const cleanup = createCleanupTracker();

async function makeUser() {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${tag}@test.local`,
      username: `siaj6${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Program',
      lastName: 'Reader',
      money: 1000,
    },
  });
  userIds.push(user.id);
  return user;
}

const makeHorse = (userId, name, data = {}) =>
  createTestHorse(
    prisma,
    {
      name: `${prefix}-${name}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId,
      ...data,
    },
    horseIds,
  );

async function makeShow({ eventClass = null, showType = 'ridden', ...data } = {}) {
  const discipline = showType === 'conformation' ? 'Conformation' : 'Dressage';
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      showType,
      discipline,
      entryFee: 250,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      openDate: new Date(Date.now() - hourMs),
      closeDate,
      runDate,
      status: 'open',
      ...(eventClass ? majorEventColumns({ eventClass, showType, discipline }) : {}),
      ...data,
    },
  });
  showIds.push(show.id);
  return show;
}

const get = (user, path) =>
  request(app)
    .get(`/api/v1/competition${path}`)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: 'user' })}`);

async function eventFor(user, show) {
  const res = await get(user, '/major-events');
  expect(res.status).toBe(200);
  for (const week of res.body.data.weeks) {
    for (const line of week.lines) {
      const event = line.events.find(({ showId }) => showId === show.id);
      if (event) {
        return { week, line, event, text: res.text };
      }
    }
  }
  return null;
}

/** This file's own shows on the first page of the open-show list. */
async function listed(user, query = '') {
  const res = await get(user, `?limit=100&page=1${query}`);
  expect(res.status).toBe(200);
  return {
    text: res.text,
    own: new Map(res.body.data.filter(({ id }) => showIds.includes(id)).map(show => [show.id, show])),
  };
}

let player;
let rival;
let championship;
let qualifier;
let conformation;
let ordinary;
let unreadable;

beforeAll(async () => {
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horsePrestigeRank.deleteMany({ where: { horseId: { in: horseIds } } }), 'ranks');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  player = await makeUser();
  rival = await makeUser();
  championship = await makeShow({ eventClass: 'championship' });
  qualifier = await makeShow({ eventClass: 'qualifier', entryFee: 100 });
  conformation = await makeShow({ eventClass: 'championship', showType: 'conformation' });
  ordinary = await makeShow({ entryFee: 0, hostUserId: rival.id, createdByUserId: rival.id });
  unreadable = await makeShow({
    prestigeEventClass: 'championship',
    prestigeOccurrenceKey: `${prefix}-${uid()}`,
  });

  const moonflower = await makeHorse(player.id, 'Moonflower');
  const juniper = await makeHorse(player.id, 'Juniper');
  const theirs = await makeHorse(rival.id, 'Rival');
  const retired = await makeHorse(player.id, 'Retired', {
    age: 21,
    dateOfBirth: competitionDateOfBirth(21),
  });
  const otherDiscipline = await makeHorse(player.id, 'Jumper');
  const dressage = riddenScope('Dressage');
  await giveRank(moonflower.id, 'distinguished', dressage);
  await giveRank(juniper.id, 'recognized', dressage);
  await giveRank(retired.id, 'elite', dressage);
  await giveRank(otherDiscipline.id, 'elite', riddenScope('Show Jumping'));
  await giveRank(juniper.id, 'accomplished', conformationScope);
  await giveRank(theirs.id, 'elite', dressage);
  for (const [horse, owner] of [
    [moonflower, player],
    [theirs, rival],
  ]) {
    await prisma.showEntry.create({
      data: { showId: championship.id, horseId: horse.id, userId: owner.id, feePaid: 250 },
    });
  }
}, 120_000);

afterAll(async () => {
  await cleanup.run();
}, 120_000);

describe('GET /major-events', () => {
  it('refuses a player who is not signed in (guard)', async () => {
    const res = await request(app).get('/api/v1/competition/major-events').set('Origin', origin);
    expect(res.status).toBe(401);
  });

  it('gives the event with this player’s own entries and ranked horses only', async () => {
    const found = await eventFor(player, championship);
    expect(found.week).toMatchObject({ closesAt: closeDate.toISOString(), entriesOpen: true });
    expect(found.line).toMatchObject({ competition: 'Dressage', showType: 'ridden' });
    expect(found.event).toMatchObject({
      name: championship.name,
      kind: 'Championship',
      rank: 'Accomplished',
      requirement: 'For horses with the Prestige rank Accomplished in Dressage.',
      entryFee: 250,
      prizeNote: 'All the entry fees go to the placed horses, shared 50, 30 and 20.',
      entries: 2,
      horsesWithRank: 1,
    });
    expect(found.event.enteredHorses).toEqual([expect.stringContaining('Moonflower')]);
    expect(found.text).not.toContain('-Rival-');
  });

  it('counts a higher rank for a lower event, and Conformation by its own rank', async () => {
    expect((await eventFor(player, qualifier)).event).toMatchObject({ horsesWithRank: 2, enteredHorses: [] });
    const inHand = await eventFor(player, conformation);
    expect(inHand.line).toMatchObject({ competition: 'Conformation', showType: 'conformation' });
    expect(inHand.event.horsesWithRank).toBe(1);
  });

  it('leaves out an ordinary show and one it cannot read, and still answers', async () => {
    expect(await eventFor(player, ordinary)).toBeNull();
    expect(await eventFor(player, unreadable)).toBeNull();
  });

  it('sends no column name, stored key or class code', async () => {
    const { text } = await eventFor(player, championship);
    expect(text).not.toMatch(/prestigeEventClass|prestigeOccurrenceKey|prestigeInvitational/);
    expect(text).not.toMatch(/"(championship|qualifier)[/"]/);
  });

  it('names the week the opener opens, then next Monday, also when the week was canceled', async () => {
    const monday = new Date('2036-02-04T05:00:00.000Z');
    const firstMondays = { weekly: monday, invitational: null };
    const at = minutes => new Date(monday.getTime() + minutes * 60_000);
    const mine = { prestigeOccurrenceKey: { contains: '/2036-02-04/' } };
    const read = now => getMajorEvents({ userId: player.id, now, firstMondays });
    await prisma.show.deleteMany({ where: mine });
    try {
      const before = await read(new Date('2036-01-30T17:00:00.000Z'));
      expect(before.next.map(({ opensOn }) => opensOn)).toEqual([monday, monday]);
      expect((await read(at(20))).next.map(({ opensOvernight }) => opensOvernight)).toEqual([true, true]);

      const { weekStart, opened } = await openMajorEvents({ now: at(45), firstMondays });
      expect(weekStart).toEqual(before.next[0].opensOn);
      const after = await read(at(60));
      const week = after.weeks.find(({ runsOn }) => runsOn.getTime() === Date.parse('2036-02-11T05:00:00.000Z'));
      expect(week.lines).toHaveLength(25);
      expect(week.lines.flatMap(({ events }) => events)).toHaveLength(opened.length);

      await prisma.show.updateMany({ where: mine, data: { status: 'cancelled' } });
      const canceled = await read(at(90));
      const nextMonday = new Date('2036-02-11T05:00:00.000Z');
      expect(canceled.next.map(({ opensOn }) => opensOn)).toEqual([nextMonday, nextMonday]);
    } finally {
      await prisma.show.deleteMany({ where: mine });
    }
  }, 60_000);

  it('shows a week the opener finished in a second run of the same night as one week', async () => {
    const monday = new Date('2036-03-03T05:00:00.000Z');
    const firstMondays = { weekly: monday, invitational: null };
    const at = minutes => new Date(monday.getTime() + minutes * 60_000);
    const mine = { prestigeOccurrenceKey: { contains: '/2036-03-03/' } };
    await prisma.show.deleteMany({ where: mine });
    try {
      const { opened } = await openMajorEvents({ now: at(47), firstMondays });
      const lost = opened.slice(30).map(({ id }) => id);
      await prisma.show.deleteMany({ where: { id: { in: lost } } });
      expect((await openMajorEvents({ now: at(48), firstMondays })).opened).toHaveLength(20);

      const { weeks } = await getMajorEvents({ userId: player.id, now: at(60), firstMondays });
      const ofThatNight = weeks.filter(({ runsOn }) => runsOn.getTime() === Date.parse('2036-03-10T04:00:00.000Z'));
      expect(ofThatNight).toHaveLength(1);
      expect(ofThatNight[0].lines.map(({ events }) => events.length)).toEqual(Array(25).fill(2));
    } finally {
      await prisma.show.deleteMany({ where: mine });
    }
  }, 60_000);
});

describe('a player with an Active barn (BF-03)', () => {
  let owner;
  let barn;
  let standing;
  const activate = isActive => prisma.customBarn.update({ where: { id: barn.id }, data: { isActive } });
  const programOf = async show => {
    const res = await get(owner, '/major-events');
    expect(res.status).toBe(200);
    const events = res.body.data.weeks.flatMap(({ lines }) => lines.flatMap(line => line.events));
    return { ...res.body.data, event: events.find(({ showId }) => showId === show.id) };
  };

  beforeAll(async () => {
    owner = await makeUser();
    barn = await prisma.customBarn.create({ data: { userId: owner.id, name: 'Youngsters', isActive: true } });
    const inside = { customBarnId: barn.id };
    standing = {
      ranked: await makeHorse(owner.id, 'Inside', inside),
      unranked: await makeHorse(owner.id, 'Unranked', inside),
      retired: await makeHorse(owner.id, 'OldInside', {
        ...inside,
        age: 21,
        dateOfBirth: competitionDateOfBirth(21),
      }),
      outside: await makeHorse(owner.id, 'Outside'),
    };
    for (const scope of [riddenScope('Dressage'), conformationScope]) {
      await giveRank(standing.ranked.id, 'recognized', scope);
      await giveRank(standing.retired.id, 'elite', scope);
      await giveRank(standing.outside.id, 'accomplished', scope);
    }
  }, 60_000);

  afterAll(async () => {
    await prisma.horse.updateMany({ where: { userId: owner.id }, data: { customBarnId: null } });
    await prisma.customBarn.deleteMany({ where: { userId: owner.id } });
  });

  it('counts the horses of that barn only, and says that ranked horses stand elsewhere', async () => {
    const low = await programOf(qualifier);
    expect(low.activeBarn).toBe('Youngsters');
    expect(low.event).toMatchObject({
      horsesWithRank: 1,
      rankedHorseIds: [standing.ranked.id],
      rankedElsewhere: 1,
    });
    for (const show of [championship, conformation]) {
      expect((await programOf(show)).event).toMatchObject({
        horsesWithRank: 0,
        rankedHorseIds: [],
        rankedElsewhere: 1,
      });
    }
  });

  it('offers both entry windows the horses of that barn', async () => {
    const { horses } = await programOf(conformation);
    expect(horses.map(({ id }) => id).sort()).toEqual([standing.ranked.id, standing.unranked.id].sort());

    const res = await get(owner, `/show/${championship.id}/entry-options`);
    expect(res.status).toBe(200);
    const offered = new Map(res.body.data.horses.map(horse => [horse.horseId, horse.offered]));
    expect(offered.get(standing.ranked.id)).toBe(true);
    expect(offered.get(standing.unranked.id)).toBe(true);
    expect(offered.get(standing.outside.id)).toBe(false);
  });

  it('counts and offers every horse once no barn is Active', async () => {
    await activate(false);
    try {
      const { activeBarn, horses, event } = await programOf(championship);
      expect(activeBarn).toBeNull();
      expect(horses.map(({ id }) => id)).toContain(standing.outside.id);
      expect(event).toMatchObject({ rankedHorseIds: [standing.outside.id], rankedElsewhere: 0 });
      const res = await get(owner, `/show/${championship.id}/entry-options`);
      expect(res.body.data.horses.every(({ offered }) => offered)).toBe(true);
    } finally {
      await activate(true);
    }
  });
});

describe('the open-show list', () => {
  it('words a major event, and leaves an ordinary show as it was', async () => {
    const { own, text } = await listed(player);
    expect(own.get(championship.id)).toMatchObject({
      requirement: 'For horses with the Prestige rank Accomplished in Dressage.',
      prizeNote: 'All the entry fees go to the placed horses, shared 50, 30 and 20.',
      prizePool: 0,
    });
    expect(own.get(conformation.id)).toMatchObject({
      requirement: 'For horses with the Prestige rank Accomplished in Conformation.',
      prizeNote: "Each age class shares its own horses' entry fees, 50, 30 and 20.",
    });
    expect(own.get(ordinary.id)).not.toHaveProperty('requirement');
    expect(own.get(ordinary.id)).not.toHaveProperty('prizeNote');
    expect(text).not.toMatch(/prestigeEventClass|prestigeOccurrenceKey/);
  });

  it('one show it cannot read does not empty the list', async () => {
    const { own } = await listed(player);
    expect(own.has(unreadable.id)).toBe(true);
    expect(own.has(championship.id)).toBe(true);
  });

  it('"No prize" leaves the events out and keeps an ordinary free show', async () => {
    const { own } = await listed(player, '&prize=none');
    expect(own.has(ordinary.id)).toBe(true);
    for (const event of [championship, qualifier, conformation, unreadable]) {
      expect(own.has(event.id)).toBe(false);
    }
  });
});
// title probe
