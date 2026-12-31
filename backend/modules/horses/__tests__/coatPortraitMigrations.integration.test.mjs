/**
 * Existing horses get Stacey's paintings (Equoria-fowzj).
 *
 * Runs each portrait migration's own SQL against real horses, inside a
 * transaction that is rolled back, so no other test's horses change.
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises these changes: one picture per named color.
 * Old contract: the earlier migrations ended at numbered pictures (bloodbay1.webp) that were on disk. New:
 * the last one moves those on to the single picture (bloodbay.webp), so each is checked where the chain ends.
 *
 * Owner ruling 2026-12-23 (chat-1223-no-sealskin, Equoria-jrqpy): Sealskin is gone, it is Seal Buckskin.
 * Old contract: the last migration's picture list equals the game's. New: it equals the game's plus exactly the
 * Sealskin rows below, which it held when it was applied and which the game no longer has.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { defaultHorseImageUrl } from '../services/coatImageService.mjs';
import { coatImages } from '../data/coatImages.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const saddlebredFolder = '/images/breeds/american_saddlebred';
const publicDir = fileURLToPath(new URL('../../../../frontend/public', import.meta.url));
const onePicture = '20261223110000_one_picture_per_coat_color';
const tenMoreBreeds = '20261228200000_ten_more_breed_pictures';

function expectOnDisk(pictures) {
  for (const picture of pictures) {
    expect({ picture, exists: existsSync(`${publicDir}${picture}`) }).toEqual({ picture, exists: true });
  }
}

/** The migration's statements, without the BEGIN and COMMIT the test's own transaction replaces. */
function statementsOf(migration) {
  const file = new URL(`../../../../packages/database/prisma/migrations/${migration}/migration.sql`, import.meta.url);
  const sql = readFileSync(file, 'utf8').replace(/^--.*$/gm, '');
  return sql
    .split(';')
    .map(statement => statement.trim())
    .filter(statement => statement && statement !== 'BEGIN' && statement !== 'COMMIT');
}

