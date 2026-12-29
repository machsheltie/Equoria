/**
 * A groom's hidden discipline likes are hidden strong and weak skills instead (Equoria-ywieu.2,
 * owner ruling Q-DESK-871 A). A profile stored before that converts once, keeping each item's
 * place, sign and reveal, and a player reads only the skills a star has revealed.
 *
 * Real routes and services on the real database; no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { giveStaffGrowthProfile } from '../../../__tests__/helpers/staffGrowthFixture.mjs';
import { ensureGrowthProfileTx, recordStaffShowsTx } from '../../../services/staffGrowthService.mjs';
import { createGroomPayFixtures, groomHorse, longAgo } from './helpers/groomPayFixtures.mjs';

const { cleanup, makePlayer, makeGroom, engage, showHorse } = createGroomPayFixtures('TestFixture-ywieu2');

const item = (kind, value, sign = 'positive', revealed = false) => ({ kind, value, sign, revealed });

/** Twelve items as they were stored before: a Novice's three reveals, two of them disciplines. */
async function oldItems() {
  const breeds = await prisma.breed.findMany({ select: { id: true }, orderBy: { id: 'asc' }, take: 2 });
  return [
    item('trait', 'brave', 'negative', true),
    item('trait', 'curious'),
    item('trait', 'fearful', 'negative'),
    item('trait', 'heart'),
    item('discipline', 'Racing', 'negative', true),
    item('discipline', 'Dressage'),
    item('discipline', 'Polo', 'positive', true),
    item('discipline', 'Hunter', 'negative'),
    item('temperament', 'Calm'),
    item('temperament', 'Bold', 'negative'),
    item('breed', breeds[0].id),
    item('breed', breeds[1].id),
  ];
}

/** The same twelve once the disciplines are skills. */
const convertedItems = items =>
  items
    .with(4, item('skill', 'Care and Turnout', 'negative', true))
    .with(5, item('skill', 'Bonding'))
    .with(6, item('skill', 'Youngstock Handling', 'positive', true))
    .with(7, item('skill', 'Show Handling', 'negative'));

const skillsShown = {
  label: 'Skills',
  total: 4,
  revealed: [
    { label: 'Care and Turnout', sign: 'negative', note: 'Weakness' },
    { label: 'Youngstock Handling', sign: 'positive', note: 'Strength' },
  ],
};
const headings = ['Horse traits', 'Skills', 'Temperaments', 'Favorite breeds'];

const storedItems = async groom => (await prisma.groomGrowthProfile.findUnique({ where: { groomId: groom.id } })).items;

/** Which transaction last wrote the row: it changes with any write, even of the same values. */
async function lastWrite(groom) {
  const [row] = await prisma.$queryRaw`
    SELECT xmin::text AS "writtenBy" FROM "groom_growth_profiles" WHERE "groomId" = ${groom.id}`;
  return row.writtenBy;
}

const read = (path, player) =>
  request(app).get(path).set('Origin', 'http://localhost:3000').set('Authorization', `Bearer ${player.token}`);

