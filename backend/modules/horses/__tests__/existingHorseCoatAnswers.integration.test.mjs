/**
 * What players are told about the coat of a horse that already exists (Equoria-5xoej).
 *
 * Owner ruling Q-GEN-CUTOVER: the genetics switch-over changes how NEW horses get their
 * coat; a living horse keeps its color, markings and picture. These answers were written
 * down before the switch-over, so any difference after it is a living horse that changed.
 * The expected values are literals on purpose: never work them out with the game's own
 * color functions, which the switch-over changes.
 *
 * Three horses, each saved with the coat it was born with:
 *   sire: one copy of Mushroom, and called Mushroom (Q-DESK-1089 B lets him keep the name);
 *   dam:  older than the hidden genetics records, so she has none; vet-tested;
 *   foal: theirs, one copy of Mushroom too, young enough for a birth card.
 *
 * Real app, real database, real auth; every row is this file's own, the breed too: a made-up
 * one, so that no real breed is tied to these genes. Every coat is handed over finished.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { URLSearchParams } from 'node:url';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { readPigmentBlock } from '../services/appearancePigmentRecord.mjs';

const fixturePrefix = 'TestFixture-existingCoat-5xoej';
const tag = randomBytes(4).toString('hex');
const nameOf = label => `${fixturePrefix}-${label}-${tag}`;
const pictureOf = label => `/images/breeds/fixture/${label}.webp`;
const breedName = nameOf('breed');
// Invented, level numbers, taken from no real breed: enough for a horse without parents to get
// its hidden records the way a horse of a seeded breed does.
const inventedMean = { value: 500, status: 'derived' };
const breedGeneticProfile = {
  appearanceTendencyMeans: {
    modelVersion: 1,
    bayBlackDistribution: inventedMean,
    sooty: inventedMean,
    pangare: inventedMean,
    flaxen: inventedMean,
  },
  booleanModifiersPrevalence: { rabicano: 0.2 },
};
// Given outright: a made-up breed has no temperament or gait tables to roll them from.
const rolled = {
  temperament: 'Calm',
  gaitScores: { walk: 50, trot: 50, canter: 50, gallop: 50, gaiting: null },
};

const plainGenes = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

const genes = {
  sire: { ...plainGenes, E_Extension: 'e/e', MFSD12_Mushroom: 'M/N' },
  dam: { ...plainGenes, A_Agouti: 'A+/At', TO_Tobiano: 'TO/to', BR1_Brindle1: 'BR1/n' },
  foal: { ...plainGenes, MFSD12_Mushroom: 'M/N', TO_Tobiano: 'TO/to' },
};

/** The part of the stored coat a player is sent. */
const seen = {
  sire: {
    colorName: 'Mushroom Chestnut',
    shade: 'standard',
    faceMarking: 'blaze',
    legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
    advancedMarkings: {
      bloodyShoulderPresent: false,
      snowflakePresent: false,
      frostPresent: false,
      bodyWhitePresent: false,
    },
    modifiers: { isSooty: false, isFlaxen: true, hasPangare: false, isRabicano: false },
  },
  dam: {
    colorName: 'Brindle',
    shade: 'standard',
    faceMarking: 'star',
    legMarkings: { frontLeft: 'none', frontRight: 'pastern', hindLeft: 'none', hindRight: 'sock' },
    advancedMarkings: {
      bloodyShoulderPresent: false,
      snowflakePresent: false,
      frostPresent: false,
      bodyWhitePresent: false,
    },
    modifiers: { isSooty: true, isFlaxen: false, hasPangare: false, isRabicano: false },
  },
  foal: {
    colorName: 'Mushroom Bay',
    shade: 'standard',
    faceMarking: 'strip',
    legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'stocking' },
    advancedMarkings: {
      bloodyShoulderPresent: false,
      snowflakePresent: false,
      frostPresent: false,
      bodyWhitePresent: false,
    },
    modifiers: { isSooty: false, isFlaxen: false, hasPangare: true, isRabicano: false },
  },
};

