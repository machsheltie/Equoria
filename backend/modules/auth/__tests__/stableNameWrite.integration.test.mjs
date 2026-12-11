/**
 * Equoria-e31ko.2 (design draft CR-16): the stable-name write path normalizes once and
 * checks 3 to 40 Unicode code points once. Real route, real database, scoped fixtures.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const PREFIX = 'TestFixture-crestName';
const cleanup = createCleanupTracker();
afterEach(() => cleanup.run());

async function makePlayer() {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `crestname_${suffix}`,
      email: `${PREFIX}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Stable',
      lastName: 'Name',
      money: 1000,
    },
  });
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
  return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

async function putProfile(token, body) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .put('/api/v1/auth/profile')
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

const storedName = async userId => {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } });
  return row.settings?.stableName;
};

describe('stable name write path (CR-16)', () => {
  it('counts code points: forty emoji are saved, forty-one are refused and change nothing', async () => {
    const { user, token } = await makePlayer();
    const forty = '\u{1F40E}'.repeat(40);

    const saved = await putProfile(token, { stableName: forty });
    expect(saved.status).toBe(200);
    expect(saved.body.data.user.stableName).toBe(forty);
    expect(await storedName(user.id)).toBe(forty);

    const refused = await putProfile(token, { stableName: '\u{1F40E}'.repeat(41) });
    expect(refused.status).toBe(400);
    expect(await storedName(user.id)).toBe(forty);
  }, 60000);

  it('counts a decomposed name after NFC: eighty code points sent, forty saved, forty-one letters refused', async () => {
    const { user, token } = await makePlayer();
    const decomposed = 'e\u0301'.repeat(40);

    const saved = await putProfile(token, { stableName: decomposed });
    expect(saved.status).toBe(200);
    expect(await storedName(user.id)).toBe('\u00e9'.repeat(40));

    const refused = await putProfile(token, { stableName: 'e\u0301'.repeat(41) });
    expect(refused.status).toBe(400);
    expect(await storedName(user.id)).toBe('\u00e9'.repeat(40));
  }, 60000);

  it('stores the normalizer output: bidi controls gone, line breaks as spaces, spaces collapsed', async () => {
    const { user, token } = await makePlayer();
    const saved = await putProfile(token, { stableName: '  Iron\u202e\tGate\n\n Farm\u200b  ' });
    expect(saved.status).toBe(200);
    expect(saved.body.data.user.stableName).toBe('Iron Gate Farm');
    expect(await storedName(user.id)).toBe('Iron Gate Farm');
  }, 60000);

  it('refuses a name that is too short only after cleaning, and a name of nothing but controls', async () => {
    const { user, token } = await makePlayer();
    for (const stableName of ['ab', '\u200b\u202e  \t\n', '   a\u200b\u202e   ', '\u0000\u0000\u0000']) {
      const res = await putProfile(token, { stableName });
      expect(res.status).toBe(400);
    }
    expect(await storedName(user.id)).toBeUndefined();
  }, 60000);

  it('refuses a stable name that is not text', async () => {
    const { user, token } = await makePlayer();
    for (const stableName of [42, ['Moonlit'], { name: 'Moonlit' }, null]) {
      const res = await putProfile(token, { stableName });
      expect(res.status).toBe(400);
    }
    expect(await storedName(user.id)).toBeUndefined();
  }, 60000);

  it('a NUL no longer breaks the write, and the name is saved without it', async () => {
    const { user, token } = await makePlayer();
    const saved = await putProfile(token, { stableName: 'Moon\u0000light' });
    expect(saved.status).toBe(200);
    expect(await storedName(user.id)).toBe('Moonlight');
  }, 60000);
  it('refuses oversize raw input instead of truncating it into a different name', async () => {
    const { user, token } = await makePlayer();
    const padded = await putProfile(token, { stableName: `abc${' '.repeat(1500)}def` });
    expect(padded.status).toBe(400);
    const huge = await putProfile(token, { stableName: '\u{1F40E}'.repeat(10000) });
    expect(huge.status).toBe(400);
    expect(await storedName(user.id)).toBeUndefined();
  }, 60000);

  it('refuses a lone surrogate with the plain refusal, never a 500', async () => {
    const { user, token } = await makePlayer();
    for (const stableName of ['ab\ud83d', '\ude00abc', 'Moon\ud83dlight']) {
      const res = await putProfile(token, { stableName });
      expect(res.status).toBe(400);
    }
    expect(await storedName(user.id)).toBeUndefined();
  }, 60000);
});