/** No answer names a hidden skill, an old discipline or a stored kind. */
function expectNothingHidden(answer) {
  const wire = JSON.stringify(answer);
  for (const word of ['Bonding', 'Show Handling', 'Racing', 'Dressage', 'Polo', 'Hunter', 'Disciplines']) {
    expect({ word, sent: wire.includes(word) }).toEqual({ word, sent: false });
  }
  expect(wire).not.toMatch(/"(skill|discipline)"/);
}

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('groom skills in place of disciplines (Equoria-ywieu.2)', () => {
  it('a new groom profile holds one item per skill and no discipline', async () => {
    const groom = await makeGroom(await makePlayer());
    await prisma.$transaction(tx => ensureGrowthProfileTx(tx, 'groom', groom.id));
    const items = await storedItems(groom);
    expect(items).toHaveLength(12);
    expect(items.filter(i => i.kind === 'discipline')).toEqual([]);
    expect(
      items
        .filter(i => i.kind === 'skill')
        .map(i => i.value)
        .sort(),
    ).toEqual(['Bonding', 'Care and Turnout', 'Show Handling', 'Youngstock Handling']);
  }, 60000);

  it("an old profile converts once, and the groom's page shows only its revealed skills", async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player, { starLevel: 'novice' });
    const old = await oldItems();
    await giveStaffGrowthProfile(prisma, 'groom', groom.id, old);

    const first = await read(`/api/v1/grooms/${groom.id}/profile`, player);
    expect(first.status).toBe(200);
    expect(first.body.groom.growth).toMatchObject({ totalItems: 12, revealedCount: 3 });
    expect(first.body.groom.growth.categories.map(c => c.label)).toEqual(headings);
    expect(first.body.groom.growth.categories[1]).toEqual(skillsShown);
    expectNothingHidden(first.body);
    expect(await storedItems(groom)).toEqual(convertedItems(old));

    const written = await lastWrite(groom);
    const second = await read(`/api/v1/grooms/${groom.id}/profile`, player);
    expect(second.body.groom.growth).toEqual(first.body.groom.growth);
    expect(await lastWrite(groom)).toBe(written);
  }, 60000);

  it('two first reads at once convert it to one and the same profile', async () => {
    const groom = await makeGroom(await makePlayer(), { starLevel: 'novice' });
    const old = await oldItems();
    await giveStaffGrowthProfile(prisma, 'groom', groom.id, old);
    const reads = await Promise.all(
      [1, 2].map(() => prisma.$transaction(tx => ensureGrowthProfileTx(tx, 'groom', groom.id))),
    );
    expect(reads.map(profile => profile.items)).toEqual([convertedItems(old), convertedItems(old)]);
    expect(await storedItems(groom)).toEqual(convertedItems(old));
  }, 60000);

  it('an unconverted groom in the hire list already shows Skills, and the list writes nothing', async () => {
    const player = await makePlayer();
    // Most experienced first, so this groom is on the first page.
    const groom = await makeGroom(null, { starLevel: 'novice', experience: 1_000_000 });
    await engage(player, groom, longAgo, new Date());
    const old = await oldItems();
    await giveStaffGrowthProfile(prisma, 'groom', groom.id, old);

    const res = await read('/api/v1/groom-marketplace/free-agents?limit=100', player);
    expect(res.status).toBe(200);
    const listed = res.body.data.grooms.find(g => g.id === groom.id);
    expect(listed.growth.categories.map(c => c.label)).toEqual(headings);
    expect(listed.growth.categories[1]).toEqual(skillsShown);
    expect(listed.growth.revealedCount).toBe(3);
    expectNothingHidden(listed);
    expect(await storedItems(groom)).toEqual(old);
  }, 60000);

  it('the news after a conversion names the newly revealed skills and nothing shown before', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player, { starLevel: 'novice' });
    // Hidden before this star: two disciplines and one trait. The star reveals all three.
    const old = (await oldItems()).map(i => ({
      ...i,
      revealed: i.revealed || !['Dressage', 'Hunter', 'curious'].includes(i.value),
    }));
    await giveStaffGrowthProfile(prisma, 'groom', groom.id, old);

    await prisma.$transaction(tx => recordStaffShowsTx(tx, 'groom', groom.id, 100));

    const news = await prisma.notification.findMany({
      where: { userId: player.id, type: 'staffItemRevealed' },
      orderBy: { id: 'asc' },
    });
    expect(news.map(n => [n.payload.itemLabel, n.payload.itemNote])).toEqual([
      ['Curious', 'Strength'],
      ['Bonding', 'Strength'],
      ['Show Handling', 'Weakness'],
    ]);
    expect(await storedItems(groom)).toEqual(convertedItems(old).map(i => ({ ...i, revealed: true })));
  }, 60000);

  it('grooming a horse converts the profile, keeps the plain 5 bond and names nothing hidden', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player, { starLevel: 'novice' });
    const { horse } = await showHorse(player, groom);
    // No temperament or breed item, so nothing but the skills could move the bond.
    const old = (await oldItems()).slice(0, 8);
    await giveStaffGrowthProfile(prisma, 'groom', groom.id, old);
    const bondOf = async () =>
      (await prisma.horse.findUnique({ where: { id: horse.id }, select: { bondScore: true } })).bondScore;
    const before = await bondOf();

    const res = await groomHorse(player, horse);
    expect(res.status).toBe(200);
    expect((await bondOf()) - before).toBe(5);
    expectNothingHidden(res.body);
    expect(await storedItems(groom)).toEqual(convertedItems(old));
  }, 60000);

  it('says nothing about a skill beside a horse', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player, { starLevel: 'expert' });
    const { horse } = await showHorse(player, groom);
    await giveStaffGrowthProfile(prisma, 'groom', groom.id, [
      item('skill', 'Care and Turnout', 'positive', true),
      item('discipline', 'Dressage', 'positive', true),
    ]);
    const res = await read(`/api/v1/grooms/${groom.id}/horses/${horse.id}/synergy`, player);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ known: [] });
  }, 60000);
});
