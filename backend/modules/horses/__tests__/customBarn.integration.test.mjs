import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { checkEntryEligibility } from '../../competition/index.mjs';
import {
  assignHorseToCustomBarn,
  createCustomBarn,
  deleteCustomBarn,
  grantCustomBarnSlots,
  listCustomBarnRoster,
  renameCustomBarn,
  setActiveCustomBarn,
  unassignHorseFromCustomBarn,
} from '../services/customBarnService.mjs';
import { claimHorseOwnershipTx } from '../services/horseOwnershipService.mjs';

const fixturePrefix = 'TestFixture-zo8qx';
const origin = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const barnIds = [];
const showIds = [];
const riderIds = [];

let owner;
let other;
let ownerHorse;
let otherHorse;
let breed;
let ownerAuth;
let otherAuth;

async function makeUser(label) {
  const tag = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      username: `${fixturePrefix}-${label}-${tag}`,
      email: `${fixturePrefix}-${label}-${tag}@example.com`,
      password: 'irrelevant-hash',
      firstName: 'Barn',
      lastName: label,
      emailVerified: true,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeHorse(user, label) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-${label}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
      age: 5,
      breedId: breed.id,
      userId: user.id,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

beforeAll(async () => {
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(
    () =>
      prisma.staffActionLog.deleteMany({
        where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: userIds } }] },
      }),
    'staffActionLogs',
  );
  cleanup.add(
    () => prisma.horse.updateMany({ where: { id: { in: horseIds } }, data: { customBarnId: null } }),
    'detachCustomBarns',
  );
  cleanup.add(() => prisma.customBarn.deleteMany({ where: { id: { in: barnIds } } }), 'customBarns');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'custom barn test breed' },
  });
  owner = await makeUser('owner');
  other = await makeUser('other');
  ownerAuth = { token: generateTestToken(owner), csrf: await fetchCsrf(app, origin) };
  otherAuth = { token: generateTestToken(other), csrf: await fetchCsrf(app, origin) };
  ownerHorse = await makeHorse(owner, 'OwnerHorse');
  otherHorse = await makeHorse(other, 'OtherHorse');
});

afterAll(async () => cleanup.run());

describe('custom barn entitlement and roster grouping', () => {
  it('requires a permanent slot, then creates, renames and reuses it after deletion', async () => {
    await expect(createCustomBarn({ userId: owner.id, name: 'Show String' })).rejects.toMatchObject({
      statusCode: 403,
    });

    await grantCustomBarnSlots({
      actor: { id: owner.id, role: 'owner' },
      targetUserId: owner.id,
      amount: 1,
      reason: 'Integration test grant',
    });
    const created = await createCustomBarn({ userId: owner.id, name: '  Show String  ' });
    barnIds.push(created.id);
    expect(created.name).toBe('Show String');

    const renamed = await renameCustomBarn({
      userId: owner.id,
      barnId: created.id,
      name: 'Sales Prospects',
    });
    expect(renamed.name).toBe('Sales Prospects');

    await deleteCustomBarn({ userId: owner.id, barnId: created.id });
    const replacement = await createCustomBarn({ userId: owner.id, name: 'Young Stock' });
    barnIds.push(replacement.id);
    expect(replacement.name).toBe('Young Stock');
  });

  it('assigns at most one owned custom barn while preserving the automatic roster category', async () => {
    await grantCustomBarnSlots({
      actor: { id: other.id, role: 'owner' },
      targetUserId: other.id,
      amount: 2,
      reason: 'Integration test grant',
    });
    const first = await createCustomBarn({ userId: other.id, name: 'Sales' });
    const second = await createCustomBarn({ userId: other.id, name: 'Show Team' });
    barnIds.push(first.id, second.id);

    await assignHorseToCustomBarn({ userId: other.id, barnId: first.id, horseId: otherHorse.id });
    await assignHorseToCustomBarn({ userId: other.id, barnId: second.id, horseId: otherHorse.id });

    const roster = await listCustomBarnRoster(other.id);
    expect(roster.barns.find(barn => barn.id === first.id).horses).toEqual([]);
    expect(roster.barns.find(barn => barn.id === second.id).horses).toEqual([
      expect.objectContaining({ id: otherHorse.id, automaticCategory: 'mares' }),
    ]);
    expect(roster.horses).toContainEqual(
      expect.objectContaining({ id: otherHorse.id, customBarnId: second.id, automaticCategory: 'mares' }),
    );
  });

  it('collapses cross-account barn and horse refusals without changing either horse', async () => {
    const ownerBarn = (await listCustomBarnRoster(owner.id)).barns[0];

    await expect(
      assignHorseToCustomBarn({ userId: other.id, barnId: ownerBarn.id, horseId: otherHorse.id }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'customBarnNotFound' });
    await expect(
      assignHorseToCustomBarn({ userId: owner.id, barnId: ownerBarn.id, horseId: otherHorse.id }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'horseNotFound' });

    expect(await prisma.horse.findUnique({ where: { id: ownerHorse.id } })).toMatchObject({
      customBarnId: null,
    });
    expect(await prisma.horse.findUnique({ where: { id: otherHorse.id } })).toMatchObject({
      customBarnId: expect.any(Number),
    });
  });

  it('keeps only one Active barn and deleting it unassigns horses without spending the slot', async () => {
    const roster = await listCustomBarnRoster(other.id);
    const [first, second] = roster.barns;

    await setActiveCustomBarn({ userId: other.id, barnId: first.id });
    await setActiveCustomBarn({ userId: other.id, barnId: second.id });
    const activeRows = await prisma.customBarn.findMany({
      where: { userId: other.id, isActive: true },
    });
    expect(activeRows).toHaveLength(1);
    expect(activeRows[0].id).toBe(second.id);

    await deleteCustomBarn({ userId: other.id, barnId: second.id });
    expect(await prisma.horse.findUnique({ where: { id: otherHorse.id } })).toMatchObject({
      customBarnId: null,
    });
    expect(await prisma.user.findUnique({ where: { id: other.id } })).toMatchObject({
      customBarnSlots: 2,
    });

    await unassignHorseFromCustomBarn({ userId: other.id, horseId: otherHorse.id });
  });
});

