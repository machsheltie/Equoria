/**
 * Equoria-8xxnf.13: createHorse (the insert every acquisition path uses)
 * writes the dark ordinary-white block and the horse's permanent
 * developmental identity in the same insert as its other hidden tendencies.
 * Before the cutover both are conditioned on the marking words the horse is
 * created with, so its saved masks read back as exactly the markings it shows
 * (the cutover changes nothing anyone can see). A foal inherits from its
 * parents' breeding values; a foal of parents without blocks waits. No
 * response carries any of it, to the owner of a tested horse or the admin.
 *
 * Real app, real database, real auth. Fixtures removed by id.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { awaitsParentOrdinaryWhite, ordinaryWhiteLabelsOf } from '../services/appearanceMarkingRecord.mjs';
import { legRegions } from '../services/appearanceMarkingGeometry.mjs';
import { seededTendencyRandom } from '../services/appearanceTendencyModel.mjs';

const ORIGIN = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a', TO_Tobiano: 'TO/to' };
const userIds = [];
const horseIds = [];
const cleanup = createCleanupTracker();
let breed;
let owner;

async function makeUser(label, role = 'user') {
  const user = await prisma.user.create({
    data: {
      email: `owhite-${label}-${tag}@test.invalid`,
      username: `owhite${label}${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'White',
      lastName: 'Shadow',
      emailVerified: true,
      money: 10000,
      role,
    },
  });
  userIds.push(user.id);
  return { user, token: generateTestToken({ id: user.id, email: user.email, role }) };
}

const rowOf = id => prisma.horse.findUnique({ where: { id }, select: { appearanceTendencies: true, phenotype: true } });

/** The words a phenotype shows, region by region. */
const liveWords = phenotype => ({
  face: phenotype.faceMarking,
  ...Object.fromEntries(legRegions.map(leg => [leg, phenotype.legMarkings[leg]])),
});

/** The live words the saved masks read as. */
const savedWords = record => {
  const labels = ordinaryWhiteLabelsOf(record.development);
  return {
    face: labels.face.legacyTerm,
    ...Object.fromEntries(legRegions.map(leg => [leg, labels.legs[leg].legacyTerm])),
  };
};

async function newHorse(label, sex, extra = {}, options = {}) {
  const horse = await createHorse(
    {
      name: `OWhite ${label} ${tag}`,
      breedId: breed.id,
      age: extra.sireId ? 0 : 4,
      dateOfBirth: birthDateForAge(extra.sireId ? 0 : 4),
      sex,
      userId: owner.id,
      colorGenotype: genotype,
      ...extra,
    },
    prisma,
    options,
  );
  horseIds.push(horse.id);
  return horse;
}

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!breed?.breedGeneticProfile?.appearanceTendencyMeans || !breed.breedGeneticProfile.markingBias) {
    throw new Error('Seeded breed "Morgan" with tendency means and marking data is missing.');
  }
  ({ user: owner } = await makeUser('owner'));
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => deleteUsersInLockOrder(userIds), 'users');
  await cleanup.run();
}, 60000);

