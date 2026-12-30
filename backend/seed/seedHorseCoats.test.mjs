/**
 * seedHorseCoats.test.mjs (Equoria-yew2m, Codex review 1, finding 3)
 *
 * Every horse a seed makes gets its genes and coat the way any new horse without parents does: rolled from its breed
 * and stored whole, with the hidden records. Before, the seeds stored no coat at all, or a fixed color name without
 * genes, which the coat backfill never finds.
 *
 * Real seed functions on the real test database. The horses are this file's own and are removed again.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../packages/database/prismaClient.mjs';
import { calculatePhenotype } from '../modules/horses/services/phenotypeCalculationService.mjs';
import { coatColorNames } from '../modules/horses/services/coatColorNames.mjs';
import { readAppearanceGenomeRecord } from '../modules/horses/services/appearanceGenomeRecord.mjs';
import { createLeopardOwner } from '../modules/horses/__tests__/leopardFamilyFixtures.mjs';
import { madeWithNameRoll, nameRolls } from '../modules/horses/__tests__/chosenCoatRolls.mjs';
import { copiesIn, thirteenNames, namesByLpCopies } from '../modules/horses/__tests__/leopardSpellings.mjs';
import { seedHorses as seedNamedHorses } from './horseSeed.mjs';
import * as devData from './seedDevData.mjs';
import * as performanceData from './seedPerformanceData.mjs';
import { seedUserWithHorses } from './userSeed.mjs';
import * as testData from '../scripts/createTestData.mjs';

const tag = randomBytes(5).toString('hex');
const testUserEmail = 'test@example.com';
let owner;

const horsesOf = userId => prisma.horse.findMany({ where: { userId }, orderBy: { id: 'asc' } });

/** The genes, the coat they give and the hidden records are all there and agree. */
function expectWholeCoat(horse) {
  const { name, colorGenotype, phenotype, appearanceGenome, appearanceTendencies, sex } = horse;
  expect([name, Object.keys(colorGenotype ?? {}).length > 0]).toEqual([name, true]);
  expect(coatColorNames).toContain(phenotype?.colorName);
  expect(phenotype).toMatchObject({ shade: expect.any(String), legMarkings: expect.any(Object) });
  const { isGrey, isRoan, isAppaloosa, isWhite, isBrindle } = calculatePhenotype(colorGenotype);
  expect(phenotype).toMatchObject({ isGrey, isRoan, isAppaloosa, isWhite, isBrindle });
  if (thirteenNames.includes(phenotype.colorName)) {
    expect(namesByLpCopies[copiesIn(colorGenotype.LP_LeopardComplex)]).toContain(phenotype.colorName);
    expect(phenotype.leopardFamily).toEqual({ version: 1, familyWhite: 0 });
  }
  expect([name, readAppearanceGenomeRecord(appearanceGenome, { colorGenotype, sex }).state]).toEqual([name, 'current']);
  expect(appearanceTendencies).toEqual(expect.any(Object));
}

/** The one test account two of the seeds share; only the seeds make it. */
async function removeTestUser() {
  const user = await prisma.user.findUnique({ where: { email: testUserEmail }, select: { id: true } });
  if (user) {
    await prisma.groom.deleteMany({ where: { userId: user.id } });
    await prisma.horse.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
}

beforeAll(async () => {
  await removeTestUser();
  // seedPerformanceData gives horses to the accounts whose address starts like this.
  owner = await createLeopardOwner(`seed${tag}`, { email: `perftest-${tag}@test.invalid` });
}, 60000);

afterAll(async () => {
  await removeTestUser();
  if (owner) {
    await prisma.horse.deleteMany({ where: { userId: owner.id } });
    await prisma.user.delete({ where: { id: owner.id } });
  }
}, 60000);

describe('a seeded horse has genes and a coat', () => {
  it('horseSeed: rolled, not a fixed name', async () => {
    const made = await seedNamedHorses(prisma, [owner]);
    expect(made).toHaveLength(2);
    const stored = await horsesOf(owner.id);
    expect(stored.map(({ id }) => id)).toEqual(made.map(({ id }) => id));
    stored.forEach(expectWholeCoat);
    await prisma.horse.deleteMany({ where: { userId: owner.id } });
  }, 60000);

  it('seedDevData', async () => {
    const breeds = await prisma.breed.findMany({ where: { name: { in: ['Appaloosa', 'Thoroughbred'] } } });
    const horses = ['Appaloosa', 'Thoroughbred'].map((breed, i) => ({
      name: `seedCoat-${tag}-${i}`,
      sex: i === 0 ? 'Mare' : 'Stallion',
      age: 4,
      breed,
      userIdx: 0,
    }));
    await devData.seedHorses([owner], breeds, horses);
    const stored = await horsesOf(owner.id);
    expect(stored.map(({ name }) => name)).toEqual(horses.map(({ name }) => name));
    stored.forEach(expectWholeCoat);

    // A horse that is there already keeps everything it has.
    await devData.seedHorses([owner], breeds, horses);
    expect(await horsesOf(owner.id)).toEqual(stored);
    await prisma.horse.deleteMany({ where: { userId: owner.id } });
  }, 60000);

  it.each(['Near Leopard', 'Peacock Leopard'])(
    'seedDevData can give a %s (Equoria-2kyao, Q-DESK-1284 A)',
    async name => {
      const breeds = await prisma.breed.findMany({ where: { name: 'Appaloosa' } });
      let made = 0;
      const horse = await madeWithNameRoll(breeds[0].breedGeneticProfile, nameRolls[name], async () => {
        const horseName = `seedCoat-${tag}-${name.slice(0, 4)}${made++}`;
        await devData.seedHorses([owner], breeds, [
          { name: horseName, sex: 'Mare', age: 4, breed: 'Appaloosa', userIdx: 0 },
        ]);
        return (await horsesOf(owner.id)).find(stored => stored.name === horseName);
      });
      expect(horse.phenotype.colorName).toBe(name);
      expectWholeCoat(horse);
      await prisma.horse.deleteMany({ where: { userId: owner.id } });
    },
    60000,
  );

  it('seedPerformanceData', async () => {
    await performanceData.seedPerformanceHorses();
    const stored = await horsesOf(owner.id);
    expect(stored).toHaveLength(20);
    stored.forEach(expectWholeCoat);
    await prisma.horse.deleteMany({ where: { userId: owner.id } });
  }, 60000);

  it('userSeed', async () => {
    expect(await seedUserWithHorses()).toBe(true);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email: testUserEmail }, select: { id: true } });
    const stored = await horsesOf(id);
    expect(stored.map(({ name }) => name).sort()).toEqual(['Lightning', 'Thunder', 'Young Star']);
    stored.forEach(expectWholeCoat);
    await removeTestUser();
  }, 60000);

  it('createTestData', async () => {
    const { user } = await testData.createTestData();
    const stored = await horsesOf(user.id);
    expect(stored.map(({ name }) => name)).toEqual(['Test Foal', 'Test Young Horse', 'Test Adult Horse']);
    stored.forEach(expectWholeCoat);
    await removeTestUser();
  }, 60000);
});
