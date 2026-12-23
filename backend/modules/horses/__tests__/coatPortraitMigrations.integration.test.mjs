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
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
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

  it('Abaco Barbs get her new colors, and none stays Sealskin (Equoria-vwqcr)', async () => {
    const folder = '/images/breeds/abacoBarb';
    const chosen = '/images/breeds/arabian.png';
    const pictures = await migrate('20261222890000_abaco_barb_every_shade', 'Abaco Barb', [
      ['Wild Bay', null],
      ['Blue Roan', defaultHorseImageUrl],
      ['Standard Chestnut', chosen],
      ['Sealskin', `${folder}/sealskin1.webp`],
      ['Sealskin', null],
      ['Golden Bay', `${folder}/goldenbay1.webp`],
    ]);
    expect(pictures).toEqual([
      `${folder}/wildbay1.webp`,
      `${folder}/blueroan1.webp`,
      chosen,
      `${folder}/standardsealbrown1.webp`,
      `${folder}/standardsealbrown1.webp`,
      `${folder}/goldenbay1.webp`,
    ]);
    for (const picture of pictures.filter(url => url !== chosen)) {
      expect({ picture, exists: existsSync(`${publicDir}${picture}`) }).toEqual({ picture, exists: true });
    }
  }, 120000);

  it('the Abaco Barb migration ends at the same colors from any earlier state, and renames Sealskin', async () => {
    const file = new URL('../../../data/breeds/Abaco Barb.txt', import.meta.url);
    const { profile: seed } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Abaco Barb.txt');
    const sealShades = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
    const olderAgouti = { 'A/A': 0.64, 'A/At': 0.32, 'At/At': 0.04 };
    const everyShadeAgouti = { 'A/A': 0.6336, 'A/At': 0.32, 'At/At': 0.04, 'A+/A': 0.0064 };
    const without = (...colors) =>
      Object.fromEntries(Object.entries(seed.shadeBias).filter(([color]) => !colors.includes(color)));
    const states = [
      // as it stands before this migration
      {
        agouti: olderAgouti,
        shadeBias: {
          ...without('Black', 'Bay Roan', 'Seal Brown Roan'),
          Chestnut: { light: 0.3, medium: 0.4, dark: 0.3 },
          'Seal Brown': Object.fromEntries([...sealShades, 'sealskin'].map(shade => [shade, 0.143])),
        },
      },
      // after 20261222880000 (Equoria-j6cg4) ran first: every shade, but no black
      {
        agouti: everyShadeAgouti,
        shadeBias: without('Black'),
      },
    ];
    const breed = await prisma.breed.findUniqueOrThrow({ where: { name: 'Abaco Barb' }, select: { id: true } });
    const horse = await createHorse({
      name: `Vwqcr ${tag}`,
      age: 4,
      dateOfBirth: birthDateForAge(4),
      sex: 'Mare',
      breedId: breed.id,
      userId: user.id,
    });
    for (const { agouti, shadeBias } of states) {
      let after;
      let coat;
      await expect(
        prisma.$transaction(
          async tx => {
            const earlier = {
              ...seed,
              allowedAlleles: { ...seed.allowedAlleles, A_Agouti: Object.keys(agouti) },
              alleleWeights: { ...seed.alleleWeights, A_Agouti: agouti },
              shadeBias,
            };
            await tx.breed.update({ where: { id: breed.id }, data: { breedGeneticProfile: earlier } });
            await tx.horse.update({
              where: { id: horse.id },
              data: { phenotype: { ...horse.phenotype, colorName: 'Sealskin', shade: 'standard' } },
            });
            for (const statement of statementsOf('20261222890000_abaco_barb_every_shade')) {
              await tx.$executeRawUnsafe(statement);
            }
            after = (await tx.breed.findUniqueOrThrow({ where: { id: breed.id } })).breedGeneticProfile;
            coat = (await tx.horse.findUniqueOrThrow({ where: { id: horse.id } })).phenotype;
            throw keepsNothing;
          },
          { timeout: 60000 },
        ),
      ).rejects.toBe(keepsNothing);
      expect(after).toEqual(seed);
      expect(coat).toEqual({ ...horse.phenotype, colorName: 'Standard Seal Brown', shade: 'standard' });
    }
  }, 120000);

  it('the Abyssinian migration brings dun and roan back, from the old list or run twice (Equoria-r8khw)', async () => {
    // Owner ruling 2026-12-23 (chat): "irl abyssinisns come in roan and dun. fix it".
    const file = new URL('../../../data/breeds/Abyssinian.txt', import.meta.url);
    const { profile: seed } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Abyssinian.txt');
    const duns = ['Grulla', 'Red Dun', 'Bay Dun', 'Dunalino', 'Cremello Dun', 'Smoky Grulla', 'Smoky Cream Dun'];
    const moreDuns = ['Dunskin', 'Perlino Dun', 'Seal Dun', 'Seal Brown Dunskin'];
    const roans = ['Red Roan', 'Blue Roan', 'Red Dun Roan', 'Palomino Roan', 'Grulla Roan', 'Bay Dun Roan'];
    const moreRoans = ['Bay Roan', 'Buckskin Roan', 'Perlino Roan', 'Seal Brown Roan'];
    const added = [...duns, ...moreDuns, ...roans, ...moreRoans];
    expect(added.every(color => seed.shadeBias[color])).toBe(true);
    // The list of 2026-12-10 (20261217540000): Dun nd2/nd2 only, Roan rn/rn only, no dun or roan shades.
    const oldList = {
      ...seed,
      allowedAlleles: { ...seed.allowedAlleles, D_Dun: ['nd2/nd2'], Rn_Roan: ['rn/rn'] },
      alleleWeights: { ...seed.alleleWeights, D_Dun: { 'nd2/nd2': 1.0 }, Rn_Roan: { 'rn/rn': 1.0 } },
      shadeBias: Object.fromEntries(Object.entries(seed.shadeBias).filter(([color]) => !added.includes(color))),
    };
    const breed = await prisma.breed.findUniqueOrThrow({ where: { name: 'Abyssinian' }, select: { id: true } });
    for (const before of [oldList, seed]) {
      let after;
      await expect(
        prisma.$transaction(
          async tx => {
            await tx.breed.update({ where: { id: breed.id }, data: { breedGeneticProfile: before } });
            for (const statement of statementsOf('20261223100000_abyssinian_dun_and_roan')) {
              await tx.$executeRawUnsafe(statement);
            }
            after = (await tx.breed.findUniqueOrThrow({ where: { id: breed.id } })).breedGeneticProfile;
            throw keepsNothing;
          },
          { timeout: 60000 },
        ),
      ).rejects.toBe(keepsNothing);
      expect(after).toEqual(seed);
    }
  }, 120000);

  it('gives an Abyssinian with no picture the new dun or roan painting of its color (Equoria-r8khw)', async () => {
    // Before 2026-12-10 the breed rolled roan, so such horses can exist with no picture for their color.
    const migration = '20261223100000_abyssinian_dun_and_roan';
    const folder = '/images/breeds/abyssinian';
    const chosen = '/images/breeds/arabian.png';
    const painted = [
      ['Bay Dun', 'baydun'],
      ['Bay Dun Roan', 'baydunroan'],
      ['Bay Roan', 'bayroan'],
      ['Blue Roan', 'blueroan'],
      ['Buckskin Roan', 'buckskinroan'],
      ['Cremello Dun', 'cremellodun'],
      ['Dunalino', 'dunalino'],
      ['Dunskin', 'dunskin'],
      ['Grulla', 'grulla'],
      ['Grulla Roan', 'grullaroan'],
      ['Palomino Roan', 'palominoroan'],
      ['Perlino Dun', 'perlinodun'],
      ['Perlino Roan', 'perlinoroan'],
      ['Red Dun', 'reddun'],
      ['Red Dun Roan', 'reddunroan'],
      ['Red Roan', 'redroan'],
      ['Seal Brown Dunskin', 'sealbrowndunskin'],
      ['Seal Brown Roan', 'sealbrownroan'],
      ['Seal Dun', 'sealdun'],
      ['Smoky Cream Dun', 'smokycreamdun'],
      ['Smoky Grulla', 'smokygrulla'],
    ];
    const pictures = await migrate(migration, 'Abyssinian', [
      ...painted.map(([color], index) => [color, index % 2 ? defaultHorseImageUrl : null]),
      ['Bay Roan', chosen],
      ['Red Roan', `${folder}/bloodbay1.webp`],
      ['An Older Color Name', null],
    ]);
    const expected = painted.map(([, name]) => `${folder}/${name}1.webp`);
    expect(pictures).toEqual([...expected, chosen, `${folder}/bloodbay1.webp`, null]);
    for (const picture of expected) {
      expect({ picture, exists: existsSync(`${publicDir}${picture}`) }).toEqual({ picture, exists: true });
    }
    // another breed's horse of the same color keeps having no picture
    expect(await migrate(migration, 'Adaev', [['Bay Roan', null]])).toEqual([null]);
  }, 120000);

  /** Breeds that had no coat pictures before. */
  it.each([
    ['Abaga', 'Fading Black', 'Nonfading Black'],
    ['Abaco Barb', 'Blood Bay', 'Copper Bay'],
    ['Abyssinian', 'Blood Bay', 'Copper Bay'],
    ['Adaev', 'Blood Bay', 'Copper Bay'],
    ['Morgan', 'Blood Bay', 'Dapple Grey'],
  ])(
    '%s horses with no picture get a painting of their color',
    async (breedName, oneColor, otherColor) => {
      const chosen = '/images/breeds/arabian.png';
      const [none, byDefault, elsewhere, unpainted] = await migrate(
        '20261222790000_finished_breed_portraits',
        breedName,
        [
          [oneColor, null],
          [otherColor, defaultHorseImageUrl],
          [oneColor, chosen],
          ['Compound Dominant White', defaultHorseImageUrl],
        ],
      );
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