/** The stored coat: what a player is sent, and the flags kept on the server. */
const storedCoat = (label, flags = {}) => ({
  isGrey: false,
  isRoan: false,
  isAppaloosa: false,
  isWhite: false,
  hasTobiano: false,
  hasFrameOvero: false,
  hasSabino: false,
  hasSplash: false,
  isBrindle: false,
  isFemaleOnly: false,
  ...flags,
  ...seen[label],
});

const phenotypes = {
  sire: storedCoat('sire'),
  dam: storedCoat('dam', { hasTobiano: true, isBrindle: true, isFemaleOnly: true }),
  foal: storedCoat('foal', { hasTobiano: true }),
};

const whitePatterns = { sire: null, dam: 'Tobiano', foal: 'Tobiano' };
const labels = Object.keys(genes);
const ids = {};
let ownerToken;
let visitorToken;

const get = (path, token) =>
  request(app).get(path).set('Authorization', `Bearer ${token}`).set('Origin', 'http://localhost:3000');

const pick = (row, fields) => Object.fromEntries(fields.map(field => [field, row[field]]));

/** Every key of an answer, at any depth. */
function allKeys(value, found = new Set()) {
  if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      found.add(key);
      allKeys(inner, found);
    }
  }
  return found;
}

function expectNoGenes(body) {
  const keys = allKeys(body);
  for (const hidden of ['colorGenotype', 'appearanceGenome', 'appearanceTendencies']) {
    expect(keys).not.toContain(hidden);
  }
}

beforeAll(async () => {
  const person = label => createTestUser({ username: nameOf(label), email: `${nameOf(label)}@example.com` });
  const owner = await person('owner');
  ownerToken = owner.token;
  visitorToken = (await person('visitor')).token;

  const breed = await prisma.breed.create({ data: { name: breedName, breedGeneticProfile } });
  const coatOf = label => ({
    name: nameOf(label),
    colorGenotype: genes[label],
    phenotype: phenotypes[label],
    imageUrl: pictureOf(label),
  });

  const sire = await createHorse({
    ...coatOf('sire'),
    ...rolled,
    sex: 'Stallion',
    age: 5,
    dateOfBirth: birthDateForAge(5),
    breedId: breed.id,
    userId: owner.user.id,
    studStatus: studStatuses.public,
    studFee: 250,
  });
  // Written straight to the table: a horse from before the hidden records has none.
  const dam = await createTestHorse({
    ...coatOf('dam'),
    breed: { connect: { id: breed.id } },
    sex: 'Mare',
    age: 6,
    userId: owner.user.id,
    colorGeneticsTested: true,
  });
  const foal = await createHorse({
    ...coatOf('foal'),
    ...rolled,
    sex: 'Filly',
    age: 0,
    dateOfBirth: birthDateForAge(0),
    breedId: breed.id,
    userId: owner.user.id,
    sireId: sire.id,
    damId: dam.id,
  });
  Object.assign(ids, { sire: sire.id, dam: dam.id, foal: foal.id });
}, 120000);

// A parent cannot be deleted while its foal names it. The two horses created by createHorse go
// with their owner's horses.
afterAll(async () => {
  await prisma.horse.updateMany({ where: { name: nameOf('foal') }, data: { sireId: null, damId: null } });
  await cleanupTestData();
  await prisma.breed.deleteMany({ where: { name: breedName } });
}, 60000);

describe('the horses are the ones described above', () => {
  it('two have a hidden genetics record made from their genes, the older mare has none', async () => {
    const rows = await prisma.horse.findMany({
      where: { id: { in: Object.values(ids) } },
      select: {
        id: true,
        colorGenotype: true,
        phenotype: true,
        appearanceGenome: true,
        appearanceTendencies: true,
      },
    });
    const rowOf = label => rows.find(row => row.id === ids[label]);
    for (const label of labels) {
      expect(rowOf(label).colorGenotype).toEqual(genes[label]);
      expect(rowOf(label).phenotype).toEqual(phenotypes[label]);
    }
    expect(rowOf('sire').appearanceGenome.status).toBe('converted');
    expect(rowOf('foal').appearanceGenome.status).toBe('converted');
    expect(rowOf('dam').appearanceGenome).toBeNull();
    // The sire has current hidden records, as a living horse of a seeded breed does. A change
    // that redoes coats only where those are current must reach him, or nothing below sees it.
    const sire = readAppearanceTendencyRecord(rowOf('sire').appearanceTendencies);
    expect([sire.state, readPigmentBlock(sire.record?.pigment).state]).toEqual(['current', 'current']);
    // The dam has none, and that alone is why the foal's record could not be made.
    expect(rowOf('dam').appearanceTendencies).toBeNull();
    const foal = readAppearanceTendencyRecord(rowOf('foal').appearanceTendencies);
    expect(foal.state).toBe('quarantined');
    expect(foal.record.problems).toEqual([{ code: 'parentNotCurrent', parent: 'dam', state: 'missing' }]);
  });
});

