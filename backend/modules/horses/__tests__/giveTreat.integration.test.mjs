/**
 * The Rosehip Treat from the player's hand (Equoria-t4ekc.4; owner rulings Q-DESK-959 A, 963 A):
 * +2 bond on top of grooming, and the horse's one herb or supplement of the day.
 * POST /api/v1/horses/:id/give-treat
 *
 * Real database, real HTTP with sign-in and CSRF.
 */

import { describe, it, expect, afterEach } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { answer, feedRecord, herbPlayers, herbRecord, markOf } from './helpers/herbPlayers.mjs';

const { player, horse, horseNow, cleanUp } = herbPlayers('TestFixture-t4ekc4');
const treat = id => herbRecord('rosehipTreat', id);

afterEach(cleanUp, 60000);

/** Refused with this status and code, and neither the inventory nor the horse changed. */
async function expectRefused(owner, mount, send, expected) {
  const before = [await owner.inventoryNow(), await horseNow(mount.id)];
  const res = await send();
  expect(answer(res)).toEqual(expected);
  expect([await owner.inventoryNow(), await horseNow(mount.id)]).toEqual(before);
  return res.body.message;
}

it('gives 2 bond for one treat, and changes nothing else', async () => {
  const owner = await player([treat('a'), feedRecord(), treat('b')]);
  const mount = await horse(owner, { bondScore: 40, tack: { saddle: 'dressage-saddle' } });
  const before = await horseNow(mount.id);

  const res = await owner.treat(mount);

  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    success: true,
    message: `${mount.name} enjoyed the Rosehip Treat.`,
    data: { horseId: mount.id, bond: 42 },
  });
  expect(await owner.inventoryNow()).toEqual([feedRecord(), treat('b')]);
  const after = await horseNow(mount.id);
  // Not a grooming and not a feeding: no groomed day, streak, trait day, fed day or health.
  expect({ ...after, updatedAt: null }).toEqual({
    ...before,
    updatedAt: null,
    bondScore: 42,
    tack: { saddle: 'dressage-saddle', herb: markOf() },
  });
  const about = { where: { foalId: mount.id } };
  expect([
    await prisma.groomInteraction.count(about),
    await prisma.foalActivity.count(about),
    await prisma.foalDevelopment.count(about),
    await prisma.weeklyTaskProgress.count({ where: { userId: owner.id } }),
  ]).toEqual([0, 0, 0, 0]);
});

it.each([
  [0, 2],
  [98, 100],
  [99, 100],
])('bond %i becomes %i', async (from, to) => {
  const owner = await player([treat()]);
  const mount = await horse(owner, { bondScore: from });
  expect((await owner.treat(mount)).body.data.bond).toBe(to);
  expect((await horseNow(mount.id)).bondScore).toBe(to);
});

it('a full bond is refused and the treat kept', async () => {
  const owner = await player([treat()]);
  const mount = await horse(owner, { bondScore: 100 });
  expect(await expectRefused(owner, mount, () => owner.treat(mount), { status: 409, code: 'bondFull' })).toBe(
    `Your bond with ${mount.name} is already as strong as it can be.`,
  );
});

describe('one herb or supplement a day', () => {
  it.each([[null], [[]], [{ herb: 7 }]])('with tack %j a second is refused', async tack => {
    const owner = await player([treat('a'), treat('b'), herbRecord('goldenOatTonic'), feedRecord()]);
    const mount = await horse(owner, { tack });
    expect((await owner.treat(mount)).status).toBe(200);
    expect((await horseNow(mount.id)).tack).toEqual({ herb: markOf() });
    const refused = { status: 409, code: 'givenToday' };
    await expectRefused(owner, mount, () => owner.treat(mount), refused);
    await expectRefused(owner, mount, () => owner.feed(mount, 'goldenOatTonic'), refused);

    await prisma.horse.update({ where: { id: mount.id }, data: { tack: { herb: markOf(1) } } });
    expect((await owner.treat(mount)).status).toBe(200);
  });

  it('one given with a feeding counts, and an ordinary feeding does not', async () => {
    const owner = await player([treat(), herbRecord('goldenOatTonic'), feedRecord()]);
    const [fedWithOne, onlyFed] = [await horse(owner), await horse(owner)];
    expect((await owner.feed(fedWithOne, 'goldenOatTonic')).status).toBe(200);
    expect((await owner.feed(onlyFed)).status).toBe(200);
    await expectRefused(owner, fedWithOne, () => owner.treat(fedWithOne), {
      status: 409,
      code: 'givenToday',
    });
    expect((await owner.treat(onlyFed)).status).toBe(200);
  });
});

describe('bond milestones', () => {
  const storedFor = foalId => prisma.foalDevelopment.findUnique({ where: { foalId } });

  it('a foal that reaches 25 has hers recorded at once; a grown horse has none', async () => {
    const owner = await player([treat('a'), treat('b')]);
    const foal = await horse(owner, {
      sex: 'Filly',
      dateOfBirth: gameCalendarDate(new Date(), -2),
      age: 0,
      bondScore: 23,
    });
    const grown = await horse(owner, { bondScore: 23 });
    expect((await owner.treat(foal)).status).toBe(200);
    expect((await owner.treat(grown)).status).toBe(200);
    expect(Object.keys((await storedFor(foal.id)).completedMilestones)).toEqual(['bond-25']);
    expect(await storedFor(grown.id)).toBeNull();
  });
});

it('a retired horse can have one', async () => {
  const owner = await player([treat()]);
  const old = await horse(owner, { dateOfBirth: gameCalendarDate(new Date(), -22 * 7), age: 22, bondScore: 5 });
  expect((await owner.treat(old)).body.data.bond).toBe(7);
});

describe('refused, with nothing used up', () => {
  it('without a treat, also when another herb is there', async () => {
    const owner = await player([herbRecord('goldenOatTonic'), { ...treat(), quantity: 0 }]);
    const mount = await horse(owner);
    expect(await expectRefused(owner, mount, () => owner.treat(mount), { status: 404, code: 'herbGone' })).toBe(
      'You have none of these left.',
    );
  });

  it("another player's horse, a horse that is not there, and a request without its token", async () => {
    const owner = await player([treat()]);
    const theirs = await horse(await player());
    const mine = await horse(owner);
    const gone = { status: 404, code: undefined };
    await expectRefused(owner, theirs, () => owner.treat(theirs), gone);
    await expectRefused(owner, theirs, () => owner.treat({ id: 2147483647 }), gone);
    const send = () => owner.post(`/horses/${mine.id}/give-treat`, {}, { withCsrf: false });
    expect((await send()).status).toBe(403);
    expect(await owner.inventoryNow()).toEqual([treat()]);
  });
});
