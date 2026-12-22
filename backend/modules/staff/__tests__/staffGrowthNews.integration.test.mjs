/**
 * Staff growth news (Equoria-dkqdz): a rider or groom earns a star, or a hidden like or
 * dislike comes to light, and the owner gets one message each, in the same transaction.
 *
 * Real DB, real growth service, real "while you were gone" endpoint and the real pay
 * status (the new weekly price must be the one the payday will charge). Nothing that is
 * still hidden is ever named.
 */

import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { recordStaffShowsTx } from '../../../services/staffGrowthService.mjs';
import { getTraitDefinition } from '../../traits/index.mjs';
import { staffItemRevealedType, staffStarGainedType } from '../index.mjs';
import { staffNewsLine } from '../services/staffGrowthNews.mjs';

const RUN = randomBytes(5).toString('hex');
const longAgo = new Date(Date.now() - 48 * 3_600_000).toISOString();
const newsTypes = [staffStarGainedType, staffItemRevealedType];

const cleanup = createCleanupTracker();
let user;
let token;
let rider;
let groom;

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf-staffnews-${RUN}`,
      email: `tf-staffnews-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  rider = await prisma.rider.create({
    data: { firstName: 'Ada', lastName: `Fox${RUN}`, personality: 'methodical', userId: user.id },
  });
  groom = await prisma.groom.create({
    data: { name: `Mara ${RUN}`, personality: 'gentle', userId: user.id },
  });
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: user.id } }), 'notifications');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: rider.id } }), 'rider');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: groom.id } }), 'groom');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

const newsOf = staffType =>
  prisma.notification
    .findMany({ where: { userId: user.id, type: { in: newsTypes } }, orderBy: { id: 'asc' } })
    .then(rows => rows.filter(r => r.payload.staffType === staffType));

const profileOf = (staffType, id) =>
  staffType === 'rider'
    ? prisma.riderGrowthProfile.findUnique({ where: { riderId: id } })
    : prisma.groomGrowthProfile.findUnique({ where: { groomId: id } });

/** Every authored label a hidden item would show, so a test can prove none leaks. */
async function labelOf(item) {
  if (item.kind === 'trait') {
    return getTraitDefinition(item.value).label;
  }
  if (item.kind === 'breed') {
    return (await prisma.breed.findUnique({ where: { id: item.value } })).name;
  }
  return item.value;
}

const wyagTitles = async () => {
  const res = await request(app)
    .get(`/api/v1/while-you-were-gone?since=${encodeURIComponent(longAgo)}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data.items.filter(i => i.type === 'staff-news').map(i => i.title);
};

/** The weekly fee the real pay-status route shows the owner for one staff member. */
const payFee = async (path, listKey, idKey, id) => {
  const res = await request(app)
    .get(path)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data[listKey].find(row => row[idKey] === id);
};

describe.each([
  ['rider', () => rider.id, id => payFee('/api/v1/riders/pay-status', 'riders', 'riderId', id)],
  ['groom', () => groom.id, id => payFee('/api/v1/groom-salaries/pay-status', 'grooms', 'groomId', id)],
])('staff growth news: %s', (staffType, idOf, payOf) => {
  const record = shows => prisma.$transaction(tx => recordStaffShowsTx(tx, staffType, idOf(), shows));
  const staffName = () => (staffType === 'rider' ? `Ada Fox${RUN}` : `Mara ${RUN}`);

  it('says nothing while no star is earned and nothing is revealed', async () => {
    const result = await record(5);
    expect(result.levelsGained).toEqual([]);
    expect(result.news).toEqual([]);
    expect(await newsOf(staffType)).toEqual([]);
  });

  it('a new star writes one star message with the new price, and one message per item revealed, nothing for what stays hidden', async () => {
    const before = await profileOf(staffType, idOf());
    // 5 shows are in already; 95 more make the 100 that earn Novice.
    const result = await record(95);
    const after = await profileOf(staffType, idOf());
    expect(result.levelsGained).toEqual(['novice']);

    const rows = await newsOf(staffType);
    const stars = rows.filter(r => r.type === staffStarGainedType);
    const reveals = rows.filter(r => r.type === staffItemRevealedType);
    expect(stars).toHaveLength(1);

    // The price the message states is the price the payday charges for the new level.
    const pay = await payOf(idOf());
    expect(pay.weeklyFee).toBe(200);
    expect(stars[0].payload).toMatchObject({
      staffName: staffName(),
      staffId: idOf(),
      weeklyPrice: pay.weeklyFee,
    });

    // One reveal message per item that turned from hidden to revealed, each by its authored name.
    const newlyRevealed = after.items.filter((item, i) => item.revealed && !before.items[i].revealed);
    expect(newlyRevealed).toHaveLength(3);
    expect(reveals).toHaveLength(newlyRevealed.length);
    expect(reveals.map(r => r.payload.itemLabel).sort()).toEqual(
      (await Promise.all(newlyRevealed.map(labelOf))).sort(),
    );
    for (const r of reveals) {
      expect(['Strength', 'Weakness', 'Favorite']).toContain(r.payload.itemNote);
    }

    // Nothing still hidden appears in any row.
    const text = JSON.stringify(rows.map(r => r.payload));
    for (const item of after.items.filter(i => !i.revealed)) {
      expect(text).not.toContain(JSON.stringify(await labelOf(item)));
    }
  });

  it('shows the same lines in "while you were gone"', async () => {
    const rows = await newsOf(staffType);
    const titles = await wyagTitles();
    expect(titles.some(t => t.includes(staffName()) && t.includes('earned a star'))).toBe(true);
    const star = rows.find(r => r.type === staffStarGainedType);
    expect(titles).toContain(
      `${staffName()} earned a star and is now ${star.payload.levelLabel} (${star.payload.stars} stars). ` +
        `The weekly price rises to ${star.payload.weeklyPrice.toLocaleString('en-US')} EQ from the next payday.`,
    );
    expect(titles.some(t => t.includes('has come to light'))).toBe(true);
  });

  it('a rolled-back change leaves no news behind', async () => {
    const before = (await newsOf(staffType)).length;
    await expect(
      prisma.$transaction(async tx => {
        await recordStaffShowsTx(tx, staffType, idOf(), 1);
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    expect((await newsOf(staffType)).length).toBe(before);
  });
});

describe('staff growth news: the weekly price', () => {
  it('reads with thousands separators and EQ', () => {
    expect(staffNewsLine(staffStarGainedType, { weeklyPrice: 1200 })).toContain(
      'The weekly price rises to 1,200 EQ from the next payday.',
    );
  });
});

describe('staff growth news: a staff member with no owner', () => {
  it('writes no news for a rider in the hire pool', async () => {
    const pooled = await prisma.rider.create({
      data: { firstName: 'Pool', lastName: `Rider${RUN}`, personality: 'daring' },
    });
    cleanup.add(() => prisma.rider.deleteMany({ where: { id: pooled.id } }), 'pooledRider');
    const result = await prisma.$transaction(tx => recordStaffShowsTx(tx, 'rider', pooled.id, 100));
    expect(result.levelsGained.length).toBe(1);
    expect(result.news).toEqual([]);
  });
});