describe('the coat of a living horse', () => {
  it.each(labels)('on its own page (%s)', async label => {
    const res = await get(`/api/v1/horses/${ids[label]}`, ownerToken);
    expect(res.status).toBe(200);
    expect(pick(res.body.data, ['phenotype', 'whitePattern', 'imageUrl'])).toEqual({
      phenotype: seen[label],
      whitePattern: whitePatterns[label],
      imageUrl: pictureOf(label),
    });
  });

  it('on its own page, with the gene pairs as they are stored once the vet has tested', async () => {
    const tested = await get(`/api/v1/horses/${ids.dam}`, ownerToken);
    expect(tested.status).toBe(200);
    expect(tested.body.data.colorGenotype).toEqual(genes.dam);
    const untested = await get(`/api/v1/horses/${ids.sire}`, ownerToken);
    expect(untested.status).toBe(200);
    expectNoGenes(untested.body);
  });

  it.each(labels)('to a visitor (%s)', async label => {
    const res = await get(`/api/v1/horses/${ids[label]}/visit`, visitorToken);
    expect(res.status).toBe(200);
    const { colorName, shade, faceMarking, legMarkings } = seen[label];
    const expected = {
      colorName,
      shade,
      faceMarking,
      legMarkings,
      whitePattern: whitePatterns[label],
      imageUrl: pictureOf(label),
    };
    expect(pick(res.body.data, Object.keys(expected))).toEqual(expected);
    expectNoGenes(res.body);
  });

  it('in the stud listing, found by the color it is called', async () => {
    const query = new URLSearchParams({
      atStud: 'true',
      horseId: String(ids.sire),
      color: 'Mushroom Chestnut',
    });
    const res = await get(`/api/v1/marketplace/search?${query}`, visitorToken);
    expect(res.status).toBe(200);
    expect(res.body.data.horses.map(row => pick(row, ['id', 'color', 'imageUrl', 'stud']))).toEqual([
      {
        id: ids.sire,
        color: 'Mushroom Chestnut',
        imageUrl: pictureOf('sire'),
        stud: { mode: 'public', fee: 250 },
      },
    ]);
    expectNoGenes(res.body);
  });

  it('in the studbook, for the horse and both parents', async () => {
    const res = await get(`/api/v1/horses/${ids.foal}/pedigree`, visitorToken);
    expect(res.status).toBe(200);
    const foal = res.body.data;
    const entries = { foal, sire: foal.sire, dam: foal.dam };
    for (const label of labels) {
      const { colorName, shade } = seen[label];
      const expected = {
        id: ids[label],
        colorName,
        shade,
        whitePattern: whitePatterns[label],
        imageUrl: pictureOf(label),
      };
      expect(pick(entries[label], Object.keys(expected))).toEqual(expected);
    }
    expectNoGenes(res.body);
  });

  it('on a foal’s birth card', async () => {
    const res = await get(`/api/v1/horses/${ids.foal}/birth-card`, ownerToken);
    expect(res.status).toBe(200);
    const { colorName, faceMarking, legMarkings, advancedMarkings, modifiers } = seen.foal;
    expect(res.body.data.card).toEqual({
      imageUrl: pictureOf('foal'),
      sex: 'Filly',
      colorName,
      markings: { faceMarking, legMarkings, advancedMarkings, modifiers },
      sire: { name: nameOf('sire') },
      dam: { name: nameOf('dam') },
      traits: [],
    });
  });
});
// throwaway: run by name for Equoria-lvdh1
