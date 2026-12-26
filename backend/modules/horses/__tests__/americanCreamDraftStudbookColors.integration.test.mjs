/**
 * American Cream Draft: new horses only in the colors the main studbook fully registers, against the real database
 * (Equoria-wboyb; owner rulings Q-DESK-680 A, 693, 1090 A and 1091 A).
 *
 * The data-only migration 20261225120000_american_cream_draft_studbook_colors turns the prior row into the seed row, twice
 * over, without touching any other row or key, and real new horses (the creation service and the Horse Trader route) are
 * all Gold Champagne or Gold Cream Champagne without Sabino 1 or Rabicano. The old values were read from the seed file
 * before this change and are typed here, never derived from today's seed.
 * Real app, real database (a private lane or equoria_test), real SQL, no mocks of Equoria code: Math.random is seeded so
 * every run rolls the same horses. Fixtures are test-owned and removed by id, fail-loud.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const breedName = 'American Cream Draft';
const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261225120000_american_cream_draft_studbook_colors/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);\r?$/gm, '')
  .split(/;\r?$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

// Old contract, only the keys this change replaces.
const old = {
  alleleWeights: {
    E_Extension: { 'e/e': 0.88, 'E/e': 0.1, 'E/E': 0.02 },
    Ch_Champagne: { 'n/n': 0.08, 'Ch/n': 0.55, 'Ch/Ch': 0.37 },
    SB1_Sabino1: { 'n/n': 0.85, 'SB1/n': 0.15 },
  },
  booleanModifiersPrevalence: { rabicano: 0.03 },
};
// New contract, typed.
const approved = {
  alleleWeights: {
    E_Extension: { 'e/e': 1 },
    Ch_Champagne: { 'Ch/n': 0.598, 'Ch/Ch': 0.402 },
    SB1_Sabino1: { 'n/n': 1 },
  },
  booleanModifiersPrevalence: { rabicano: 0 },
};
const registeredCoats = ['Gold Champagne', 'Gold Cream Champagne'];

const seed = readBreed(breedName);
const copyOf = value => JSON.parse(JSON.stringify(value));

function priorProfile() {
  const previous = copyOf(seed.profile);
  for (const [section, values] of Object.entries(old)) {
    Object.assign(previous[section], copyOf(values));
  }
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);
const cleanup = createCleanupTracker();
const tag = randomBytes(6).toString('hex');
let breed;
let owner;

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: breedName } });
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `creamdraft-${tag}@test.invalid`,
      username: `creamdraft${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Cream',
      lastName: 'Draft',
      money: 100000,
      settings: {},
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: owner.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
}, 60000);

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(() => cleanup.run(), 60000);

describe('American Cream Draft studbook colors: the migration', () => {
  it('has one committed statement, and no line of it names the horses table', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(sql).not.toContain('"horses"');
  });

  it('the database row is the seed file, with the approved values', () => {
    expect(breed.breedGeneticProfile).toEqual(seed.profile);
    for (const [section, values] of Object.entries(approved)) {
      for (const [key, value] of Object.entries(values)) {
        expect([section, key, breed.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
      }
    }
  });

  it('turns the old row into the seed, changes nothing on a second run, and leaves other rows and horses alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`CREATE TEMP TABLE "horses" ("id" int PRIMARY KEY, "breedId" int, "colorGenotype" jsonb, "phenotype" jsonb) ON COMMIT DROP`;
      const horse = {
        id: 1,
        breedId: 0,
        colorGenotype: { E_Extension: 'E/e', Ch_Champagne: 'n/n', SB1_Sabino1: 'SB1/n' },
        phenotype: { colorName: 'Standard Bay', modifiers: { isRabicano: true } },
      };
      await tx.$executeRaw`INSERT INTO "horses" VALUES
        (${horse.id}, ${horse.breedId}, ${JSON.stringify(horse.colorGenotype)}::jsonb, ${JSON.stringify(horse.phenotype)}::jsonb)`;
      for (const [id, name] of [breedName, `Another ${breedName}`, 'American Belgian Draft'].entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(priorProfile())}::jsonb)`;
      }
      const wanted = [
        { id: 0, name: breedName, breedGeneticProfile: seed.profile },
        { id: 1, name: `Another ${breedName}`, breedGeneticProfile: priorProfile() },
        { id: 2, name: 'American Belgian Draft', breedGeneticProfile: priorProfile() },
      ];
      for (const changed of [1, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
        expect(await tx.$queryRaw`SELECT * FROM "horses"`).toEqual([horse]);
      }
    });
  }, 60000);

  it('leaves rows without a full profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, ${breedName}, NULL), (2, ${breedName}, 'null'::jsonb), (3, ${breedName}, '[]'::jsonb),
        (4, ${breedName}, '"legacy"'::jsonb), (5, ${breedName}, '{"alleleWeights": {}}'::jsonb),
        (6, ${breedName}, '{"booleanModifiersPrevalence": {}}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});

describe('American Cream Draft studbook colors: real new horses', () => {
  const offBook = async ids => {
    const horses = await prisma.horse.findMany({
      where: { id: { in: ids } },
      select: { colorGenotype: true, phenotype: true },
    });
    expect(horses).toHaveLength(ids.length);
    return horses
      .filter(
        ({ colorGenotype, phenotype }) =>
          !registeredCoats.includes(phenotype.colorName) ||
          colorGenotype.SB1_Sabino1 !== 'n/n' ||
          phenotype.modifiers.isRabicano !== false,
      )
      .map(({ colorGenotype, phenotype }) => [phenotype.colorName, colorGenotype.SB1_Sabino1, phenotype.modifiers]);
  };

  it('the creation service makes only fully registered coats', async () => {
    jest.spyOn(Math, 'random').mockImplementation(seededRng(20261409));
    const ids = [];
    for (let i = 0; i < 60; i++) {
      const { status, body } = await createHorseFromRequest(
        { name: `CreamDraft ${i} ${tag}`, breedId: breed.id, age: 3, sex: i % 2 ? 'Mare' : 'Stallion' },
        owner.id,
      );
      expect([status, body.message]).toEqual([201, body.message]);
      ids.push(body.data.id);
    }
    expect(await offBook(ids)).toEqual([]);
  }, 120000);

  it('the Horse Trader sells only fully registered coats', async () => {
    jest.spyOn(Math, 'random').mockImplementation(seededRng(20261410));
    const token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    const ids = [];
    for (let i = 0; i < 10; i++) {
      const csrf = await fetchCsrf(app);
      const res = await request(app)
        .post('/api/v1/marketplace/store/buy')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({ breedId: breed.id, sex: i % 2 ? 'Mare' : 'Stallion' });
      expect(res.status).toBe(201);
      ids.push(res.body.data.horse.id);
    }
    expect(await offBook(ids)).toEqual([]);
  }, 120000);
});
