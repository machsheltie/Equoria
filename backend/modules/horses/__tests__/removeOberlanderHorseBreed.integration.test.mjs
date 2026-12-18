/**
 * The Oberlander Horse is out of the game (owner ruling Q-DESK-945, 2026-12-18, Equoria-ibzte:
 * "retire the Oberlander Horse and keep only South German Coldblood").
 *
 * Real DB (the lane database), real migration file, no mocks:
 *  - no database row, no seed file, no starter-stats entry, so nothing can seed or create a horse of it;
 *  - the public breed list the player picks from does not offer it;
 *  - the removal migration deletes an Oberlander Horse row by name, a second run changes nothing, other
 *    breeds are untouched, and a row a horse still uses is kept (a player horse never loses its
 *    breed through the migration). Each replay runs in a transaction that is rolled back.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateStoreStats } from '../services/horseStarterStats.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { removedBreeds } from './breedMigrationCorrections.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Oberlander Horse';
const migrationsDir = resolve(here, '../../../../packages/database/prisma/migrations');
const removalSql = readFileSync(join(migrationsDir, removedBreeds[breedName], 'migration.sql'), 'utf8');
const memoryLimitBytes = 1.5 * 1024 * 1024 * 1024;

class Rollback extends Error {}

/** Run `work` in a transaction and roll it back; returns what `work` returned. */
async function inRolledBackTransaction(work) {
  let result;
  await expect(
    prisma.$transaction(
      async tx => {
        result = await work(tx);
        throw new Rollback('roll back');
      },
      { timeout: 60000 },
    ),
  ).rejects.toBeInstanceOf(Rollback);
  return result;
}

const insertBreed = tx =>
  tx.breed.create({ data: { name: breedName, defaultTrait: 'Pleasure Driving', breedGeneticProfile: {} } });
const rowCount = tx => tx.breed.count({ where: { name: breedName } });

describe('Oberlander Horse is removed from the game (Q-DESK-945)', () => {
  afterAll(async () => {
    expect(process.memoryUsage().rss).toBeLessThan(memoryLimitBytes);
    await prisma.$disconnect();
  });

  it('has no database row, no seed file and no starter-stats entry', async () => {
    expect(await prisma.breed.count({ where: { name: { contains: 'Oberl', mode: 'insensitive' } } })).toBe(0);
    expect(await prisma.breed.count({ where: { name: breedName } })).toBe(0);
    const seedRows = await loadBreedSourceRows();
    expect(seedRows.has(breedName)).toBe(false);
    expect(seedRows.size).toBe(breedRosterCount);
    expect(() => generateStoreStats(breedName)).toThrow(/No starter-stats profile/);
  });

  it('is not in the public breed list the player picks from', async () => {
    await invalidateCachePattern('breeds:*');
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    expect(res.body.data.some(breed => /oberl/i.test(breed.name))).toBe(false);
    expect(res.body.data.some(breed => breed.name === 'South German Coldblood')).toBe(true);
  });

  it('the removal migration deletes the row by name, leaves other breeds alone, and is idempotent', async () => {
    const outcome = await inRolledBackTransaction(async tx => {
      await insertBreed(tx);
      const breedsBefore = await tx.breed.count();
      expect(await rowCount(tx)).toBe(1);
      await tx.$executeRawUnsafe(removalSql);
      const afterFirst = { oberlander: await rowCount(tx), all: await tx.breed.count() };
      await tx.$executeRawUnsafe(removalSql);
      const afterSecond = { oberlander: await rowCount(tx), all: await tx.breed.count() };
      return { breedsBefore, afterFirst, afterSecond };
    });
    expect(outcome.afterFirst).toEqual({ oberlander: 0, all: outcome.breedsBefore - 1 });
    expect(outcome.afterSecond).toEqual(outcome.afterFirst);
    expect(await prisma.breed.count({ where: { name: breedName } })).toBe(0);
  });

  it('a database that never had the row is unchanged by the migration', async () => {
    const outcome = await inRolledBackTransaction(async tx => {
      const before = await tx.breed.count();
      await tx.$executeRawUnsafe(removalSql);
      return { before, after: await tx.breed.count() };
    });
    expect(outcome.after).toBe(outcome.before);
  });

  it('keeps the row, and the horse on it, when a horse still uses the breed', async () => {
    const uniq = randomBytes(6).toString('hex');
    const outcome = await inRolledBackTransaction(async tx => {
      const breed = await insertBreed(tx);
      const user = await tx.user.create({
        data: {
          emailVerified: true,
          email: `testfixture-ibzte-${uniq}@test.com`,
          username: `TestFixtureibzte${uniq}`,
          password: 'irrelevant-hash',
          firstName: 'Ibzte',
          lastName: 'Tester',
          money: 1000,
        },
      });
      const horse = await tx.horse.create({
        data: await testHorseData(tx, {
          name: `TestFixture-ibzte-horse-${uniq}`,
          sex: 'Mare',
          age: 5,
          userId: user.id,
          breedId: breed.id,
        }),
      });
      await tx.$executeRawUnsafe(removalSql);
      const kept = await tx.horse.findUnique({ where: { id: horse.id }, select: { breedId: true } });
      return { breedId: breed.id, kept, rows: await rowCount(tx) };
    });
    expect(outcome.rows).toBe(1);
    expect(outcome.kept.breedId).toBe(outcome.breedId);
  });
});