function api(method, path, auth, body) {
  let call = request(app)[method](path).set('Origin', origin);
  if (auth) {
    call = call
      .set('Authorization', `Bearer ${auth.token}`)
      .set('Cookie', auth.csrf.cookieHeader)
      .set('X-CSRF-Token', auth.csrf.csrfToken);
  }
  return body === undefined ? call : call.send(body);
}

describe('custom barn HTTP ownership boundary', () => {
  it('requires authentication and returns only the acting player roster', async () => {
    await api('get', '/api/v1/custom-barns').expect(401);

    const response = await api('get', '/api/v1/custom-barns', ownerAuth).expect(200);
    expect(response.body.data.horses.map(horse => horse.id)).toEqual([ownerHorse.id]);
    expect(response.body.data.horses.map(horse => horse.id)).not.toContain(otherHorse.id);
  });

  it('creates through the authenticated route and refuses another player with a collapsed 404', async () => {
    await grantCustomBarnSlots({
      actor: { id: owner.id, role: 'owner' },
      targetUserId: owner.id,
      amount: 1,
      reason: 'HTTP route test grant',
    });
    const created = await api('post', '/api/v1/custom-barns', ownerAuth, { name: 'Road String' }).expect(201);
    barnIds.push(created.body.data.id);

    const refused = await api('patch', `/api/v1/custom-barns/${created.body.data.id}`, otherAuth, {
      name: 'Taken Over',
    }).expect(404);
    expect(refused.body.code).toBe('customBarnNotFound');
    expect(await prisma.customBarn.findUnique({ where: { id: created.body.data.id } })).toMatchObject({
      userId: owner.id,
      name: 'Road String',
    });
  });
});

describe('custom barns and horse ownership changes', () => {
  it('clears the custom barn in the same guarded claim that changes the owner', async () => {
    const horse = await makeHorse(owner, 'TransferHorse');
    const barn = (await listCustomBarnRoster(owner.id)).barns[0];
    await assignHorseToCustomBarn({ userId: owner.id, barnId: barn.id, horseId: horse.id });

    const count = await prisma.$transaction(tx =>
      claimHorseOwnershipTx(tx, {
        horseId: horse.id,
        fromUserId: owner.id,
        toUserId: other.id,
        guard: { forSale: false },
        data: { salePrice: 0 },
      }),
    );

    expect(count).toBe(1);
    expect(await prisma.horse.findUnique({ where: { id: horse.id } })).toMatchObject({
      userId: other.id,
      customBarnId: null,
      salePrice: 0,
    });
  });
});

describe('Active barn fairness boundary', () => {
  it('never changes server eligibility for an owned horse outside the Active barn', async () => {
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-EligibleOutsideActive`,
        sex: 'Mare',
        dateOfBirth: competitionDateOfBirth(7),
        age: 7,
        breedId: breed.id,
        userId: other.id,
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
      }),
    });
    horseIds.push(horse.id);
    await giveEligibleRider(prisma, { horseId: horse.id, userId: other.id }, riderIds);

    const activeBarn = (await listCustomBarnRoster(other.id)).barns[0];
    await setActiveCustomBarn({ userId: other.id, barnId: activeBarn.id });
    expect(horse.customBarnId).toBeNull();

    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const show = await prisma.show.create({
      data: {
        name: `${fixturePrefix}-EligibilityShow`,
        discipline: 'Dressage',
        entryFee: 0,
        prize: 0,
        levelMin: 1,
        levelMax: 1,
        runDate: future,
        closeDate: future,
        openDate: new Date(Date.now() - 60_000),
        status: 'open',
        createdByUserId: other.id,
      },
    });
    showIds.push(show.id);

    await expect(
      prisma.$transaction(tx =>
        checkEntryEligibility(tx, {
          // Equoria-eb13w: entry also judges the show's levels, so the show is
          // passed with them, as every real entry reads it.
          show: { showType: 'ridden', discipline: 'Dressage', levelMin: 1, levelMax: 1 },
          showId: show.id,
          horseId: horse.id,
          userId: other.id,
        }),
      ),
    ).resolves.toBeUndefined();
  });
});
