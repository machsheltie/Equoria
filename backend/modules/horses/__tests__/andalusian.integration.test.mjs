/**
 * Andalusian against the real database (Equoria-bdfp3): one breed data set. The database row is the
 * seed file, so the color corrections (rare double cream, gray 48 per cent, face white 34 per cent)
 * reach the stored profile and the public breed list still shows the breed without any odds.
 *
 * Real DB (equoria_test or its private lane), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Andalusian';

describe('Andalusian in the real database (Equoria-bdfp3)', () => {
  let row;
  let seedProfile;
  let seedDefaultTrait;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Andalusian.txt'), 'utf8'),
      'Andalusian.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
    expect(row.defaultTrait).toBe('Dressage');
  });

  it('stores the corrected colors: gray 48, face white 34, rare double cream', () => {
    const { alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.52, 'G/g': 0.31, 'G/G': 0.17 });
    expect(alleleWeights.Cr_Cream['Cr/Cr']).toBe(0.004);
    expect(markingBias.face.none).toBe(0.66);
  });

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
