/**
 * Equoria-8xxnf.49: createHorse saves a finished coat it is handed as its `birthAppearance`
 * option, whole and unchanged, and makes none of its own. Only the option counts: the same
 * name in the horse's data, which a request could one day fill, does nothing. Nothing in the
 * game passes the option yet (appearanceMarkingNotLive.test.mjs).
 *
 * Every row is owned by this file and removed afterwards. Real database, no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalBirthAppearance, foundBirthAppearance } from '../services/birthAppearance.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { countedRng, founderInput, foalInput, founderPair } from './birthAppearanceTestUtils.mjs';

// A breed with a picture for each of its colors.
const breedName = 'American Saddlebred';
const stamp = `birthCoat_${Date.now()}`;
const coatFields = ['colorGenotype', 'phenotype', 'appearanceGenome', 'appearanceTendencies'];
const coatOf = source => Object.fromEntries(coatFields.map(field => [field, source[field]]));
let breedId;

const founderCoat = (seed, changes) => foundBirthAppearance(founderInput(breedName, 'Mare', seed, changes));

const horseData = (label, changes = {}) => ({
  name: `${stamp}_${label}`,
  age: 4,
  sex: 'Mare',
  breedId,
  dateOfBirth: '2020-04-01T00:00:00.000Z',
  ...changes,
});

/** The row as it is in the database. */
const storedRow = id => prisma.horse.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  ({ id: breedId } = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } }));
});

afterAll(async () => {
  await prisma.horse.deleteMany({ where: { name: { startsWith: stamp } } });
});

describe('createHorse with a finished coat', () => {
  it('saves the four parts as they are and draws nothing of its own', async () => {
    const birthAppearance = founderCoat(0x800);
    expect(birthAppearance.source).toBe('new');
    const tendencyRng = countedRng(0x800);
    const horse = await createHorse(horseData('founder'), prisma, { birthAppearance, tendencyRng });
    expect(coatOf(await storedRow(horse.id))).toEqual(coatOf(birthAppearance));
    expect(tendencyRng.draws).toBe(0);
  });

  it('saves a coat that fell back to today’s rules too', async () => {
    let draws = 0;
    const rng = seededRng(0x801);
    const breaksOnce = () => {
      draws += 1;
      if (draws === 1) {
        throw new Error('the random source broke');
      }
      return rng();
    };
    const birthAppearance = founderCoat(0x801, { rng: breaksOnce });
    expect(birthAppearance.source).toBe('fallback');
    const horse = await createHorse(horseData('fallback'), prisma, { birthAppearance });
    expect(coatOf(await storedRow(horse.id))).toEqual(coatOf(birthAppearance));
  });

  it('saves a foal’s coat, not hidden values of its own from the parents', async () => {
    const pair = founderPair(breedName, 0x802);
    const parents = {};
    for (const [key, parent] of [
      ['sireId', pair.sire],
      ['damId', pair.dam],
    ]) {
      const row = await createHorse(horseData(key, { sex: parent.sex }), prisma, { birthAppearance: parent });
      parents[key] = row.id;
    }
    const birthAppearance = foalBirthAppearance(foalInput(breedName, pair, 0x804));
    const foal = await createHorse(horseData('foal', { ...parents, age: 0, sex: 'Filly' }), prisma, {
      birthAppearance,
    });
    const row = await storedRow(foal.id);
    expect(coatOf(row)).toEqual(coatOf(birthAppearance));
    expect(row).toMatchObject(parents);
  });

  it('wins over a coat in the horse’s data, and the picture is the one of the coat it saves', async () => {
    const birthAppearance = founderCoat(0x806);
    const picture = coatImageUrl(breedName, birthAppearance.phenotype);
    expect(picture).toEqual(expect.any(String));
    const other = coatOf(founderCoat(0x80a));
    expect(coatImageUrl(breedName, other.phenotype)).not.toBe(picture);
    const horse = await createHorse(horseData('wins', other), prisma, { birthAppearance });
    const row = await storedRow(horse.id);
    expect(coatOf(row)).toEqual(coatOf(birthAppearance));
    expect(row.imageUrl).toBe(picture);
  });

  it('keeps a picture its caller chose', async () => {
    const imageUrl = '/images/chosen.webp';
    const horse = await createHorse(horseData('chosen', { imageUrl }), prisma, {
      birthAppearance: founderCoat(0x807),
    });
    expect((await storedRow(horse.id)).imageUrl).toBe(imageUrl);
  });

  it.each([...coatFields, 'all'])('refuses a coat without %s and saves no horse', async missing => {
    const { [missing]: _left, ...rest } = founderCoat(0x808);
    const birthAppearance = missing === 'all' ? null : rest;
    const data = horseData(`without_${missing}`);
    await expect(createHorse(data, prisma, { birthAppearance })).rejects.toThrow(/birthAppearance is incomplete/);
    expect(await prisma.horse.count({ where: { name: data.name } })).toBe(0);
  });
});

/** A coat made for `sex`: by the new genetics, or today's when they fail. */
const coatFor = {
  'a founder': sex => foundBirthAppearance(founderInput(breedName, sex, 0x810)),
  'a founder that fell back': sex =>
    foundBirthAppearance(founderInput(breedName, sex, 0x811, { breedName: undefined })),
  'a foal': sex => foalBirthAppearance(foalInput(breedName, founderPair(breedName, 0x812), 0x814, { sex })),
};