/** Written out by hand: the names the applied migration still holds and the game has dropped. */
const retiredSealskin = [
  'Abaga|Sealskin|/images/breeds/abaga/standardsealbrown.webp',
  'Abyssinian|Sealskin|/images/breeds/abyssinian/sealbuckskin.webp',
  'Adaev|Sealskin|/images/breeds/adaev/sealbuckskin.webp',
  'Aegidienberger|Sealskin|/images/breeds/aegidienberger/sealbuckskin.webp',
  'Akhal-Teke|Sealskin|/images/breeds/akhal-teke/sealbuckskin.webp',
  'American Saddlebred|Sealskin|/images/breeds/american_saddlebred/sealbuckskin.webp',
  'Morgan|Sealskin|/images/breeds/morgan/sealbuckskin.webp',
];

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

  /**
   * Runs the migrations, in order, twice over horses with these colors and pictures; returns
   * their pictures. A null color is a horse with no recorded coat at all.
   */
  async function migrate(migrations, breedName, horses) {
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
      const phenotype = colorName === null ? Prisma.DbNull : { ...horse.phenotype, colorName, shade: 'standard' };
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
          for (const statement of migrations.flatMap(statementsOf)) {
            await tx.$executeRawUnsafe(statement);
          }
          first = await pictures(tx);
          for (const statement of migrations.flatMap(statementsOf)) {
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
    const [none, byDefault, removed, borrowed, misspelled, secondPicture, elsewhere, otherColor] = await migrate(
      ['20261222780000_saddlebred_new_portraits', onePicture],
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
    expect(none).toBe(`${saddlebredFolder}/rosegrey.webp`);
    expect(byDefault).toBe(`${saddlebredFolder}/honeybay.webp`);
    expect(removed).toBe(`${saddlebredFolder}/bloodbay.webp`);
    expect(borrowed).toBe(`${saddlebredFolder}/silverbay.webp`);
    expect(misspelled).toBe(`${saddlebredFolder}/classicchampagne.webp`);
    expect(secondPicture).toBe(`${saddlebredFolder}/dapplegrey.webp`);
    expect(elsewhere).toBe(chosen);
    expect(otherColor).toBe(`${saddlebredFolder}/classicchampagne.webp`);
    expectOnDisk([none, byDefault, removed, borrowed, misspelled, secondPicture, otherColor]);
  }, 120000);

  it('Abaco Barbs get her new colors, and none stays Sealskin (Equoria-vwqcr)', async () => {
    const folder = '/images/breeds/abacoBarb';
    const chosen = '/images/breeds/arabian.png';
    const pictures = await migrate(['20261222890000_abaco_barb_every_shade', onePicture], 'Abaco Barb', [
      ['Wild Bay', null],
      ['Blue Roan', defaultHorseImageUrl],
      ['Standard Chestnut', chosen],
      ['Sealskin', `${folder}/sealskin1.webp`],
      ['Sealskin', null],
      ['Golden Bay', `${folder}/goldenbay1.webp`],
    ]);
    expect(pictures).toEqual([
      `${folder}/wildbay.webp`,
      `${folder}/blueroan.webp`,
      chosen,
      `${folder}/standardsealbrown.webp`,
      `${folder}/standardsealbrown.webp`,
      `${folder}/goldenbay.webp`,
    ]);
    expectOnDisk(pictures.filter(url => url !== chosen));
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
    const migrations = ['20261223100000_abyssinian_dun_and_roan', onePicture];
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
    const pictures = await migrate(migrations, 'Abyssinian', [
      ...painted.map(([color], index) => [color, index % 2 ? defaultHorseImageUrl : null]),
      ['Bay Roan', chosen],
      ['Red Roan', `${folder}/bloodbay1.webp`],
      ['An Older Color Name', null],
    ]);
    const expected = painted.map(([, name]) => `${folder}/${name}.webp`);
    expect(pictures).toEqual([...expected, chosen, `${folder}/redroan.webp`, null]);
    expectOnDisk(expected);
    // The first of the two leaves another breed's horse of the same color alone.
    expect(await migrate(migrations.slice(0, 1), 'Adaev', [['Bay Roan', null]])).toEqual([null]);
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
        ['20261222790000_finished_breed_portraits', onePicture],
        breedName,
        [
          [oneColor, null],
          [otherColor, defaultHorseImageUrl],
          [oneColor, chosen],
          ['Compound Dominant White', defaultHorseImageUrl],
        ],
      );
      const { folder, colors } = coatImages[breedName];
      expect(none).toBe(`${folder}/${colors[oneColor]}`);
      expect(byDefault).toBe(`${folder}/${colors[otherColor]}`);
      expect(elsewhere).toBe(chosen);
      expect(unpainted).toBe(defaultHorseImageUrl);
      expectOnDisk([none, byDefault]);
    },
    120000,
  );

  /** Runs the migration over [color, stored picture, expected picture] rows. */
  async function expectMoves(breedName, rows, migration = onePicture) {
    const pictures = await migrate(
      [migration],
      breedName,
      rows.map(([colorName, stored]) => [colorName, stored]),
    );
    expect(rows.map(([colorName, stored], i) => [colorName, stored, pictures[i]])).toEqual(rows);
  }

  describe('one picture per color (Equoria-6877c)', () => {
    it('moves every horse to the picture of its color, and leaves a chosen picture alone', async () => {
      const morgan = '/images/breeds/morgan';
      const chosen = ['/images/breeds/arabian.png', '/uploads/horse-42.png', 'https://example.com/horse1.webp'];
      await expectMoves('Morgan', [
        ['Blood Bay', null, `${morgan}/bloodbay.webp`],
        ['Blood Bay', '', `${morgan}/bloodbay.webp`],
        ['Blood Bay', '/images/samplehorse.jpg', `${morgan}/bloodbay.webp`],
        ['Blood Bay', defaultHorseImageUrl, `${morgan}/bloodbay.webp`],
        ['Blood Bay', `${morgan}/bloodbay1.webp`, `${morgan}/bloodbay.webp`],
        ['Blood Bay', `${morgan}/bloodbay2.png`, `${morgan}/bloodbay.webp`],
        // Already on a new picture, its own or another color's: nothing to do.
        ['Blood Bay', `${morgan}/bloodbay.webp`, `${morgan}/bloodbay.webp`],
        ['Blood Bay', `${morgan}/wildbay.webp`, `${morgan}/wildbay.webp`],
        // No recorded coat: its painting stays that painting, and nothing is invented.
        [null, `${morgan}/wildbay1.webp`, `${morgan}/wildbay.webp`],
        [null, `${morgan}/gonepainting1.webp`, defaultHorseImageUrl],
        [null, defaultHorseImageUrl, defaultHorseImageUrl],
        ['Classic Palomino', `${morgan}/classicpalomino3.webp`, `${morgan}/classicpalomino.webp`],
        ['Rose Grey', `${morgan}/steelgrey1.webp`, `${morgan}/rosegrey.webp`],
        // Sealskin is Seal Buckskin (owner ruling 2026-12-23).
        ['Sealskin', `${morgan}/sealskin1.webp`, `${morgan}/sealbuckskin.webp`],
        ['Sealskin', null, `${morgan}/sealbuckskin.webp`],
        // A color name with no picture keeps the painting it showed, if that is still there.
        ['An Older Color Name', `${morgan}/goldenbay1.webp`, `${morgan}/goldenbay.webp`],
        ['An Older Color Name', `${morgan}/sealskin1.webp`, `${morgan}/sealbuckskin.webp`],
        ['An Older Color Name', `${morgan}/gonepainting1.webp`, defaultHorseImageUrl],
        ['An Older Color Name', null, null],
        // Another breed's painting stays that painting.
        ['Blood Bay', '/images/breeds/adaev/rosegrey1.webp', '/images/breeds/adaev/rosegrey.webp'],
        ...chosen.map(url => ['Blood Bay', url, url]),
      ]);
    }, 120000);

    it.each([
      ['Abaga', 'Sealskin', '/images/breeds/abaga/sealskin1.webp', '/images/breeds/abaga/standardsealbrown.webp'],
      ['Abaga', 'Dark Seal Brown', null, '/images/breeds/abaga/darksealbrown.webp'],
      ['Abaga', 'Fading Black', '/images/breeds/abaga/fadingblack1.webp', '/images/breeds/abaga/fadingblack.webp'],
      // A breed with no color pictures: only a painting it borrowed moves on.
      ['Thoroughbred', 'Blood Bay', '/images/breeds/morgan/bloodbay1.webp', '/images/breeds/morgan/bloodbay.webp'],
      ['Thoroughbred', 'Blood Bay', null, null],
      ['Abyssinian', 'Red Roan', '/images/breeds/abyssinian/redroan1.webp', '/images/breeds/abyssinian/redroan.webp'],
      ['Abyssinian', 'Grulla Roan', null, '/images/breeds/abyssinian/grullaroan.webp'],
      ['Aegidienberger', 'Silver Dapple Grulla', null, '/images/breeds/aegidienberger/silverdapplegrulla.webp'],
      ['Akhal-Teke', 'Golden Palomino', null, '/images/breeds/akhal-teke/goldenpalomino.webp'],
      ['Alter Real', 'Dapple Grey', null, '/images/breeds/alterReal/dapplegrey.webp'],
      ['Alter Real', 'White Grey', defaultHorseImageUrl, defaultHorseImageUrl],
      ['Hackney Pony', 'Wild Bay', null, '/images/breeds/hackneyPony/wildbay.webp'],
      [
        'American Saddlebred',
        'Dominant White Sabino',
        `${saddlebredFolder}/dominantwhite2.webp`,
        `${saddlebredFolder}/dominantwhite.webp`,
      ],
    ])(
      '%s, %s',
      (breedName, colorName, stored, expected) => expectMoves(breedName, [[colorName, stored, expected]]),
      120000,
    );

    // Stacey 2026-12-28 (Equoria-gfhcu): ten more breeds and the Alter Real's White Grey are painted.
    // Old contract: this migration's list was every picture of the game. New: it and the later one are.
    it('uses the same pictures as a new horse, for every breed and color, all of them on disk', async () => {
      const rows = [];
      for (const [migration, table] of [
        [onePicture, 'coatPictures'],
        [tenMoreBreeds, 'newCoatPictures'],
      ]) {
        const statements = statementsOf(migration);
        const firstUpdate = statements.findIndex(statement => statement.startsWith('UPDATE'));
        await expect(
          prisma.$transaction(async tx => {
            for (const statement of statements.slice(0, firstUpdate)) {
              await tx.$executeRawUnsafe(statement);
            }
            rows.push(...(await tx.$queryRawUnsafe(`SELECT "breedName", "colorName", url FROM "${table}"`)));
            throw keepsNothing;
          }),
        ).rejects.toBe(keepsNothing);
      }
      const inMigration = rows.map(row => `${row.breedName}|${row.colorName}|${row.url}`);
      const inGame = Object.entries(coatImages).flatMap(([breedName, { folder, colors }]) =>
        Object.entries(colors).map(([colorName, file]) => `${breedName}|${colorName}|${folder}/${file}`),
      );
      expect(inGame.filter(row => row.includes('|Sealskin|'))).toEqual([]);
      expect(inMigration.sort()).toEqual([...inGame, ...retiredSealskin].sort());
      expectOnDisk(rows.map(row => row.url));
    }, 120000);
  });

  describe('ten more painted breeds (Equoria-gfhcu)', () => {
    const paint = '/images/breeds/americanPaintHorse';

    it('gives a horse without a picture the one of its color, and leaves a chosen picture alone', async () => {
      const chosen = ['/images/breeds/arabian.png', '/uploads/horse-42.png', `${paint}/wildbay.webp`];
      const rows = [
        ['Blood Bay', null, `${paint}/bloodbay.webp`],
        ['Blood Bay', '', `${paint}/bloodbay.webp`],
        ['Blood Bay', '/images/samplehorse.jpg', `${paint}/bloodbay.webp`],
        ['Wild Perlino Pearl', defaultHorseImageUrl, `${paint}/wildperlinopearl.webp`],
        // Not painted, or no recorded coat: nothing is invented.
        ['Brindle', defaultHorseImageUrl, defaultHorseImageUrl],
        [null, defaultHorseImageUrl, defaultHorseImageUrl],
        ...chosen.map(url => ['Blood Bay', url, url]),
      ];
      const pictures = await migrate([tenMoreBreeds], 'American Paint Horse', rows);
      expect(rows.map(([colorName, stored], i) => [colorName, stored, pictures[i]])).toEqual(rows);
      expectOnDisk(pictures.filter(url => url?.startsWith(paint)));
    }, 120000);

    it.each([
      ['Albanian', 'White Grey', '/images/breeds/albanian/whitegrey.webp'],
      ['Altai', 'Grulla Roan', '/images/breeds/altai/grullaroan.webp'],
      ['Altai', 'Snowcap', defaultHorseImageUrl],
      ['Altwürttemberger', 'Steel Grey', '/images/breeds/altwurttemberger/steelgrey.webp'],
      ['American Bashkir Curly', 'Ivory Dun Champagne', '/images/breeds/americanBashkirCurly/ivorydunchampagne.webp'],
      ['American Belgian Draft', 'Red Roan', '/images/breeds/americanBelgianDraft/redroan.webp'],
      ['American Cream Draft', 'Gold Champagne', '/images/breeds/americanCreamDraft/goldchampagne.webp'],
      ['American Indian Horse', 'Silver Grulla', '/images/breeds/americanIndianHorse/silvergrulla.webp'],
      ['American Miniature Horse', 'Smoky Black', '/images/breeds/americanMiniatureHorse/smokyblack.webp'],
      ['American Quarter Horse', 'Black Pearl Roan', '/images/breeds/americanQuarterHorse/blackpearlroan.webp'],
      ['Alter Real', 'White Grey', '/images/breeds/alterReal/whitegrey.webp'],
      // Only the White Grey of the Alter Real is new: its other horses had theirs already.
      ['Alter Real', 'Dapple Grey', defaultHorseImageUrl],
      // A breed with no color pictures is not touched.
      ['Thoroughbred', 'Blood Bay', defaultHorseImageUrl],
    ])(
      '%s, %s',
      async (breedName, colorName, expected) => {
        await expectMoves(breedName, [[colorName, defaultHorseImageUrl, expected]], tenMoreBreeds);
        if (expected !== defaultHorseImageUrl) {
          expectOnDisk([expected]);
        }
      },
      120000,
    );
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
