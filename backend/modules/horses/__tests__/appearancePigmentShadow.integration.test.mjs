/**
 * Equoria-8xxnf.9: createHorse (the insert every acquisition path uses)
 * writes the hidden pigment block in the same insert as the four slice 4
 * tendencies. A foundation horse is fitted to its own coat and samples its
 * breed's priors for the rest; a foal inherits from its parents' stored
 * breeding values with Mendelian sampling reduced for an inbred parent; and
 * no response carries any of it, to the owner of a tested horse or the game
 * admin (dark until cutover, Q-GEN-VET-DISPLAY: never exact values).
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
import { buildInheritedTendencyRecord, readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { seededTendencyRandom } from '../services/appearanceTendencyModel.mjs';
import { pigmentTraits } from '../services/appearancePigmentModel.mjs';
import { realizedPigmentScoresOf } from '../services/appearancePigmentRecord.mjs';

const ORIGIN = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a', TO_Tobiano: 'to/to' };
const userIds = [];
const horseIds = [];
const cleanup = createCleanupTracker();
let breed;
let owner;

async function makeUser(label, role = 'user') {
  const user = await prisma.user.create({
    data: {
      email: `pigment-${label}-${tag}@test.invalid`,
      username: `pigment${label}${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Pigment',
      lastName: 'Shadow',
      emailVerified: true,
      money: 10000,
      role,
    },
  });
  userIds.push(user.id);
  return { user, token: generateTestToken({ id: user.id, email: user.email, role }) };
}

const tendenciesOf = async id =>
  (await prisma.horse.findUnique({ where: { id }, select: { appearanceTendencies: true } })).appearanceTendencies;

async function newHorse(label, sex, extra = {}, options = {}) {
  const horse = await createHorse(
    {
      name: `Pigment ${label} ${tag}`,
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
  if (!breed?.breedGeneticProfile?.appearanceTendencyMeans) {
    throw new Error('Seeded breed "Morgan" with appearanceTendencyMeans is missing.');
  }
  ({ user: owner } = await makeUser('owner'));
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => deleteUsersInLockOrder(userIds), 'users');
  await cleanup.run();
}, 60000);

describe('the pigment block is written at birth', () => {
  // Equoria-8xxnf.36. Old contract: a founder's pigment was a free draw around its breed's priors. New: the
  // axes its own coat states are fitted to that coat; every other axis still samples the breed's priors.
  it('a foundation horse is fitted to its own coat and samples its breed priors for the rest', async () => {
    const horse = await newHorse('Founder', 'Mare');
    const { phenotype } = await prisma.horse.findUnique({ where: { id: horse.id }, select: { phenotype: true } });
    const read = readAppearanceTendencyRecord(await tendenciesOf(horse.id));
    expect(read.state).toBe('current');
    expect(read.record.pigment.status).toBe('current');
    expect(read.record.pigment.provenance.kind).toBe('breedSeed');
    expect(read.record.pigment.provenance.axes.rabicanoLiability).toBe('legacyInferred');
    expect(realizedPigmentScoresOf(read.record.pigment).rabicanoLiability >= 500).toBe(phenotype.modifiers.isRabicano);
    expect(read.record.pigment.provenance.axes.pheomelaninHue).toBe('populationDefault');
    expect(read.record.pigment.provenance.axes.maneTailContrast).toBe('populationDefault');
  });

  it('a foal inherits from its parents’ breeding values; an inbred parent narrows its Mendelian sampling', async () => {
    const sire = await newHorse('Sire', 'Stallion');
    const dam = await newHorse('Dam', 'Mare');
    const brother = await newHorse('Brother', 'Stallion', { sireId: sire.id, damId: dam.id });
    const sister = await newHorse('Sister', 'Mare', { sireId: sire.id, damId: dam.id });
    // Full siblings' son: inbreeding 0.25.
    const inbred = await newHorse('Inbred', 'Stallion', { sireId: brother.id, damId: sister.id });
    const outcross = await newHorse('Outcross', 'Mare');
    const foal = await newHorse(
      'Foal',
      'Filly',
      { sireId: inbred.id, damId: outcross.id },
      { tendencyRng: seededTendencyRandom('pigmentFoal', 'test') },
    );

    // Equoria-8xxnf.13: the builder also reads the foal's own genotype and live
    // markings (its dark ordinary-white blocks are conditioned on them), so it
    // gets the same inputs createHorse gave it.
    const foalRow = await prisma.horse.findUnique({
      where: { id: foal.id },
      select: { colorGenotype: true, phenotype: true },
    });
    const expected = buildInheritedTendencyRecord({
      sireTendencies: await tendenciesOf(inbred.id),
      damTendencies: await tendenciesOf(outcross.id),
      rng: seededTendencyRandom('pigmentFoal', 'test'),
      relatedness: { sireInbreeding: 0.25, damInbreeding: 0 },
      colorGenotype: foalRow.colorGenotype,
      phenotype: foalRow.phenotype,
    });
    const stored = await tendenciesOf(foal.id);
    expect(stored).toEqual(expected);
    expect(stored.pigment.status).toBe('current');
    expect(stored.pigment.provenance.kind).toBe('inherited');

    const ignoringRelatedness = buildInheritedTendencyRecord({
      sireTendencies: await tendenciesOf(inbred.id),
      damTendencies: await tendenciesOf(outcross.id),
      rng: seededTendencyRandom('pigmentFoal', 'test'),
    });
    expect(ignoringRelatedness.values).toEqual(stored.values);
    expect(ignoringRelatedness.pigment.breedingValues).not.toEqual(stored.pigment.breedingValues);
  });
});

describe('no response carries the pigment block (dark until cutover)', () => {
  const hidden =
    /pigmentModelVersion|breedingValues|residuals|pheomelanin|eumelanin|sunFadeLiability|rabicanoLiability|maneTailContrast/;

  it.each([
    ['the owner of a tested horse', 'user', true],
    ['the game admin', 'admin', false],
  ])('%s gets the horse without it', async (_label, role, tested) => {
    const { user, token } = await makeUser(`viewer${role}`, role);
    const horse = await createHorse({
      name: `Pigment Viewed ${role} ${tag}`,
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
    expect(readAppearanceTendencyRecord(await tendenciesOf(horse.id)).record.pigment.status).toBe('current');
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', ORIGIN);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGenotype).toEqual(genotype);
    expect(JSON.stringify(res.body)).not.toMatch(hidden);
    for (const trait of pigmentTraits) {
      expect(JSON.stringify(res.body)).not.toContain(trait);
    }
  });
});
// throwaway: run by name for Equoria-lvdh1
