/**
 * Sentinel test for horse-sex canonicalization (Equoria-duz2).
 *
 * Proves three things:
 *   1. The pure helper rejects unknown values and case-folds known ones.
 *   2. The Prisma `$extends` interceptor on `prisma.horse.create` /
 *      `horse.update` / `horse.upsert` / `horse.createMany` rewrites
 *      whatever casing arrives into the canonical Title Case form before
 *      the row is persisted. This is the defense-in-depth chokepoint —
 *      every write path (controllers, seeds, tests, scripts) flows through
 *      it.
 *   3. Invalid sex values are rejected at the client layer, not silently
 *      stored as-is.
 *
 * If anyone re-introduces the original drift (e.g. the marketplace store
 * endpoint persisting 'mare' lowercase, or a new seed dropping 'STALLION'
 * uppercase) these assertions fail loudly.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  canonicalizeHorseSex,
  canonicalizeHorseSexOrNull,
  horseSexFilterValues,
  canonicalHorseSexValues,
} from '../../../../packages/database/horseSexCanonical.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const fixtureNamePrefix = 'TestFixture-CanonicalSex-';

async function cleanupFixtures() {
  await prisma.horse.deleteMany({
    where: { name: { startsWith: fixtureNamePrefix } },
  });
}

describe('canonicalizeHorseSex (pure helper)', () => {
  it.each([
    ['mare', 'Mare'],
    ['MARE', 'Mare'],
    ['Mare', 'Mare'],
    ['stallion', 'Stallion'],
    ['STALLION', 'Stallion'],
    ['filly', 'Filly'],
    ['colt', 'Colt'],
    ['  mare  ', 'Mare'],
  ])('canonicalizes %j → %j', (input, expected) => {
    expect(canonicalizeHorseSex(input)).toBe(expected);
  });

  it('throws RangeError on unknown values', () => {
    expect(() => canonicalizeHorseSex('alien')).toThrow(RangeError);
    // Owner ruling 2026-08-19 (Equoria-z92x3): no rigs and no geldings. Old contract: 'Rig' was canonical.
    expect(() => canonicalizeHorseSex('rig')).toThrow(RangeError);
    expect(() => canonicalizeHorseSex('Gelding')).toThrow(RangeError);
    expect(() => canonicalizeHorseSex('')).toThrow(RangeError);
  });

  it('throws TypeError on non-string input', () => {
    expect(() => canonicalizeHorseSex(null)).toThrow(TypeError);
    expect(() => canonicalizeHorseSex(undefined)).toThrow(TypeError);
    expect(() => canonicalizeHorseSex(42)).toThrow(TypeError);
  });

  it('canonicalizeHorseSexOrNull tolerates null/undefined/empty', () => {
    expect(canonicalizeHorseSexOrNull(null)).toBeNull();
    expect(canonicalizeHorseSexOrNull(undefined)).toBeNull();
    expect(canonicalizeHorseSexOrNull('')).toBeNull();
    expect(canonicalizeHorseSexOrNull('mare')).toBe('Mare');
  });

  it('canonical list contains exactly the expected values', () => {
    expect([...canonicalHorseSexValues].sort()).toEqual(['Colt', 'Filly', 'Mare', 'Stallion']);
  });
});

describe('Prisma $extends — canonicalizes sex on every horse write', () => {
  let breed;

  afterEach(async () => {
    await cleanupFixtures();
  });

  afterAll(async () => {
    await cleanupFixtures();
    if (breed) {
      await prisma.breed.deleteMany({ where: { id: breed.id } });
    }
  });

  beforeAll(async () => {
    // Its own breed: a borrowed one can be deleted by a file running beside this one (Equoria-zvib4).
    breed = await prisma.breed.create({
      data: {
        name: `TestFixture-zvib4-sex-${randomBytes(6).toString('hex')}`,
        description: 'sex canonicalization breed',
      },
    });
  });

  it('horse.create — lowercase "mare" persists as "Mare"', async () => {
    const created = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixtureNamePrefix}lowercase`,
        sex: 'mare',
        dateOfBirth: new Date('2020-01-01'),
        breedId: breed.id,
      }),
    });
    expect(created.sex).toBe('Mare');
    const reread = await prisma.horse.findUnique({ where: { id: created.id } });
    expect(reread.sex).toBe('Mare');
  });

  it('horse.create — uppercase "STALLION" persists as "Stallion"', async () => {
    const created = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixtureNamePrefix}uppercase`,
        sex: 'STALLION',
        dateOfBirth: new Date('2020-01-01'),
        breedId: breed.id,
      }),
    });
    expect(created.sex).toBe('Stallion');
  });

  it('horse.create — Title Case "Filly" passes through unchanged', async () => {
    const created = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixtureNamePrefix}titlecase`,
        sex: 'Filly',
        dateOfBirth: new Date('2024-01-01'),
        breedId: breed.id,
      }),
    });
    expect(created.sex).toBe('Filly');
  });

  it('horse.create — invalid sex is rejected at the client layer', async () => {
    await expect(
      prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: `${fixtureNamePrefix}invalid`,
          sex: 'alien',
          dateOfBirth: new Date('2020-01-01'),
          breedId: breed.id,
        }),
      }),
    ).rejects.toThrow(/not a recognized horse sex/);
  });

  it('horse.update — lowercase "mare" persists as "Mare"', async () => {
    const created = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixtureNamePrefix}update-target`,
        sex: 'colt',
        dateOfBirth: new Date('2024-01-01'),
        breedId: breed.id,
      }),
    });
    expect(created.sex).toBe('Colt');
    const updated = await prisma.horse.update({
      where: { id: created.id },
      data: { sex: 'mare' },
    });
    expect(updated.sex).toBe('Mare');
  });

  it('horse.upsert — sex canonicalized on create branch', async () => {
    const upserted = await prisma.horse.upsert({
      where: { id: -424242 },
      update: { sex: 'mare' },
      create: await testHorseData(prisma, {
        name: `${fixtureNamePrefix}upsert`,
        sex: 'STALLION',
        dateOfBirth: new Date('2020-01-01'),
        breedId: breed.id,
      }),
    });
    expect(upserted.sex).toBe('Stallion');
  });

  it('horse.createMany — every row canonicalized', async () => {
    await prisma.horse.createMany({
      data: await Promise.all(
        [
          {
            name: `${fixtureNamePrefix}many-1`,
            sex: 'mare',
            dateOfBirth: new Date('2020-01-01'),
            breedId: breed.id,
          },
          {
            name: `${fixtureNamePrefix}many-2`,
            sex: 'STALLION',
            dateOfBirth: new Date('2020-01-01'),
            breedId: breed.id,
          },
        ].map(row => testHorseData(prisma, row)),
      ),
    });
    const rows = await prisma.horse.findMany({
      where: { name: { startsWith: `${fixtureNamePrefix}many-` } },
      orderBy: { name: 'asc' },
    });
    expect(rows.map(r => r.sex)).toEqual(['Mare', 'Stallion']);
  });
});

describe('horseSexFilterValues — browse sex groups (Equoria-di2n5)', () => {
  it('Mare expands to mares and fillies', () => {
    expect(horseSexFilterValues('Mare')).toEqual(['Mare', 'Filly']);
  });

  it('Stallion expands to stallions and colts', () => {
    expect(horseSexFilterValues('Stallion')).toEqual(['Stallion', 'Colt']);
  });

  it('accepts any casing, like canonicalizeHorseSex', () => {
    expect(horseSexFilterValues('mare')).toEqual(['Mare', 'Filly']);
    expect(horseSexFilterValues('  STALLION ')).toEqual(['Stallion', 'Colt']);
  });

  it('a young-horse value groups to itself (no upward widening)', () => {
    expect(horseSexFilterValues('Filly')).toEqual(['Filly']);
    expect(horseSexFilterValues('colt')).toEqual(['Colt']);
  });

  it('every canonical value is expandable, and every expansion is canonical', () => {
    for (const value of canonicalHorseSexValues) {
      const expansion = horseSexFilterValues(value);
      expect(expansion).toContain(value);
      for (const v of expansion) {
        expect(canonicalHorseSexValues).toContain(v);
      }
    }
  });

  it('rejects an unknown value rather than returning an empty group', () => {
    expect(() => horseSexFilterValues('Gelding')).toThrow(RangeError);
    expect(() => horseSexFilterValues(null)).toThrow(TypeError);
  });

  it('the returned array is a copy — callers cannot mutate the group table', () => {
    const first = horseSexFilterValues('Mare');
    first.push('Stallion');
    expect(horseSexFilterValues('Mare')).toEqual(['Mare', 'Filly']);
  });
});
