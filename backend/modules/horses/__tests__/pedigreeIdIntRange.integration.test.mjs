/**
 * sireId, damId and breedId stay inside the Postgres Int range (Equoria-16tb5).
 *
 * Follow-up to Equoria-939jg. validateHorseCreation accepted any positive
 * integer for these three body fields, so a value above 2147483647 would reach
 * Prisma and answer 500 instead of 400.
 *
 * POST /api/v1/horses is closed (403 before any validation runs, see
 * horseCreationEndpointClosed.integration.test.mjs), so no live route carries
 * this chain. These tests therefore mount the real exported validator chain,
 * with the real JSON parser, on a bare Express app, and ask the real chain for
 * its answer. Nothing is mocked.
 */

import { describe, it, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';

import { validateHorseCreation, maxPostgresInt } from '../routes/_validators.mjs';

const app = express();
app.use(express.json());
app.post('/validate', validateHorseCreation, (req, res) => res.status(200).json({ success: true }));

const post = body => request(app).post('/validate').send(body);
const base = { name: 'Moonlit Ridge', breedId: 1, sex: 'Mare' };
const maxInt = 2147483647;

describe('pedigree and breed ids respect the Postgres Int range (Equoria-16tb5)', () => {
  it('shares one max-Int constant', () => {
    expect(maxPostgresInt).toBe(maxInt);
  });

  it.each(['breedId', 'sireId', 'damId'])('%s above the Int max answers 400, never a 500', async field => {
    const res = await post({ ...base, [field]: maxInt + 1 });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.some(e => e.path === field)).toBe(true);
  });

  it.each(['breedId', 'sireId', 'damId'])('%s far beyond the Int max (as a string) answers 400', async field => {
    const res = await post({ ...base, [field]: '99999999999999999999' });
    expect(res.status).toBe(400);
  });

  it.each(['breedId', 'sireId', 'damId'])('%s at exactly the Int max passes validation', async field => {
    const res = await post({ ...base, [field]: maxInt });
    expect(res.status).toBe(200);
  });

  it.each(['breedId', 'sireId', 'damId'])('%s in range still passes and 0 still fails', async field => {
    expect((await post({ ...base, [field]: 7 })).status).toBe(200);
    expect((await post({ ...base, [field]: 0 })).status).toBe(400);
  });
});
// throwaway: run by name for Equoria-lvdh1
