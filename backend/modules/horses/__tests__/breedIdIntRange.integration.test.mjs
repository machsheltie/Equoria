/**
 * Breed id path parameter stays inside the Postgres Int range (Equoria-cxytp).
 *
 * GET /api/v1/breeds/:id and /:id/conformation-averages accepted any positive
 * integer, so an id above 2147483647 reached Prisma and the route answered 500.
 * Real Express app, real DB.
 */

import { describe, it, expect } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';

const tooBigId = '4632955656230740632';
const maxInt = 2147483647;

describe('breed id Int range (Equoria-cxytp)', () => {
  it('answers 400 for a breed id above the Int range', async () => {
    const res = await request(app).get(`/api/v1/breeds/${tooBigId}`);
    expect(res.status).toBe(400);
  });

  it('answers 400 for a conformation-averages breed id above the Int range', async () => {
    const res = await request(app).get(`/api/v1/breeds/${tooBigId}/conformation-averages`);
    expect(res.status).toBe(400);
  });

  it('answers 400 one above the Int max and does not 500 at the Int max', async () => {
    const over = await request(app).get(`/api/v1/breeds/${maxInt + 1}`);
    expect(over.status).toBe(400);
    const atMax = await request(app).get(`/api/v1/breeds/${maxInt}`);
    expect(atMax.status).toBe(404);
  });
});
