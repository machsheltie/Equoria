import { describe, expect, it } from '@jest/globals';
import express from 'express';
import request from 'supertest';

import { createRateLimiter } from '../middleware/rateLimiting/rateLimiterFactory.mjs';

describe('rate limiter in-memory behavior', () => {
  it('allows requests under the cap and answers 429 with the standard body over it', async () => {
    const limiter = createRateLimiter({
      keyPrefix: 'rl:ownership-cap',
      windowMs: 60_000,
      max: 2,
      useEnvOverride: false,
      message: 'Slow down',
    });
    const app = express();
    app.get('/limited', limiter, (_req, res) => res.status(200).json({ ok: true }));

    expect((await request(app).get('/limited')).status).toBe(200);
    expect((await request(app).get('/limited')).status).toBe(200);
    const blocked = await request(app).get('/limited');

    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      success: false,
      status: 'error',
      message: 'Slow down',
      retryAfter: 60,
      limit: 2,
      window: 60,
    });
    expect(blocked.headers).toHaveProperty('ratelimit-limit', '2');
  });

  it('counts each caller separately', async () => {
    const limiter = createRateLimiter({
      keyPrefix: 'rl:ownership-keys',
      windowMs: 60_000,
      max: 1,
      useEnvOverride: false,
    });
    const app = express();
    app.use((req, _res, next) => {
      req.user = { id: req.get('x-test-user') };
      next();
    });
    app.get('/limited', limiter, (_req, res) => res.status(200).json({ ok: true }));

    expect((await request(app).get('/limited').set('x-test-user', 'a')).status).toBe(200);
    expect((await request(app).get('/limited').set('x-test-user', 'b')).status).toBe(200);
    expect((await request(app).get('/limited').set('x-test-user', 'a')).status).toBe(429);
  });
});
