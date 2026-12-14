import { describe, expect, it } from '@jest/globals';
import express from 'express';
import request from 'supertest';

import { createRateLimiter } from '../middleware/rateLimiting/rateLimiterFactory.mjs';

function createRedisCommandRecorder() {
  const commands = [];
  const client = {
    sendCommand: async command => {
      commands.push(command);
      if (command[0] === 'SCRIPT') {
        return `sha-${commands.length}`;
      }
      if (command[0] === 'EVALSHA') {
        return [1, 1000];
      }
      throw new Error(`Unexpected Redis command: ${command[0]}`);
    },
  };

  return { client, commands };
}

describe('rate limiter ownership boundaries', () => {
  it('uses the injected healthy Redis client for real middleware requests', async () => {
    const { client, commands } = createRedisCommandRecorder();
    const limiter = createRateLimiter(
      { keyPrefix: 'rl:ownership-healthy', windowMs: 60_000, max: 10 },
      { redisClient: client, isRedisConnected: () => true },
    );
    const app = express();
    app.get('/limited', limiter, (_req, res) => res.status(200).json({ ok: true }));

    const response = await request(app).get('/limited');

    expect(response.status).toBe(200);
    expect(commands.some(command => command[0] === 'SCRIPT')).toBe(true);
    expect(commands.some(command => command[0] === 'EVALSHA')).toBe(true);
  });

  it('fails open by default when Redis is unavailable', async () => {
    const limiter = createRateLimiter(
      { keyPrefix: 'rl:ownership-fail-open', windowMs: 60_000, max: 10 },
      { redisClient: null, isRedisConnected: () => false, redisExpected: () => true },
    );
    const app = express();
    app.get('/fallback', limiter, (_req, res) => res.status(200).json({ ok: true }));

    const response = await request(app).get('/fallback');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });
});