describe('the ordinary-white blocks are written at creation, matching the live markings', () => {
  it('a foundation horse draws around its breed’s marking data; its masks read as its live words', async () => {
    const horse = await newHorse('Founder', 'Mare');
    const { appearanceTendencies, phenotype } = await rowOf(horse.id);
    const read = readAppearanceTendencyRecord(appearanceTendencies);
    expect(read.state).toBe('current');
    expect(read.ignoredOrdinaryWhite).toBeUndefined();
    expect(read.record.ordinaryWhite.status).toBe('current');
    expect(read.record.ordinaryWhite.provenance).toEqual({
      kind: 'breedSeed',
      regions: {
        face: 'breedPrior',
        frontLeft: 'breedPrior',
        frontRight: 'breedPrior',
        hindLeft: 'breedPrior',
        hindRight: 'breedPrior',
      },
      conditionedOn: 'liveMarkings',
    });
    expect(read.record.development.seed).toMatch(/^[0-9a-f]{32}$/);
    expect(savedWords(read.record)).toEqual(liveWords(phenotype));
  });

  it('a horse created with chosen markings gets masks that read as exactly those words', async () => {
    const chosen = {
      colorName: 'Bay',
      shade: 'standard',
      faceMarking: 'blaze',
      legMarkings: { frontLeft: 'stocking', frontRight: 'none', hindLeft: 'sock', hindRight: 'coronet' },
      advancedMarkings: {
        bloodyShoulderPresent: false,
        snowflakePresent: false,
        frostPresent: false,
        bodyWhitePresent: false,
      },
      modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
    };
    const horse = await newHorse('Chosen', 'Stallion', { phenotype: chosen });
    const { appearanceTendencies, phenotype } = await rowOf(horse.id);
    expect(phenotype).toEqual(chosen);
    expect(savedWords(readAppearanceTendencyRecord(appearanceTendencies).record)).toEqual(liveWords(chosen));
  });

  it('a foal inherits its parents’ breeding values, gets its own seed, and its masks read as its own words', async () => {
    const sire = await newHorse('Sire', 'Stallion');
    const dam = await newHorse('Dam', 'Mare');
    const foal = await newHorse(
      'Foal',
      'Filly',
      { sireId: sire.id, damId: dam.id },
      { tendencyRng: seededTendencyRandom('ordinaryWhiteFoal', 'test') },
    );
    const parents = await Promise.all([rowOf(sire.id), rowOf(dam.id)]);
    const { appearanceTendencies, phenotype } = await rowOf(foal.id);
    const record = readAppearanceTendencyRecord(appearanceTendencies).record;
    expect(record.ordinaryWhite.status).toBe('current');
    expect(record.ordinaryWhite.provenance.kind).toBe('inherited');
    expect(record.ordinaryWhite.provenance.conditionedOn).toBe('liveMarkings');
    expect(savedWords(record)).toEqual(liveWords(phenotype));
    for (const parent of parents) {
      expect(record.development.seed).not.toBe(parent.appearanceTendencies.development.seed);
    }
  });

  it('a foal of parents without ordinary-white blocks waits, with no masks yet', async () => {
    const sire = await newHorse('BareSire', 'Stallion');
    const dam = await newHorse('BareDam', 'Mare');
    for (const id of [sire.id, dam.id]) {
      const { appearanceTendencies } = await rowOf(id);
      const { ordinaryWhite: _block, development: _development, ...older } = appearanceTendencies;
      await prisma.$executeRaw`
        UPDATE horses SET "appearanceTendencies" = ${JSON.stringify(older)}::jsonb WHERE id = ${id}
      `;
    }
    const foal = await newHorse('WaitingFoal', 'Colt', { sireId: sire.id, damId: dam.id });
    const read = readAppearanceTendencyRecord((await rowOf(foal.id)).appearanceTendencies);
    expect(read.state).toBe('current');
    expect(awaitsParentOrdinaryWhite(read.record.ordinaryWhite)).toBe(true);
    expect(Object.hasOwn(read.record, 'development')).toBe(false);
  });
});

describe('no response carries the ordinary-white blocks (dark until cutover)', () => {
  const hidden =
    /ordinaryWhite|ordinaryWhiteMasks|developmentModelVersion|faceMarkingMask|legMarkingMasks|patternShifts|maskId|conditionedOn/;

  it.each([
    ['the owner of a tested horse', 'user', true],
    ['the game admin', 'admin', false],
  ])('%s gets the horse without them', async (_label, role, tested) => {
    const { user, token } = await makeUser(`viewer${role}`, role);
    const horse = await createHorse({
      name: `OWhite Viewed ${role} ${tag}`,
      breedId: breed.id,
      age: 4,
      dateOfBirth: birthDateForAge(4),
      sex: 'Mare',
      userId: user.id,
      colorGenotype: genotype,
    });
    horseIds.push(horse.id);
    if (tested) {
      await prisma.horse.update({ where: { id: horse.id }, data: { colorGeneticsTested: true } });
    }
    const { appearanceTendencies } = await rowOf(horse.id);
    expect(appearanceTendencies.ordinaryWhite.status).toBe('current');
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', ORIGIN);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGenotype).toEqual(genotype);
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(hidden);
    expect(body).not.toContain(appearanceTendencies.development.seed);
  });
});
