/**
 * Production-mode page fallback probe (Equoria-8lbew).
 *
 * Run as a child process by __tests__/notFoundPageFallback.integration.test.mjs, for the same
 * reason as the CSRF production probe: app.mjs reads the built page once, when it is first
 * imported with NODE_ENV=production.
 *
 * Input: FALLBACK_PROBE_PLAYER (JSON {id, email, role}), FALLBACK_PROBE_URLS (JSON list) and
 * FALLBACK_PROBE_AGENT (a browser name of the caller's own, which finds the records again).
 * Output: one JSON line between sentinels: { answers, records }.
 */

import request from 'supertest';

process.env.NODE_ENV = 'production';

const { default: app } = await import('../../app.mjs');
const { default: prisma } = await import('../../../packages/database/prismaClient.mjs');
const { generateTestToken } = await import('../../tests/helpers/authHelper.mjs');
const { fetchCsrf } = await import('../../tests/helpers/csrfHelper.mjs');

const SENTINEL = '__fallbackProbeJson__';
const origin = 'http://localhost:3000';
const userAgent = process.env.FALLBACK_PROBE_AGENT;

try {
  const token = generateTestToken(JSON.parse(process.env.FALLBACK_PROBE_PLAYER));
  const signedIn = { Authorization: `Bearer ${token}`, Origin: origin, 'User-Agent': userAgent };
  const answers = {};
  const note = (name, res) => {
    answers[name] = { status: res.status, type: res.type, message: res.body?.message ?? null };
  };

  for (const url of JSON.parse(process.env.FALLBACK_PROBE_URLS)) {
    note(`GET ${url}`, await request(app).get(url).set(signedIn));
  }

  const { csrfToken, csrfCookie } = await fetchCsrf(app, {
    origin,
    extraCookies: `accessToken=${token}`,
  });
  note(
    'POST /API/V1/auth/nothing',
    await request(app)
      .post('/API/V1/auth/nothing')
      .set(signedIn)
      .set('Cookie', [csrfCookie, `accessToken=${token}`])
      .set('X-CSRF-Token', csrfToken)
      .send({}),
  );

  // The record is written after the answer.
  const deadline = Date.now() + 5000;
  while ((await prisma.auditLog.count({ where: { userAgent } })) === 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  await new Promise(resolve => setTimeout(resolve, 200));
  const rows = await prisma.auditLog.findMany({ where: { userAgent } });
  await prisma.$disconnect();

  const records = rows.map(({ userId, statusCode, success }) => ({ userId, statusCode, success }));
  process.stdout.write(`${SENTINEL}${JSON.stringify({ answers, records })}${SENTINEL}\n`, () =>
    process.exit(0),
  );
} catch (err) {
  process.stderr.write(`page fallback probe failed: ${err?.stack ?? err}\n`, () => process.exit(1));
}
