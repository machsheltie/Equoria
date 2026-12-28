/**
 * Genetics slice 4 (owner rulings q417-q419, q439, q440): createHorse, the
 * insert every acquisition path uses (the Horse Trader, the trusted API
 * creation service, foaling), writes the horse's hidden appearance tendencies
 * in the same insert; a breed without means or a parent without a record gives
 * a quarantined record and the horse is still created; the draws never touch
 * Math.random; and no response ever carries the record, to the owner, another
 * player or the game admin.
 *
 * Real app, real database, real auth. Fixtures removed by id.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { withoutHiddenGenotype } from '../services/publicGenotypeView.mjs';
import { withoutBreedTendencyMeans } from '../../../utils/publicBreedProfileView.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { buildInheritedTendencyRecord, readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyTraits, seededTendencyRandom } from '../services/appearanceTendencyModel.mjs';

const ORIGIN = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const genotypeWith = agouti => ({ E_Extension: 'E/e', A_Agouti: agouti, TO_Tobiano: 'to/to' });
const userIds = [];
const horseIds = [];
const breedIds = [];
const cleanup = createCleanupTracker();
const dob = birthDateForAge(4);
let breed;
let breedMeans;
let owner;

async function makeUser(label, role = 'user') {
  const user = await prisma.user.create({
    data: {
      email: `s4tend-${label}-${tag}@test.invalid`,
      username: `s4tend${label}${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Shadow',
      lastName: 'Tendency',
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

async function newHorse(data, options) {
  const horse = await createHorse(
    { breedId: breed.id, age: 4, dateOfBirth: dob, userId: owner.id, ...data },
    prisma,
    options,
  );
  horseIds.push(horse.id);
  return horse;
}

function expectCurrent(stored, kind) {
  const read = readAppearanceTendencyRecord(stored);
  expect(read.state).toBe('current');
  expect(read.record.provenance).toEqual({ kind });
  for (const trait of appearanceTendencyTraits) {
    expect(Number.isInteger(read.record.values[trait])).toBe(true);
  }
  return read.record.values;
}

const getHorse = (id, token) =>
  request(app).get(`/api/v1/horses/${id}`).set('Authorization', `Bearer ${token}`).set('Origin', ORIGIN);

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!breed) {
    throw new Error('Seeded breed "Morgan" is missing; run npm run seed:breeds.');
  }
  breedMeans = breed.breedGeneticProfile.appearanceTendencyMeans;
  if (!breedMeans) {
    throw new Error('Morgan has no appearanceTendencyMeans; apply the slice 4 migrations.');
  }
  ({ user: owner } = await makeUser('owner'));
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'owned horses');
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => deleteUsersInLockOrder(userIds), 'users');
  await cleanup.run();
}, 60000);

describe('a horse without parents is seeded from its breed', () => {
  it('a centred draw gives exactly the breed means, and the A anchor for an A horse', async () => {
    const horse = await newHorse(
      { name: `Seed Mid ${tag}`, sex: 'Mare', colorGenotype: genotypeWith('A/a') },
      {
        tendencyRng: () => 0.5,
      },
    );
    const values = expectCurrent(await tendenciesOf(horse.id), 'breedSeed');
    expect(values).toEqual({
      bayBlackDistribution: 500,
      sooty: breedMeans.sooty.value,
      pangare: breedMeans.pangare.value,
      flaxen: breedMeans.flaxen.value,
    });
  });

  it('an a/a horse takes the breed mean for black distribution', async () => {
    const horse = await newHorse(
      { name: `Seed Black ${tag}`, sex: 'Mare', colorGenotype: genotypeWith('a/a') },
      {
        tendencyRng: () => 0.5,
      },
    );
    expect(expectCurrent(await tendenciesOf(horse.id), 'breedSeed').bayBlackDistribution).toBe(
      breedMeans.bayBlackDistribution.value,
    );
  });

  // Equoria-8xxnf.36. Old contract (Q-DESK-624, 2026-12-11): a 1% roll of its own gave an ordinary bay
  // a hidden Wild Bay value. New contract (owner 2026-12-22): the breed rolls the shade, the value follows.
  it('a horse its breed rolled as Wild Bay stores that, with its live coat and genotype unchanged', async () => {
    const colorGenotype = generateGenotype(breed.breedGeneticProfile, () => 0.5);
    const phenotype = calculateBreedPhenotype(colorGenotype, { shadeBias: { Bay: { wild: 1 } } }, () => 0.5);
    expect(colorGenotype.A_Agouti).toBe('A/a');
    expect(phenotype.colorName).toBe('Wild Bay');
    const horse = await newHorse(
      { name: `Wild Bay ${tag}`, sex: 'Mare', colorGenotype, phenotype },
      { tendencyRng: () => 0.5 },
    );
    const stored = await prisma.horse.findUniqueOrThrow({
      where: { id: horse.id },
      select: { appearanceGenome: true, appearanceTendencies: true, colorGenotype: true, phenotype: true, sex: true },
    });
    expect(stored.colorGenotype).toEqual(colorGenotype);
    expect(stored.phenotype).toEqual(phenotype);
    expect(expectCurrent(stored.appearanceTendencies, 'breedSeed').bayBlackDistribution).toBe(200);
    const dark = resolveMolecularPhenotypeName(stored.appearanceGenome, stored, stored.appearanceTendencies);
    expect(dark.phenotype.baseColorName).toBe('Wild Bay');
    expect(dark.phenotype.bayAppearanceProfile.blackDistribution).toBe('restrictedPoints');
  });

  it.each([
    ['A+/a', 0, 349],
    ['A/At', 350, 650],
    ['At/a', 651, 1000],
  ])('an ordinary %s founder draw stays inside its band, however far the draw goes', async (agouti, low, high) => {
    for (const extreme of [0.0001, 0.9999]) {
      // Force a first score outside the band.
      const rolls = [extreme];
      const rest = seededTendencyRandom(agouti, extreme);
      const tendencyRng = () => rolls.shift() ?? rest();
      const horse = await newHorse(
        { name: `Seed Band ${tag}`, sex: 'Stallion', colorGenotype: genotypeWith(agouti) },
        { tendencyRng },
      );
      const value = expectCurrent(await tendenciesOf(horse.id), 'breedSeed').bayBlackDistribution;
      expect(value).toBeGreaterThanOrEqual(low);
      expect(value).toBeLessThanOrEqual(high);
    }
  });

  it('a horse with no genotype given still gets a current record (createHorse rolls the genotype)', async () => {
    const horse = await newHorse({ name: `Seed Rolled ${tag}`, sex: 'Mare' });
    expectCurrent(await tendenciesOf(horse.id), 'breedSeed');
  });

  it('a breed without means quarantines the record and the horse is still created', async () => {
    const { appearanceTendencyMeans: _dropped, ...profile } = breed.breedGeneticProfile;
    const bare = await prisma.breed.create({
      data: { name: `TestFixture-TendencyNoMeans ${tag}`, breedGeneticProfile: profile },
    });
    breedIds.push(bare.id);
    const horse = await newHorse({
      name: `Seed Bare ${tag}`,
      sex: 'Mare',
      breedId: bare.id,
      colorGenotype: genotypeWith('A/a'),
      temperament: 'Calm',
      gaitScores: { walk: 50, trot: 50, canter: 50, gallop: 50, gaiting: null },
    });
    const read = readAppearanceTendencyRecord(await tendenciesOf(horse.id));
    expect(read.state).toBe('quarantined');
    expect(read.record.provenance).toEqual({ kind: 'breedSeed' });
    expect(read.record.problems).toEqual([{ code: 'noBreedMeans' }]);
  });
});

describe('a horse with parents inherits', () => {
  it('the foal is the parents’ average plus its own draw, per tendency', async () => {
    const sire = await newHorse({ name: `Sire ${tag}`, sex: 'Stallion', colorGenotype: genotypeWith('A/a') });
    const dam = await newHorse({ name: `Dam ${tag}`, sex: 'Mare', colorGenotype: genotypeWith('At/a') });
    const foal = await newHorse(
      { name: `Foal ${tag}`, sex: 'Colt', age: 0, sireId: sire.id, damId: dam.id },
      { tendencyRng: seededTendencyRandom('foal', 'test') },
    );
    // Equoria-8xxnf.13: the builder also reads the foal's own genotype and live
    // markings (its dark ordinary-white blocks are conditioned on them), so it
    // gets the same inputs createHorse gave it.
    const foalRow = await prisma.horse.findUnique({
      where: { id: foal.id },
      select: { colorGenotype: true, phenotype: true },
    });
    const expected = buildInheritedTendencyRecord({
      sireTendencies: await tendenciesOf(sire.id),
      damTendencies: await tendenciesOf(dam.id),
      rng: seededTendencyRandom('foal', 'test'),
      colorGenotype: foalRow.colorGenotype,
      phenotype: foalRow.phenotype,
    });
    expect(await tendenciesOf(foal.id)).toEqual(expected);
    expectCurrent(expected, 'inherited');
  });

  // Equoria-8xxnf.37: a value neither parent has is drawn again; here no later band draw ever fits.
  it('a foal whose every band draw fails is still born, with a complete coat and a usable record', async () => {
    const centred = { tendencyRng: () => 0.5 };
    const sire = await newHorse(
      { name: `Sire B ${tag}`, sex: 'Stallion', colorGenotype: genotypeWith('A/a') },
      centred,
    );
    const dam = await newHorse({ name: `Dam B ${tag}`, sex: 'Mare', colorGenotype: genotypeWith('A/a') }, centred);
    const usable = seededTendencyRandom('stuck', 'test');
    let draws = 0;
    let failed = 0;
    const tendencyRng = () => {
      draws += 1;
      if (draws <= 2) {
        return 0.999;
      }
      if (failed < 20000) {
        failed += 1;
        return 1 - 1e-12;
      }
      return usable();
    };
    const foal = await newHorse(
      { name: `Foal B ${tag}`, sex: 'Filly', age: 0, sireId: sire.id, damId: dam.id },
      { tendencyRng },
    );
    const stored = await prisma.horse.findUniqueOrThrow({ where: { id: foal.id } });
    expect(failed).toBe(20000);
    expect(expectCurrent(stored.appearanceTendencies, 'inherited').bayBlackDistribution).toBe(500);
    expect(stored.appearanceTendencies.pigment.status).toBe('current');
    expect(stored.colorGenotype).toEqual(expect.objectContaining({ E_Extension: expect.any(String) }));
    expect(stored.phenotype).toEqual(
      expect.objectContaining({ colorName: expect.any(String), modifiers: expect.any(Object) }),
    );
  });

  it.each([
    ['missing', null],
    [
      'quarantined',
      {
        recordVersion: 1,
        modelVersion: 1,
        status: 'quarantined',
        values: null,
        provenance: { kind: 'breedSeed' },
        problems: [],
      },
    ],
    ['unreadable', { recordVersion: 1, status: 'current' }],
  ])('a dam whose record is %s gives a quarantined foal, never a breed guess', async (state, damRecord) => {
    const sire = await newHorse({ name: `Sire Q ${tag}`, sex: 'Stallion' });
    const dam = await newHorse({ name: `Dam Q ${tag}`, sex: 'Mare' });
    await prisma.$executeRaw`
      UPDATE horses SET "appearanceTendencies" = ${damRecord === null ? null : JSON.stringify(damRecord)}::jsonb
      WHERE id = ${dam.id}
    `;
    const foal = await newHorse({ name: `Foal Q ${tag}`, sex: 'Filly', age: 0, sireId: sire.id, damId: dam.id });
    const read = readAppearanceTendencyRecord(await tendenciesOf(foal.id));
    expect(read.state).toBe('quarantined');
    expect(read.record.provenance).toEqual({ kind: 'inherited' });
    expect(read.record.problems).toEqual([{ code: 'parentNotCurrent', parent: 'dam', state }]);
  });
});

describe('the tendency draws never touch the live rolls', () => {
  /** A seeded stand-in for Math.random, so createHorse's own rolls repeat exactly. */
  function seededMathRandom() {
    const next = seededTendencyRandom('mathRandom', 'live');
    return jest.spyOn(Math, 'random').mockImplementation(next);
  }

  it('the same Math.random sequence gives the same horse whatever the tendency draws are', async () => {
    const live = [];
    const tendencies = [];
    for (const tendencyRng of [() => 0.2, () => 0.8]) {
      const spy = seededMathRandom();
      try {
        const horse = await newHorse({ name: `Live ${tag}`, sex: 'Mare' }, { tendencyRng });
        const row = await prisma.horse.findUnique({ where: { id: horse.id } });
        const { id: _id, createdAt: _c, updatedAt: _u, appearanceTendencies, ...rest } = row;
        live.push(rest);
        tendencies.push(appearanceTendencies);
      } finally {
        spy.mockRestore();
      }
    }
    expect(live[1]).toEqual(live[0]);
    expect(tendencies[1].values).not.toEqual(tendencies[0].values);
  });
});

