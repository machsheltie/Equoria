/**
 * Existing horses get Stacey's paintings (Equoria-fowzj).
 *
 * Runs each portrait migration's own SQL against real horses, inside a
 * transaction that is rolled back, so no other test's horses change.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { coatImageVariants, defaultHorseImageUrl } from '../services/coatImageService.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const saddlebredFolder = '/images/breeds/american_saddlebred';
const publicDir = fileURLToPath(new URL('../../../../frontend/public', import.meta.url));

/** The migration's statements, without the BEGIN and COMMIT the test's own transaction replaces. */
function statementsOf(migration) {
  const file = new URL(`../../../../packages/database/prisma/migrations/${migration}/migration.sql`, import.meta.url);
  const sql = readFileSync(file, 'utf8').replace(/^--.*$/gm, '');
  return sql
    .split(';')
    .map(statement => statement.trim())
    .filter(statement => statement && statement !== 'BEGIN' && statement !== 'COMMIT');
}

const keepsNothing = new Error('rolled back on purpose');

describe('portrait migrations', () => {
  const cleanup = createCleanupTracker();
  const tag = randomBytes(5).toString('hex');
  let user;

  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');

  beforeAll(async () => {
    user = await prisma.user.create({
      data: {
        email: `fowzj-${tag}@test.invalid`,
        username: `fowzj${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Coat',
        lastName: 'Portrait',
        emailVerified: true,
      },
      select: { id: true },
    });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  /** Runs the migration twice over horses with these colors and pictures; returns their pictures. */
  async function migrate(migration, breedName, horses) {
    const breed = await prisma.breed.findUniqueOrThrow({ where: { name: breedName }, select: { id: true } });
    const ids = [];
    for (const [colorName, imageUrl] of horses) {
      const horse = await createHorse({
        name: `Fowzj ${tag}`,
        age: 4,
        dateOfBirth: birthDateForAge(4),
        sex: 'Mare',
        breedId: breed.id,
        userId: user.id,
      });
      const phenotype = { ...horse.phenotype, colorName, shade: 'standard' };
      await prisma.horse.update({ where: { id: horse.id }, data: { phenotype, imageUrl } });
      ids.push(horse.id);
    }
    const pictures = async client => {
      const rows = await client.horse.findMany({ where: { id: { in: ids } }, select: { id: true, imageUrl: true } });
      return ids.map(id => rows.find(row => row.id === id).imageUrl);
    };
    let first;
    let second;
    await expect(
      prisma.$transaction(
        async tx => {
          for (const statement of statementsOf(migration)) {
            await tx.$executeRawUnsafe(statement);
          }
          first = await pictures(tx);
          for (const statement of statementsOf(migration)) {
            await tx.$executeRawUnsafe(statement);
          }
          second = await pictures(tx);
          throw keepsNothing;
        },
        { timeout: 60000 },
      ),
    ).rejects.toBe(keepsNothing);
    expect(second).toEqual(first);
    return first;
  }

  it('Saddlebreds move to her new paintings, and no picture is left broken', async () => {
    const chosen = '/images/breeds/american_saddlebred.png';
    const [none, byDefault, removed, borrowed, misspelled, kept, elsewhere, otherColor] = await migrate(
      '20261222780000_saddlebred_new_portraits',
      'American Saddlebred',
      [
        ['Rose Grey', null],
        ['Honey Bay', defaultHorseImageUrl],
        ['Blood Bay', `${saddlebredFolder}/bloodbay2.webp`],
        ['Silver Bay', `${saddlebredFolder}/standardbay1.webp`],
        ['Classic Champagne', `${saddlebredFolder}/classsicchampagne2.webp`],
        ['Dapple Grey', `${saddlebredFolder}/dapplegrey2.webp`],
        ['Blood Bay', chosen],
        ['An Older Color Name', `${saddlebredFolder}/classsicchampagne1.webp`],
      ],
    );
    expect(coatImageVariants('American Saddlebred', { colorName: 'Rose Grey' })).toContain(none);
    expect(byDefault).toBe(`${saddlebredFolder}/honeybay1.webp`);
    expect(removed).toBe(`${saddlebredFolder}/bloodbay1.webp`);
    expect(borrowed).toBe(`${saddlebredFolder}/silverbay1.webp`);
    expect(misspelled).toBe(`${saddlebredFolder}/classicchampagne1.webp`);
    expect(kept).toBe(`${saddlebredFolder}/dapplegrey2.webp`);
    expect(elsewhere).toBe(chosen);
    expect(otherColor).toBe(`${saddlebredFolder}/classicchampagne1.webp`);
    for (const picture of [none, byDefault, removed, borrowed, misspelled, kept, otherColor]) {
      expect({ picture, exists: existsSync(`${publicDir}${picture}`) }).toEqual({ picture, exists: true });
    }
  }, 120000);

  /** Breeds that had no coat pictures before. */
  it.each([
    ['Abaga', '20261222830000_abaga_portraits', 'Fading Black', 'Nonfading Black'],
    ['Abaco Barb', '20261222820000_abaco_barb_portraits', 'Blood Bay', 'Copper Bay'],
    ['Abyssinian', '20261222810000_abyssinian_portraits', 'Blood Bay', 'Copper Bay'],
    ['Adaev', '20261222800000_adaev_portraits', 'Blood Bay', 'Copper Bay'],
    ['Morgan', '20261222790000_morgan_portraits', 'Blood Bay', 'Dapple Grey'],
  ])(
    '%s horses with no picture get a painting of their color',
    async (breedName, migration, oneColor, otherColor) => {
      const chosen = '/images/breeds/arabian.png';
      const [none, byDefault, elsewhere, unpainted] = await migrate(migration, breedName, [
        [oneColor, null],
        [otherColor, defaultHorseImageUrl],
        [oneColor, chosen],
        ['Compound Dominant White', defaultHorseImageUrl],
      ]);
      expect(coatImageVariants(breedName, { colorName: oneColor })).toContain(none);
      expect(coatImageVariants(breedName, { colorName: otherColor })).toContain(byDefault);
      expect(elsewhere).toBe(chosen);
      expect(unpainted).toBe(defaultHorseImageUrl);
      for (const picture of [none, byDefault]) {
        expect({ picture, exists: existsSync(`${publicDir}${picture}`) }).toEqual({ picture, exists: true });
      }
    },
    120000,
  );
});