describe('createHorse and the sex a finished coat was made for (Equoria-5xoej)', () => {
  it.each(Object.keys(coatFor))('refuses the coat of %s of the other sex and saves no horse', async kind => {
    for (const [sex, madeFor] of [
      ['Mare', 'Stallion'],
      ['Stallion', 'Mare'],
      ['Filly', 'Colt'],
      ['Colt', 'Filly'],
    ]) {
      const data = horseData(`${kind}_${sex}`, { sex });
      const birthAppearance = coatFor[kind](madeFor);
      await expect(createHorse(data, prisma, { birthAppearance })).rejects.toThrow(
        /birthAppearance was made for another sex/,
      );
      expect(await prisma.horse.count({ where: { name: data.name } })).toBe(0);
    }
  });

  it('refuses it for a horse whose sex its caller left out', async () => {
    const data = horseData('noSex', { sex: undefined });
    await expect(createHorse(data, prisma, { birthAppearance: founderCoat(0x815) })).rejects.toThrow(
      /birthAppearance was made for another sex/,
    );
    expect(await prisma.horse.count({ where: { name: data.name } })).toBe(0);
  });

  it.each([
    ['Mare', 'Filly'],
    ['Filly', 'Mare'],
    ['Stallion', 'Colt'],
    ['Colt', 'Stallion'],
  ])('saves for a %s the coat made for a %s: age changes the word, not the sex', async (sex, madeFor) => {
    const birthAppearance = coatFor['a founder'](madeFor);
    const horse = await createHorse(horseData(`${sex}_as_${madeFor}`, { sex }), prisma, { birthAppearance });
    expect(coatOf(await storedRow(horse.id))).toEqual(coatOf(birthAppearance));
  });

  // The hidden record says the sex twice: on itself and on the genome inside it.
  it.each([
    ['Mare', 'XX', 'XY'],
    ['Stallion', 'XY', 'XX'],
  ])('refuses for a %s a record that says %s around a genome that says %s', async (sex, outer, inner) => {
    const birthAppearance = founderCoat(0x818, { sex });
    const { appearanceGenome } = birthAppearance;
    expect(appearanceGenome.sexChromosomes).toBe(outer);
    expect(appearanceGenome.genome.sexChromosomes).toBe(outer);
    const mixed = {
      ...birthAppearance,
      appearanceGenome: { ...appearanceGenome, genome: { ...appearanceGenome.genome, sexChromosomes: inner } },
    };
    const data = horseData(`mixed_${sex}`, { sex });
    await expect(createHorse(data, prisma, { birthAppearance: mixed })).rejects.toThrow(
      /birthAppearance was made for another sex/,
    );
    expect(await prisma.horse.count({ where: { name: data.name } })).toBe(0);
  });

  it.each(['Mare', 'Stallion'])('saves for a %s a record that holds no genome', async sex => {
    const made = founderCoat(0x819, { sex });
    const appearanceGenome = { ...made.appearanceGenome, status: 'quarantined', genome: null };
    const birthAppearance = { ...made, appearanceGenome };
    const horse = await createHorse(horseData(`noGenome_${sex}`, { sex }), prisma, { birthAppearance });
    expect(coatOf(await storedRow(horse.id))).toEqual(coatOf(birthAppearance));
  });
});

describe('createHorse with a finished coat inside a transaction (Equoria-5xoej)', () => {
  it('saves it with the transaction: nobody else sees the horse before the end', async () => {
    const birthAppearance = founderCoat(0x816);
    const data = horseData('committed');
    const seenOutside = await prisma.$transaction(async tx => {
      const { id } = await createHorse(data, tx, { birthAppearance });
      expect(coatOf(await tx.horse.findUniqueOrThrow({ where: { id } }))).toEqual(coatOf(birthAppearance));
      return prisma.horse.count({ where: { name: data.name } });
    });
    expect(seenOutside).toBe(0);
    const row = await prisma.horse.findFirstOrThrow({ where: { name: data.name } });
    expect(coatOf(row)).toEqual(coatOf(birthAppearance));
  });

  it('leaves no horse when the transaction is rolled back', async () => {
    const birthAppearance = founderCoat(0x817);
    const data = horseData('rolledBack');
    let savedInside;
    await expect(
      prisma.$transaction(async tx => {
        const { id } = await createHorse(data, tx, { birthAppearance });
        savedInside = await tx.horse.findUniqueOrThrow({ where: { id } });
        throw new Error('the purchase failed afterwards');
      }),
    ).rejects.toThrow('the purchase failed afterwards');
    expect(coatOf(savedInside)).toEqual(coatOf(birthAppearance));
    expect(await prisma.horse.count({ where: { name: data.name } })).toBe(0);
  });
});

describe('createHorse without the option', () => {
  it('a finished coat in the horse’s data does nothing: the horse is made as today', async () => {
    const birthAppearance = founderCoat(0x809);
    const { colorGenotype, phenotype } = founderCoat(0x80b);
    const tendencyRng = countedRng(0x809);
    const horse = await createHorse(horseData('dataOnly', { colorGenotype, phenotype, birthAppearance }), prisma, {
      tendencyRng,
    });
    const row = await storedRow(horse.id);
    expect(row.colorGenotype).toEqual(colorGenotype);
    expect(row.phenotype).toEqual(phenotype);
    expect(row.appearanceGenome).not.toEqual(birthAppearance.appearanceGenome);
    expect(row.appearanceTendencies).not.toEqual(birthAppearance.appearanceTendencies);
    expect(tendencyRng.draws).toBeGreaterThan(0);
  });
});