describe('the other creation surfaces', () => {
  it('the Horse Trader writes a breed-seeded record in the purchase insert, and its response omits it', async () => {
    const { user, token } = await makeUser('trader');
    const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ breedId: breed.id, sex: 'Mare' });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain('appearanceTendencies');
    const horse = await prisma.horse.findFirst({ where: { userId: user.id }, select: { appearanceTendencies: true } });
    expectCurrent(horse.appearanceTendencies, 'breedSeed');
  });

  it('the trusted API creation service writes a breed-seeded record', async () => {
    const response = await createHorseFromRequest(
      { name: `Api ${tag}`, breedId: breed.id, age: 3, sex: 'mare' },
      owner.id,
    );
    expect(response.status).toBe(201);
    horseIds.push(response.body.data.id);
    expectCurrent(await tendenciesOf(response.body.data.id), 'breedSeed');
  });
});

describe('no response carries the tendencies (owner q419, q440)', () => {
  it('the owner of a tested horse gets its genotype but never the tendencies', async () => {
    const { user, token } = await makeUser('viewer');
    const horse = await createHorse({
      name: `Owned ${tag}`,
      breedId: breed.id,
      age: 4,
      dateOfBirth: dob,
      sex: 'Mare',
      userId: user.id,
      colorGenotype: genotypeWith('A/a'),
    });
    horseIds.push(horse.id);
    await prisma.horse.update({ where: { id: horse.id }, data: { colorGeneticsTested: true } });
    const res = await getHorse(horse.id, token);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGenotype).toEqual(genotypeWith('A/a'));
    expect(JSON.stringify(res.body)).not.toContain('appearanceTendencies');
  });

  it('the game admin gets every genotype but never the tendencies', async () => {
    const { user, token } = await makeUser('admin', 'admin');
    const horse = await createHorse({
      name: `Admin ${tag}`,
      breedId: breed.id,
      age: 4,
      dateOfBirth: dob,
      sex: 'Stallion',
      userId: user.id,
      colorGenotype: genotypeWith('A/a'),
    });
    horseIds.push(horse.id);
    const res = await getHorse(horse.id, token);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGenotype).toEqual(genotypeWith('A/a'));
    expect(JSON.stringify(res.body)).not.toContain('appearanceTendencies');
  });

  it('the guard drops them at any depth for another player, a visitor and the admin', () => {
    const record = { recordVersion: 1, values: { sooty: 1 } };
    const body = {
      data: { id: 7, userId: 'someoneElse', appearanceTendencies: record },
      list: [{ sire: { id: 8, appearanceTendencies: record } }],
    };
    for (const viewer of [{ userId: 'stranger' }, {}, { userId: 'admin', isAdmin: true }]) {
      expect(JSON.stringify(withoutHiddenGenotype(body, viewer))).not.toContain('appearanceTendencies');
    }
    expect(body.data.appearanceTendencies).toBe(record);
  });
});

