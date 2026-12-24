/**
 * Real sign-ins and renewals for tests that race them (Equoria-5mp0l,
 * Equoria-n2z7d, Equoria-jqoh6). Real HTTP and real rows, nothing mocked.
 */

import { expect } from '@jest/globals';
import crypto from 'node:crypto';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { hashRefreshToken } from '../../utils/tokenRotationService.mjs';
import { sha256 } from '../../modules/staff/__tests__/helpers/staffFixtures.mjs';
import { holdLock } from './rowLockBarrier.mjs';

export const ORIGIN = 'http://localhost:3000';
export const playerPassword = 'PlayerPassword123!';

export const post = (url, body, headers = {}) =>
  request(app).post(url).set('Origin', ORIGIN).set(headers).send(body);
export const login = (user, headers) =>
  post('/api/v1/auth/login', { email: user.email, password: playerPassword }, headers);
export const renew = refreshToken =>
  post('/api/v1/auth/refresh-token', {}, { Cookie: `refreshToken=${refreshToken}` });

const cookieValue = (response, name) =>
  (response.headers['set-cookie'] ?? [])
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);
export const tokensOf = response => ({
  accessToken: cookieValue(response, 'accessToken'),
  refreshToken: cookieValue(response, 'refreshToken'),
});
export const sessionCookies = tokens => [
  `accessToken=${tokens.accessToken}`,
  `refreshToken=${tokens.refreshToken}`,
];

export async function signIn(user) {
  const response = await login(user);
  expect(response.status).toBe(200);
  return tokensOf(response);
}
export async function renewed(tokens) {
  const response = await renew(tokens.refreshToken);
  expect(response.status).toBe(200);
  return tokensOf(response);
}

const liveRow = () => ({ isActive: true, isInvalidated: false, expiresAt: { gt: new Date() } });
export const liveTokens = user =>
  prisma.refreshToken.count({ where: { userId: user.id, ...liveRow() } });
/** The live tokens of the one sign-in this refresh token belongs to. */
export async function liveInSession(refreshToken) {
  const { familyId } = await prisma.refreshToken.findUniqueOrThrow({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    select: { familyId: true },
  });
  return prisma.refreshToken.count({ where: { familyId, ...liveRow() } });
}

export const profileStatus = async accessToken =>
  (
    await request(app)
      .get('/api/v1/auth/profile')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${accessToken}`)
  ).status;

/** What the tokens a renewal handed out are worth now. */
export async function worthOf(response) {
  const { accessToken, refreshToken } = tokensOf(response);
  return { access: await profileStatus(accessToken), refresh: (await renew(refreshToken)).status };
}

export const holdUser = user => tx =>
  tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`;
export const holdToken = refreshToken => tx =>
  tx.$queryRaw`SELECT id FROM "refresh_tokens" WHERE "tokenHash" = ${hashRefreshToken(refreshToken)} FOR UPDATE`;

/** Does a statement over the player's tokens reach `held` before `live`? */
async function reachedFirst(held, live) {
  const [row] = await prisma.$queryRaw`
    SELECT h.id < l.id AS "byId", h.ctid < l.ctid AS "byPlace"
    FROM "refresh_tokens" h, "refresh_tokens" l
    WHERE h."tokenHash" = ${hashRefreshToken(held)} AND l."tokenHash" = ${hashRefreshToken(live)}`;
  return row.byId && row.byPlace;
}

/**
 * A player whose `held` row a statement reaches before the `live` one. The
 * database may put a newer row in space an older one left, so a player whose
 * rows landed the other way round is set aside for a fresh one.
 */
export async function playerWith(makePlayer, arrange) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const user = await makePlayer();
    const rows = await arrange(user);
    if (await reachedFirst(rows.held, rows.live.refreshToken)) {
      return { user, ...rows };
    }
  }
  throw new Error('no player whose held row comes before the live one in ten attempts');
}

/** `held` is the used token the live one replaced, in the same session. */
export const withUsedToken = makePlayer =>
  playerWith(makePlayer, async user => {
    const first = await signIn(user);
    return { held: first.refreshToken, live: await renewed(first) };
  });

/** Send a request, and commit `change` while that request waits behind `lock`. */
export async function changeWhileQueued(client, lock, send, change) {
  const barrier = await holdLock(client, lock);
  const inFlight = Promise.resolve(send());
  try {
    await barrier.waitForQueued(1);
    await change();
  } finally {
    await barrier.release();
  }
  return inFlight;
}

/** A browser of its own: the cookie that names it, and a ban of it. */
export function createBrowser() {
  const device = crypto.randomBytes(32).toString('hex');
  return {
    cookie: `equoriaDevice=${device}`,
    ban: (issuedBy, sourceUser) =>
      prisma.conductBlock.create({
        data: {
          kind: 'device',
          value: sha256(device),
          reason: 'race check',
          issuedById: issuedBy.id,
          issuedByRole: 'moderator',
          sourceUserId: sourceUser.id,
        },
      }),
  };
}
