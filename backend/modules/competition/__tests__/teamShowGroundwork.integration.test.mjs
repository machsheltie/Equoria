/**
 * What a stored club team event does to everything that already reads shows (Equoria-t6jpd.8;
 * Q-DESK-1018, Q-DESK-1070). No player can start or join a team yet, so the rows are written
 * here directly: each of a team's horses counts as active in the discipline of its own part, the
 * ordinary entry door and entry screen refuse the show, and the Arena list and the Hub leave it
 * out and still answer. An ordinary show beside it is offered and entered as always.
 *
 * Real HTTP (auth, CSRF) and the real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  competitionDateOfBirth,
  giveEligibleRider,
  healthyAndFed,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { disciplineTypeOf, loadActiveDisciplineTypes } from '../../../utils/competitionEntryRules.mjs';
import { isRiddenShowType, showTypes } from '../rules/disciplineRules.mjs';

const origin = 'http://localhost:3000';
const minute = 60 * 1000;
const fee = 50;
const rows = schemaRows('TestFixture-t6jpd8');
const riderIds = [];
let player;
let token;
let club;

beforeAll(async () => {
  player = await rows.player();
  token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  club = await rows.club(player.id);
}, 60000);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => rows.cleanUp(), 'rows');
  await cleanup.run();
}, 60000);

/** A show taking entries now, open to every level, closing `closesIn` minutes from now. */
const openShow = ({ closesIn = 60, ...extra } = {}) => {
  const closeDate = new Date(Date.now() + closesIn * minute);
  return rows.show({
    status: 'open',
    levelMax: 20,
    openDate: new Date(Date.now() - minute),
    closeDate,
    runDate: closeDate,
    ...extra,
  });
};

const teamShow = extra => openShow({ showType: 'team', discipline: 'Jousting', entryFee: fee, ...extra });

/** A horse the player may enter in any ordinary show. */
async function entrantHorse() {
  const horse = await rows.horse({
    userId: player.id,
    dateOfBirth: competitionDateOfBirth(7),
    age: 7,
    ...healthyAndFed(),
  });
  await giveEligibleRider(prisma, { horseId: horse.id, userId: player.id }, riderIds);
  return horse;
}

/** Store a horse's place in a new team of a new team show. */
async function placeInTeam(horse, discipline, teamPart) {
  const show = await teamShow({ discipline });
  const team = await prisma.showTeam.create({
    data: { showId: show.id, clubId: club.id, clubName: club.name, teamNumber: 1 },
  });
  await prisma.showEntry.create({
    data: { showId: show.id, horseId: horse.id, userId: player.id, teamId: team.id, teamPart },
  });
  return show;
}

const activeTypesOf = async horse => (await loadActiveDisciplineTypes(prisma, [horse.id])).get(horse.id);

const get = path => request(app).get(`/api/v1${path}`).set('Origin', origin).set('Authorization', `Bearer ${token}`);

async function enter(show, horse) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/competition/enter')
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId: horse.id, showId: show.id });
}

describe("a stored team entry's discipline type", () => {
  it.each([
    ['Jousting', 'charge', 'Racing'],
    ['Jousting', 'ring', 'Roping'],
    ['Chariot Racing', 'turningPosts', 'Fine Harness'],
  ])('in %s, the part %s counts as %s', async (event, part, discipline) => {
    const horse = await entrantHorse();
    await placeInTeam(horse, event, part);
    expect(await activeTypesOf(horse)).toEqual([discipline]);
  });

  it('shares its place in the 3-type limit with ordinary shows of that discipline', async () => {
    const horse = await entrantHorse();
    await placeInTeam(horse, 'Jousting', 'charge');
    for (const discipline of ['Dressage', 'Show Jumping']) {
      expect((await enter(await openShow({ discipline }), horse)).status).toBe(201);
    }

    const fourth = await enter(await openShow({ discipline: 'Western Pleasure' }), horse);
    expect(fourth.status).toBe(400);
    expect(fourth.body.code).toBe('disciplineTypeLimit');
    expect(fourth.body.message).toContain('Dressage, Racing, Show Jumping');

    expect((await enter(await openShow({ discipline: 'Racing' }), horse)).status).toBe(201);
    expect(await activeTypesOf(horse)).toEqual(['Dressage', 'Racing', 'Show Jumping']);
  }, 30000);

  it('stops on a team show without a part, never answering with the name of the event', () => {
    const show = { showType: 'team', discipline: 'Jousting' };
    expect(() => disciplineTypeOf(show)).toThrow('is not a part of Jousting');
  });
});

describe('the ordinary doors', () => {
  it('refuse a team show, and no coins move', async () => {
    const [show, horse] = [await teamShow(), await entrantHorse()];
    const coins = async () =>
      (await prisma.user.findUnique({ where: { id: player.id }, select: { money: true } })).money;
    await prisma.user.update({ where: { id: player.id }, data: { money: 500 } });

    const refused = await enter(show, horse);
    expect([refused.status, refused.body.code]).toEqual([400, 'teamEntryOnly']);
    expect(refused.body.message).toContain('club team');

    expect(await coins()).toBe(500);
    expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(0);
    const { feeEscrow } = await prisma.show.findUnique({ where: { id: show.id } });
    expect(Number(feeEscrow)).toBe(0);
  });

  it('refuse its entry screen with the same words, and still open the one of an ordinary show', async () => {
    const [show, ordinary, horse] = [await teamShow(), await openShow(), await entrantHorse()];
    const refused = await get(`/competition/show/${show.id}/entry-options`);
    expect([refused.status, refused.body.code]).toEqual([400, 'teamEntryOnly']);
    expect(refused.body.message).toBe((await enter(show, horse)).body.message);

    const offered = await get(`/competition/show/${ordinary.id}/entry-options`);
    expect(offered.status).toBe(200);
    expect(offered.body.data.horses.find(h => h.horseId === horse.id)).toMatchObject({ eligible: true });
  });
});

describe('the lists of open shows', () => {
  it('the Arena leaves a team show out and keeps the ordinary one beside it', async () => {
    // The list is in running order, so these two stand on its first page.
    const runDate = new Date('2001-01-01T12:00:00Z');
    const team = await teamShow({ runDate });
    const ordinary = await openShow({ runDate });
    for (const query of ['', '&showType=all', '&level=5']) {
      const res = await get(`/competition?limit=100${query}`);
      expect(res.status).toBe(200);
      const ids = res.body.data.map(show => show.id);
      expect(ids).toContain(ordinary.id);
      expect(ids).not.toContain(team.id);
    }
    expect((await get('/competition?showType=team')).status).toBe(400);
  });

  // A limited show is the one the Hub works out a level for, and "Jousting" has none.
  it.each([
    ['for Level 1 to 3', { levelMax: 3 }],
    ['open to every level', {}],
  ])('the Hub answers beside a team show %s that closes first, and names an ordinary one', async (_label, levels) => {
    await entrantHorse();
    await teamShow({ closesIn: 5, ...levels });
    await openShow({ closesIn: 6 });
    const res = await get('/next-actions');
    expect(res.status).toBe(200);
    const compete = res.body.data.actions.filter(action => action.type === 'compete');
    expect(compete).toHaveLength(1);
    expect(compete[0].metadata.discipline).not.toBe('Jousting');
  });
});

describe('the show types the scorer knows', () => {
  it('do not include a team show, which it still refuses', () => {
    expect(showTypes).toEqual(['ridden', 'conformation', 'parade']);
    expect(() => isRiddenShowType('team')).toThrow('Unknown showType');
  });
});