// Codex slice 4 review: the breed means travel inside the joined breed profile,
// which the game admin is sent; the guard keeps the rest of it and drops them.
describe("no response carries a breed's tendency means, admins included (owner q440)", () => {
  it('the game admin gets the joined breed profile without its tendency means', async () => {
    const { user, token } = await makeUser('adminBreed', 'admin');
    const horse = await createHorse({
      name: `Admin Breed ${tag}`,
      breedId: breed.id,
      age: 4,
      dateOfBirth: dob,
      sex: 'Mare',
      userId: user.id,
      colorGenotype: genotypeWith('A/a'),
    });
    horseIds.push(horse.id);
    const res = await getHorse(horse.id, token);
    expect(res.status).toBe(200);
    const { appearanceTendencyMeans: _means, ...rest } = breed.breedGeneticProfile;
    expect(res.body.data.breed.breedGeneticProfile).toEqual(rest);
    expect(JSON.stringify(res.body)).not.toContain('appearanceTendencyMeans');
  });

  it('a horse the admin buys comes back without the breed tendency means', async () => {
    const { token } = await makeUser('adminBuy', 'admin');
    const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ breedId: breed.id, sex: 'Mare' });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain('appearanceTendencyMeans');
    expect(JSON.stringify(res.body)).not.toContain('appearanceTendencies');
  });

  it('withoutBreedTendencyMeans drops only the means, at any depth, without mutating the input', () => {
    const profile = { alleleWeights: { E_Extension: { 'E/e': 1 } }, appearanceTendencyMeans: breedMeans };
    const body = {
      data: { id: 1, breed: { id: 2, breedGeneticProfile: profile } },
      list: [{ sire: { breed: { breedGeneticProfile: profile } } }, { breedGeneticProfile: null }],
    };
    const out = withoutBreedTendencyMeans(body);
    expect(out.data.breed).toEqual({ id: 2, breedGeneticProfile: { alleleWeights: profile.alleleWeights } });
    expect(out.list[0].sire.breed.breedGeneticProfile).toEqual({ alleleWeights: profile.alleleWeights });
    expect(out.list[1]).toEqual({ breedGeneticProfile: null });
    expect(body.data.breed.breedGeneticProfile).toBe(profile);
    expect(profile.appearanceTendencyMeans).toBe(breedMeans);
  });
});
