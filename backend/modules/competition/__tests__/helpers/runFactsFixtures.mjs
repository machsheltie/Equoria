/**
 * The run facts of a Prestige ledger row (Equoria-ay5wq, Equoria-o9d15): who owned the horse
 * when the show ran, every club that player was in then, and when it ran.
 *
 * Read with raw SQL on purpose: Prisma returns [] both for a list that is not known (NULL) and
 * for one that is empty (in no club). Players join and leave through the real club routes.
 */

import { randomBytes } from 'node:crypto';
import { expect } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../../app.mjs';
import config from '../../../../config/config.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';

const uid = () => randomBytes(5).toString('hex');

/** The show's ledger rows as stored, best placing first; `ranAt` as UTC text. */
export const runFactsOf = showId => prisma.$queryRaw`
  SELECT "horseId", "runOwnerId", "runOwnerClubIds",
         to_char("ranAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "ranAt"
  FROM "horse_prestige_events" WHERE "showId" = ${showId} ORDER BY "placement"`;

/** Every column of the show's ledger rows, to prove that nothing rewrites one. */
export const wholeLedgerOf = showId => prisma.$queryRaw`
  SELECT to_jsonb(e) AS "row" FROM "horse_prestige_events" e
  WHERE e."showId" = ${showId} ORDER BY e."id"`;

/**
 * The rows of a field that ran at `ranAt`: one `[ownerId, clubIds]` per horse, best first.
 * @param {{ horses: Array<{ id: number }> }} show
 * @param {Date|null} ranAt
 * @param {Array<[string|null, number[]|null]>} facts
 */
export const expectedFacts = (show, ranAt, facts) =>
  facts.map(([runOwnerId, runOwnerClubIds], i) => ({
    horseId: show.horses[i].id,
    runOwnerId,
    runOwnerClubIds,
    ranAt: ranAt && ranAt.toISOString(),
  }));

/** @param {ReturnType<import('./runOwnerFixtures.mjs').createRunOwnerFixtures>} fx */
export function createRunFactsFixtures(fx, prefix) {
  async function makeClubs(count) {
    const leader = await fx.makePlayer();
    const clubIds = [];
    for (let i = 0; i < count; i++) {
      const { id } = await prisma.club.create({
        data: {
          name: `${prefix}-club-${uid()}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'run facts test club',
          leaderId: leader.id,
        },
      });
      fx.ids.club.push(id);
      clubIds.push(id);
    }
    return clubIds;
  }

  /** A membership that began at `joinedAt`, for the order of a player's clubs. */
  const memberSince = (player, clubId, joinedAt) =>
    prisma.clubMembership.create({ data: { clubId, userId: player.id, role: 'member', joinedAt } });

  const tokenOf = player =>
    jwt.sign({ id: player.id, role: player.role }, config.jwtSecret, { expiresIn: '1h' });

  /** What the pages that show a horse's Prestige and the show answer this player, as text. */
  async function pagesOf(player, showId, horseId) {
    const paths = [`horses/${horseId}/prestige`, `competition/show/${showId}/results`, 'shows'];
    const bodies = [];
    for (const path of paths) {
      const res = await request(app)
        .get(`/api/v1/${path}`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${tokenOf(player)}`);
      expect([path, res.status]).toEqual([path, 200]);
      bodies.push(res.text);
    }
    return bodies.join('\n');
  }

  async function clubRequest(player, method, path, status) {
    const csrf = await fetchCsrf(app);
    const agent = request(app);
    const res = await agent[method](`/api/v1/clubs/${path}`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${tokenOf(player)}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
    expect([res.status, res.body.success]).toEqual([status, true]);
  }
  const join = (player, clubId) => clubRequest(player, 'post', `${clubId}/join`, 201);
  const leave = (player, clubId) => clubRequest(player, 'delete', `${clubId}/leave`, 200);

  /** The player goes from one club to another through the real routes. */
  async function moveClub(player, from, to) {
    await leave(player, from);
    await join(player, to);
  }

  return { makeClubs, memberSince, join, leave, moveClub, pagesOf };
}
