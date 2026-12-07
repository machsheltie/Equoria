import { describe, it } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createRateLimiter } from '../middleware/rateLimiting.mjs';

function createProbeApp() {
  const app = express();
  app.set('trust proxy', 'loopback');
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2, useEnvOverride: false });
  const accountA = { id: 'rate-limit-account-a' };

  const reportUsage = (req, res) => res.json({ used: req.rateLimit.used });
  app.get(
    '/account-a',
    (req, _res, next) => {
      req.user = accountA;
      next();
    },
    limiter,
    reportUsage,
  );
  app.post(
    '/account-a/other',
    (req, _res, next) => {
      req.user = accountA;
      next();
    },
    limiter,
    reportUsage,
  );
  app.get(
    '/account-b',
    (req, _res, next) => {
      req.user = { id: 'rate-limit-account-b' };
      next();
    },
    limiter,
    reportUsage,
  );
  app.get('/anonymous', limiter, reportUsage);
  return request(app);
}

describe('createRateLimiter request buckets', () => {
  it('counts one account against the same limiter across request methods and paths', async () => {
    const probe = createProbeApp();

    await probe.get('/account-a').expect(200, { used: 1 });
    await probe.post('/account-a/other').expect(200, { used: 2 });
    await probe.get('/account-a').expect(429);
  });

  it('counts distinct anonymous client IPs separately', async () => {
    const probe = createProbeApp();

    await probe.get('/anonymous').set('X-Forwarded-For', '192.0.2.10').expect(200, { used: 1 });
    await probe.get('/anonymous').set('X-Forwarded-For', '192.0.2.10').expect(200, { used: 2 });
    await probe.get('/anonymous').set('X-Forwarded-For', '192.0.2.10').expect(429);
    await probe.get('/anonymous').set('X-Forwarded-For', '2001:db8::20').expect(200, { used: 1 });
  });

  it('keeps authenticated accounts and anonymous traffic at the same IP in separate buckets', async () => {
    const probe = createProbeApp();

    await probe.get('/account-a').expect(200, { used: 1 });
    await probe.get('/account-b').expect(200, { used: 1 });
    await probe.get('/anonymous').expect(200, { used: 1 });
    await probe.get('/anonymous').expect(200, { used: 2 });
    await probe.get('/anonymous').expect(429);
    await probe.get('/account-b').expect(200, { used: 2 });
  });
});
