/**
 * Genetics slice 2 (Equoria-8xxnf, owner ruling q396): createHorse, the insert
 * every acquisition path uses (foaling, the Horse Trader, POST /horses), writes
 * the phased appearance genome in the same insert as the colour genotype; and
 * no response ever carries it, to the owner or the game admin.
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
import { buildAppearanceGenomeRecord, readAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';

const tag = randomBytes(4).toString('hex');
const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a', Prl_Pearl: 'cr/prl', TO_Tobiano: 'TO/to' };
const userIds = [];
const horseIds = [];
const cleanup = createCleanupTracker();
let breedId;

async function makeUser(label, role = 'user') {
  const user = await prisma.user.create({
    data: {
      email: `s2shadow-${label}-${tag}@test.invalid`,
      username: `s2shadow${label}${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Shadow',
      lastName: 'Genome',
      emailVerified: true,
      role,
    },
  });
  userIds.push(user.id);
  return { user, token: generateTestToken({ id: user.id, email: user.email, role }) };
}

async function newHorse(data) {
  const horse = await createHorse({ breedId, age: 4, dateOfBirth: birthDateForAge(4), ...data });
  horseIds.push(horse.id);
  return prisma.horse.findUnique({
    where: { id: horse.id },
    select: { id: true, sex: true, colorGenotype: true, appearanceGenome: true },
  });
}

const getHorse = (id, token) =>
  request(app)
    .get(`/api/v1/horses/${id}`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', 'http://localhost:3000');

beforeAll(async () => {
  const breed = await prisma.breed.findUnique({ where: { name: 'Morgan' }, select: { id: true } });
  if (!breed) {
    throw new Error('Seeded breed "Morgan" is missing; run npm run seed:breeds.');
  }
  breedId = breed.id;
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => deleteUsersInLockOrder(userIds), 'users');
  await cleanup.run();
}, 60000);

describe('createHorse writes the appearance genome with the genotype', () => {
  it('stores the record built from the genotype and sex it was given', async () => {
    const { user } = await makeUser('given');
    const horse = await newHorse({
      name: `Shadow Given ${tag}`,
      sex: 'Stallion',
      userId: user.id,
      colorGenotype: genotype,
    });
    expect(horse.appearanceGenome).toEqual(buildAppearanceGenomeRecord(genotype, 'Stallion'));
    expect(horse.appearanceGenome.reconciliations).toEqual([expect.objectContaining({ code: 'pearlSlotCreamAdded' })]);
    expect(readAppearanceGenomeRecord(horse.appearanceGenome, horse).state).toBe('current');
  });

  it('stores the record of a genotype createHorse generated itself', async () => {
    const { user } = await makeUser('rolled');
    const horse = await newHorse({ name: `Shadow Rolled ${tag}`, sex: 'Mare', userId: user.id });
    expect(horse.colorGenotype).toEqual(expect.any(Object));
    const read = readAppearanceGenomeRecord(horse.appearanceGenome, horse);
    expect(read.state).toBe('current');
    expect(read.record.sexChromosomes).toBe('XX');
  });
});

describe('no response carries the appearance genome', () => {
  it('the owner of a tested horse gets its genotype but never the genome', async () => {
    const { user, token } = await makeUser('owner');
    const horse = await newHorse({
      name: `Shadow Owned ${tag}`,
      sex: 'Mare',
      userId: user.id,
      colorGenotype: genotype,
    });
    await prisma.horse.update({ where: { id: horse.id }, data: { colorGeneticsTested: true } });
    const res = await getHorse(horse.id, token);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGenotype).toEqual(genotype);
    expect(JSON.stringify(res.body)).not.toContain('appearanceGenome');
  });

  it('the game admin gets every genotype but never the genome', async () => {
    const { user, token } = await makeUser('admin', 'admin');
    const horse = await newHorse({
      name: `Shadow Admin ${tag}`,
      sex: 'Stallion',
      userId: user.id,
      colorGenotype: genotype,
    });
    const res = await getHorse(horse.id, token);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGenotype).toEqual(genotype);
    expect(JSON.stringify(res.body)).not.toContain('appearanceGenome');
  });
});
// throwaway: run by name for Equoria-lvdh1
