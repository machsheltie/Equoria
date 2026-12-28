/**
 * Prestige Clubs and signed-in players for the Club Prestige pennant suites (Equoria-1zgbx.2).
 * Real rows, and requests through the real app. `cleanUp` removes exactly what was made.
 */

import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';

const origin = 'http://localhost:3000';
export const day = 24 * 60 * 60 * 1000;

/** Written as what earned the quarter: no answer may repeat it. */
export const evidenceMarker = 'evidenceNobodyReads';

/** January to March 2026 ends at midnight Eastern (daylight time) as April 1 begins. */
export const quarter = '2026-Q1';
export const quarterEnd = new Date('2026-04-01T04:00:00.000Z');
const joinedInTime = new Date('2026-02-01T12:00:00.000Z');

export function clubPrestigeFixture(prefix) {
  const rows = schemaRows(prefix);

  const join = (club, player, joinedAt = joinedInTime, role = 'member') =>
    prisma.clubMembership.create({ data: { clubId: club.id, userId: player.id, role, joinedAt } });

  /** `club` named for `forQuarter`, its window open for another day unless `extra` says so. */
  const name = (club, forQuarter = quarter, extra = {}) =>
    rows.prestigeQuarter(club, forQuarter, {
      closesAt: new Date(Date.now() + day),
      evidence: { [evidenceMarker]: true },
      rulesVersion: 'rulesNobodyReads',
      ...extra,
    });

  const club = async () => rows.club((await rows.player()).id);

  /** A Prestige Club and one member of it who was there when the quarter ended. */
  async function prestigeClub(extra) {
    const member = await rows.player();
    const named = await club();
    await join(named, member);
    return { member, club: named, prestige: await name(named, quarter, extra) };
  }

  /** Requests as `player`, with a real token and CSRF pair. */
  async function signIn(player) {
    const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
    const session = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const write = (method, path, body = {}) => {
      const agent = request(app);
      return agent[method](`/api/v1${path}`)
        .set('Origin', origin)
        .set('Cookie', session.cookieHeader)
        .set('X-CSRF-Token', session.csrfToken)
        .send(body);
    };
    return {
      get: path =>
        request(app)
          .get(`/api/v1${path}`)
          .set('Origin', origin)
          .set('Cookie', session.cookieHeader),
      make: (ofClub, body) => write('post', `/clubs/${ofClub.id}/prestige-piece`, body),
      join: ofClub => write('post', `/clubs/${ofClub.id}/join`),
      leave: ofClub => write('delete', `/clubs/${ofClub.id}/leave`),
    };
  }

  const piecesBy = player => prisma.clubPrestigePiece.findMany({ where: { madeById: player.id } });

  return { rows, join, name, club, prestigeClub, signIn, piecesBy, cleanUp: () => rows.cleanUp() };
}
