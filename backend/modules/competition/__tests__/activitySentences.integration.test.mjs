/**
 * activitySentences.integration.test.mjs (Equoria-mko1d)
 *
 * The sentences a player reads in the two activity lists, from shows the real executor ran:
 * the Community feed names the player, the horse and the show; the player's own list names the
 * horse, the show and the place, with no show number and no payout wording. The stored XP
 * reasons are once-only keys and stay exactly as written.
 *
 * Real DB, real show creation, entry and settlement, real routes; suite-owned rows.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { addXpToUser } from '../../users/index.mjs';
import { ownerPlacementXpReason } from '../services/competitionAwards.mjs';
import {
  cleanUpShows,
  buildRegularShow,
  poisonXp,
  run,
  payOnlyTheWinner,
  resetTries,
} from './helpers/vanishedShareFixtures.mjs';

const ORIGIN = 'http://localhost:3000';

afterAll(() => cleanUpShows(), 60000);

async function getAs(user, path) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const res = await request(app).get(path).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data;
}

const ownList = async user => (await getAs(user, `/api/v1/users/${user.id}/activity`)).map(row => row.description);

const winNews = async (viewer, horseId) =>
  (await getAs(viewer, '/api/v1/users/community/activity')).find(
    row => row.type === 'competitionWin' && row.metadata.horseId === horseId,
  )?.description;

const storedReasons = async userId =>
  (await prisma.xpEvent.findMany({ where: { userId }, select: { reason: true } })).map(row => row.reason);

const showName = async showId => (await prisma.show.findUnique({ where: { id: showId }, select: { name: true } })).name;

describe('activity sentences from a real show run (Equoria-mko1d)', () => {
  it('names the horse, the show and the place, also when the horse is gone before payout', async () => {
    const show = await buildRegularShow();
    const name = await showName(show.showId);
    const { first, second, third } = await payOnlyTheWinner(show, poisonXp);
    await prisma.horse.delete({ where: { id: second.horse.id } });
    await poisonXp(third.horse.id, 0);
    await resetTries(show.showId);
    await run(show.showId);

    expect(await winNews(second.owner, first.horse.id)).toBe(
      `${first.owner.username}'s horse ${first.horse.name} won the ${name}!`,
    );
    expect(await ownList(first.owner)).toEqual([`1st place with horse ${first.horse.name} in Dressage at ${name}`]);
    expect(await ownList(second.owner)).toEqual([`2nd place at ${name} with a horse that is no longer here`]);
    expect(await ownList(third.owner)).toEqual([`3rd place with horse ${third.horse.name} in Dressage at ${name}`]);

    // What is stored is what stops a second award, so it is never reworded.
    expect(await storedReasons(first.owner.id)).toEqual([
      `1st place with horse ${first.horse.name} in Dressage (show ${show.showId})`,
    ]);
    expect(await storedReasons(second.owner.id)).toEqual([
      `Show ${show.showId} placing 2: owner XP for a placed horse that was gone before payout`,
    ]);
  }, 300_000);

  it('does not double "the", spells the show type as a player reads it, and copes with no show', async () => {
    const show = await buildRegularShow();
    const name = `The ${await showName(show.showId)}`;
    await prisma.show.update({ where: { id: show.showId }, data: { name } });
    await run(show.showId);
    const [result] = await prisma.competitionResult.findMany({
      where: { showId: show.showId, placement: 1 },
      include: { horse: true, entrant: true },
    });

    expect(await winNews(result.entrant, result.horseId)).toBe(
      `${result.entrant.username}'s horse ${result.horse.name} won ${name}!`,
    );

    // A player of their own: the wording of the other writers of a placing, through those writers.
    const host = show.others[0];
    await addXpToUser(host.id, 20, ownerPlacementXpReason(1, 'Comet', 'conformation', show.showId));
    await addXpToUser(host.id, 15, ownerPlacementXpReason(2, 'Comet', 'Dressage', 2147483000));
    await addXpToUser(host.id, 10, ownerPlacementXpReason(3, 'Comet', 'Dressage'));
    await addXpToUser(host.id, 5, 'Trained horse Comet in Show Jumping');

    expect(await ownList(host)).toEqual([
      'Trained horse Comet in Show Jumping',
      '3rd place with horse Comet in Dressage',
      '2nd place with horse Comet in Dressage',
      `1st place with horse Comet in Conformation at ${name}`,
    ]);
  }, 300_000);

  it('says the names a show and a horse have now, after both were renamed', async () => {
    const show = await buildRegularShow();
    const oldName = await showName(show.showId);
    await run(show.showId);
    const [result] = await prisma.competitionResult.findMany({
      where: { showId: show.showId, placement: 1 },
      include: { horse: true, entrant: true },
    });
    const name = `${oldName} renamed`;
    const horseName = `${result.horse.name} renamed`;
    await prisma.show.update({ where: { id: show.showId }, data: { name } });
    await prisma.horse.update({ where: { id: result.horseId }, data: { name: horseName } });

    expect(await winNews(result.entrant, result.horseId)).toBe(
      `${result.entrant.username}'s horse ${horseName} won the ${name}!`,
    );
    expect(await ownList(result.entrant)).toEqual([`1st place with horse ${horseName} in Dressage at ${name}`]);
  }, 300_000);
});
