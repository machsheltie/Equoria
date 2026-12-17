/**
 * GET /api/v1/competition — the Arena list sends a scoped DTO (Equoria-fyoca).
 *
 * The client reads `date`, `prizePool` and `currentEntries`; the
 * route used to send raw Show rows (runDate, prize, no counts), so every card
 * showed no date, a zero prize and no field size. The list is also paged, so
 * it must honour page and limit and report the real total.
 *
 * The paging tests read the open-show list across several requests. The list has
 * no filter only this file's shows match, so the fixtures sort FIRST (a runDate
 * no other file uses): a show another file creates or closes later sorts after
 * them and cannot shift the pages these tests read (Equoria-hsp2q, CI shard 6
 * run 49820209472 returned one show on both pages). Stable order itself is the
 * query's runDate,id keyset in listShowsPaginated.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();

let token;
let user;
let horse;
let cappedShow;
let uncappedShow;

const get = query =>
  request(app).get(`/api/v1/competition${query}`).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);

/** Walk the pages (100 each) until the show appears; the shared DB may hold other open shows. */
async function findListed(showId) {
  for (let page = 1; page <= 200; page += 1) {
    const res = await get(`?limit=100&page=${page}`);
    expect(res.status).toBe(200);
    const found = res.body.data.find(item => item.id === showId);
    if (found) {
      return found;
    }
    if (!res.body.pagination.hasNextPage) {
      return undefined;
    }
  }
  return undefined;
}

beforeAll(async () => {
  cleanup.add(
    () => prisma.show.deleteMany({ where: { id: { in: [cappedShow?.id, uncappedShow?.id].filter(Boolean) } } }),
    'shows',
  );
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `listview-${tag}@test.com`,
      username: `listview${tag}`,
      password: 'irrelevant-hash',
      firstName: 'List',
      lastName: 'View',
      money: 50000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-ListViewHorse-${tag}`,
      sex: 'Mare',
      dateOfBirth: new Date('2021-01-01'),
      age: 4,
      userId: user.id,
    }),
  });

  // Sorts ahead of every show another test file makes; see the header.
  const runDate = new Date('1990-01-01T12:00:00.000Z');
  const base = { discipline: 'Dressage', levelMin: 1, levelMax: 10, status: 'open', runDate };
  cappedShow = await prisma.show.create({
    data: { ...base, name: `TestFixture-ListViewCapped-${tag}`, prize: 4200, entryFee: 150 },
  });
  uncappedShow = await prisma.show.create({
    data: { ...base, name: `TestFixture-ListViewUncapped-${tag}`, prize: 900, entryFee: 0 },
  });
  await prisma.showEntry.create({
    data: { showId: cappedShow.id, horseId: horse.id, userId: user.id, feePaid: 150 },
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('GET /api/v1/competition list DTO', () => {
  it('sends the fields the Arena card reads, with the show real prize, date and entry count', async () => {
    const item = await findListed(cappedShow.id);

    expect(item).toBeDefined();
    expect(item.prizePool).toBe(4200);
    expect(item.entryFee).toBe(150);
    expect(new Date(item.date).getTime()).toBe(cappedShow.runDate.getTime());
    expect(item.currentEntries).toBe(1);
    // Old contract: a capped show sent maxEntries. Owner ruling q339 (2026-11-03):
    // shows have no entry cap, ever, so no show sends a ceiling.
    expect(item).not.toHaveProperty('maxEntries');
    expect(item.discipline).toBe('Dressage');
    // Not a raw row: the stored column names are not the wire names.
    expect(item).not.toHaveProperty('prize');
  });

  it('reports no ceiling and a zero count for an empty field', async () => {
    const item = await findListed(uncappedShow.id);

    expect(item).toBeDefined();
    expect(item.currentEntries).toBe(0);
    expect(item).not.toHaveProperty('maxEntries');
    expect(item.prizePool).toBe(900);
  });

  it('pages honestly: limit and page are honoured and the total is the real count', async () => {
    const first = await get('?limit=1&page=1');
    const second = await get('?limit=1&page=2');

    expect(first.status).toBe(200);
    expect(first.body.data).toHaveLength(1);
    expect(second.body.data).toHaveLength(1);
    expect(second.body.data[0].id).not.toBe(first.body.data[0].id);
    expect(first.body.pagination.totalRecords).toBeGreaterThanOrEqual(2);
    expect(first.body.pagination.hasNextPage).toBe(true);
  });

  it('never repeats or drops a show across pages, even when many shows share one runDate', async () => {
    // cappedShow and uncappedShow share one runDate; add more so the equal-date
    // group spans several pages. The query orders by runDate then id.
    const extra = [];
    for (let i = 0; i < 3; i += 1) {
      extra.push(
        await prisma.show.create({
          data: {
            discipline: 'Dressage',
            levelMin: 1,
            levelMax: 10,
            status: 'open',
            runDate: cappedShow.runDate,
            name: `TestFixture-ListViewTie${i}-${tag}`,
            prize: 100,
            entryFee: 0,
          },
        }),
      );
    }
    try {
      // Five fixtures share one runDate and sit at the head of the list: they
      // fill pages 1-3 of two. Offset paging must give each exactly once.
      const seen = [];
      for (let page = 1; page <= 3; page += 1) {
        const res = await get(`?limit=2&page=${page}`);
        expect(res.status).toBe(200);
        seen.push(...res.body.data.map(item => item.id));
      }
      expect(new Set(seen).size).toBe(seen.length);
      for (const show of [cappedShow, uncappedShow, ...extra]) {
        expect(seen).toContain(show.id);
      }
    } finally {
      await prisma.show.deleteMany({ where: { id: { in: extra.map(show => show.id) } } });
    }
  });
});
