/**
 * Production-mode page fallback probe (Equoria-8lbew).
 *
 * Run as a child process by __tests__/notFoundPageFallback.integration.test.mjs, for the same
 * reason as the CSRF production probe: app.mjs reads the built page once, when it is first
 * imported with NODE_ENV=production.
 *
 * Input: FALLBACK_PROBE_PLAYER (JSON {id, email, role}), FALLBACK_PROBE_URLS,
 * FALLBACK_PROBE_HEADER_URLS (asked with GET and HEAD) and FALLBACK_PROBE_POSTS (JSON lists) and FALLBACK_PROBE_AGENT (a browser name of the caller's own,
 * which finds the records again). FRONTEND_DIST_DIR names the folder of the built page.
 * Output: one JSON line between sentinels: { answers, headed, records }.
 */

import { once } from 'node:events';
import http from 'node:http';

process.env.NODE_ENV = 'production';

const { default: app } = await import('../../app.mjs');
const { default: prisma } = await import('../../../packages/database/prismaClient.mjs');
const { generateTestToken } = await import('../../tests/helpers/authHelper.mjs');
const { fetchCsrf } = await import('../../tests/helpers/csrfHelper.mjs');

const SENTINEL = '__fallbackProbeJson__';
const origin = 'http://localhost:3000';
const userAgent = process.env.FALLBACK_PROBE_AGENT;

/** Sends the address exactly as written: request libraries tidy it first. */
const send = (port, method, path, headers) =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', part => {
        text += part;
      });
      res.on('end', () => {
        if (method === 'HEAD') {
          resolve({ status: res.statusCode, headers: res.headers, body: text });
          return;
        }
        const type = res.headers['content-type']?.split(';')[0] ?? null;
        const message = type === 'application/json' ? JSON.parse(text).message : text;
        resolve({ status: res.statusCode, type, message, headers: res.headers });
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(method === 'POST' ? '{}' : undefined);
  });

const server = app.listen(0, '127.0.0.1');

try {
  await once(server, 'listening');
  const { port } = server.address();
  const token = generateTestToken(JSON.parse(process.env.FALLBACK_PROBE_PLAYER));
  const signedIn = { Authorization: `Bearer ${token}`, Origin: origin, 'User-Agent': userAgent };
  const answers = {};
  const headed = {};
  const ask = async (method, url, headers) => {
    const { headers: _headers, ...answer } = await send(port, method, url, headers);
    return answer;
  };

  for (const url of JSON.parse(process.env.FALLBACK_PROBE_URLS)) {
    answers[`GET ${url}`] = await ask('GET', url, signedIn);
  }
  for (const url of JSON.parse(process.env.FALLBACK_PROBE_HEADER_URLS)) {
    const get = await send(port, 'GET', url, signedIn);
    const head = await send(port, 'HEAD', url, signedIn);
    headed[url] = { get: { status: get.status, headers: get.headers }, head };
  }

  const { csrfToken, csrfCookie } = await fetchCsrf(app, {
    origin,
    extraCookies: `accessToken=${token}`,
  });
  const posts = JSON.parse(process.env.FALLBACK_PROBE_POSTS);
  for (const url of posts) {
    answers[`POST ${url}`] = await ask('POST', url, {
      ...signedIn,
      Cookie: `${csrfCookie}; accessToken=${token}`,
      'X-CSRF-Token': csrfToken,
      'Content-Type': 'application/json',
      'Content-Length': 2,
    });
  }

  // The records are written after the answers.
  const deadline = Date.now() + 5000;
  while (
    (await prisma.auditLog.count({ where: { userAgent } })) < posts.length &&
    Date.now() < deadline
  ) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  await new Promise(resolve => setTimeout(resolve, 200));
  const rows = await prisma.auditLog.findMany({ where: { userAgent } });
  await prisma.$disconnect();

  const records = rows.map(({ userId, statusCode, success }) => ({ userId, statusCode, success }));
  process.stdout.write(
    `${SENTINEL}${JSON.stringify({ answers, headed, records })}${SENTINEL}\n`,
    () => process.exit(0),
  );
} catch (err) {
  process.stderr.write(`page fallback probe failed: ${err?.stack ?? err}\n`, () => process.exit(1));
}
