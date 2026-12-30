/**
 * A leopard foal's pattern through the real foaling and horse-page routes (Equoria-2shnm, owner
 * ruling Q-DESK-1252): it fits what the parents passed on, it is stored once and read back the
 * same, the parents keep their coats, and no answer tells a player of the family's lean.
 *
 * Contract change (Equoria-yew2m, the approved LP dosage plan, R2; authority Q-DESK-1252 and Stacey's directive of
 * 2026-12-29). Old: a parent's pattern name alone gave its foals a lean, here 1. New: only a parent whose coat has the
 * family record gives one; a horse named before the ruling leans neither way, so its foals store 0.
 *
 * Real database, real app, real auth. Fixtures are this file's own, removed by id.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { createLeopardOwner, createLeopardParent, readyToFoal } from './leopardFamilyFixtures.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const tag = randomBytes(5).toString('hex');
const prefix = `TestFixture-leopard2shnm-${tag}`;
const twoCopyNames = [
  'Snowcap',
  'Fewspot Leopard',
  'Varnish Roan',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
const cleanup = createCleanupTracker();
let owner;
let token;
let sire;
let breedId;
const mares = [];
/** Parents made after the ruling: two Snowcaps whose own families leaned neither way. */
let recordedSire;
const recordedMares = [];
const coat = { id: true, name: true, phenotype: true, colorGenotype: true, imageUrl: true };
const stored = id => prisma.horse.findUnique({ where: { id }, select: coat });

beforeAll(async () => {
  const breed = await prisma.breed.findUnique({ where: { name: 'Appaloosa' }, select: { id: true } });
  if (!breed) {
    throw new Error('Seeded breed "Appaloosa" is missing; seed the breeds first.');
  }
  owner = await createLeopardOwner(tag);
  token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
  breedId = breed.id;
  const family = { breedId, userId: owner.id };
  sire = await createLeopardParent({
    ...family,
    name: `${prefix}-Sire`,
    sex: 'Stallion',
    colorName: 'Fewspot Leopard',
  });
  for (let i = 0; i < 3; i++) {
    mares.push(
      // A Leopard with two copies cannot be made any more; this mare has the name from before.
      await createLeopardParent({
        ...family,
        name: `${prefix}-Mare${i}`,
        sex: 'Mare',
        colorName: 'Leopard',
        extra: readyToFoal(sire.id, `${prefix}-Foal${i}`),
      }),
    );
  }
  const recorded = { ...family, colorName: 'Snowcap', familyWhite: 0 };
  recordedSire = await createLeopardParent({ ...recorded, name: `${prefix}-RecordedSire`, sex: 'Stallion' });
  for (let i = 0; i < 3; i++) {
    recordedMares.push(
      await createLeopardParent({
        ...recorded,
        name: `${prefix}-RecordedMare${i}`,
        sex: 'Mare',
        // One coat for all of them, so equal rolls give equal foals.
        extra: {
          colorGenotype: recordedSire.colorGenotype,
          phenotype: recordedSire.phenotype,
          ...readyToFoal(recordedSire.id, `${prefix}-RecordedFoal${i}`),
        },
      }),
    );
  }
}, 60000);

afterAll(async () => {
  if (owner) {
    const mine = { userId: owner.id };
    cleanup.add(() => prisma.notification.deleteMany({ where: mine }), 'notifications');
    cleanup.add(() => prisma.horse.deleteMany({ where: { ...mine, age: 0 } }), 'foals');
    cleanup.add(() => prisma.horse.deleteMany({ where: mine }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  }
  await cleanup.run();
}, 60000);

describe('a leopard foal through the real routes', () => {
  it('is born with a fitting pattern, keeps it, and leaves its parents as they were', async () => {
    const parentIds = [sire.id, ...mares.map(mare => mare.id)];
    const parentsBefore = await Promise.all(parentIds.map(stored));
    for (const mare of mares) {
      const { foal } = await createFoalFromPregnancy({ damId: mare.id, options: {} });
      const born = await stored(foal.id);
      expect(born.colorGenotype.LP_LeopardComplex).toBe('LP/LP');
      expect(twoCopyNames).toContain(born.phenotype.colorName);
      // Both parents were named before the ruling: their names say nothing about their families.
      expect(born.phenotype.leopardFamily).toEqual({ version: 1, familyWhite: 0 });

      for (let look = 0; look < 2; look++) {
        const res = await request(app)
          .get(`/api/v1/horses/${foal.id}`)
          .set('Authorization', `Bearer ${token}`)
          .set('Origin', 'http://localhost:3000');
        expect(res.status).toBe(200);
        expect(res.body.data.phenotype.colorName).toBe(born.phenotype.colorName);
        expect(res.body.data.phenotype.shade).toBe(born.phenotype.shade);
        const sent = JSON.stringify(res.body);
        for (const hidden of ['leopardFamily', 'familyWhite', 'LP_LeopardComplex', 'PATN1', 'appearanceTendencies']) {
          expect(sent).not.toContain(hidden);
        }
      }
      expect(await stored(foal.id)).toEqual(born);
    }
    expect(await Promise.all(parentIds.map(stored))).toEqual(parentsBefore);
  }, 60000);

  it('of parents with a record leans as they do, and only its coat follows the coat rolls', async () => {
    // The same rolls for everything but the coat. The least white first, then the most, then the usual source.
    const options = coatRng => ({
      rng: seededRng(20281229),
      statRng: seededRng(20281230),
      traitRng: seededRng(20281231),
      conformationRng: seededRng(20281232),
      ...(coatRng && { coatRng }),
    });
    const foals = [];
    for (const [i, coatRng] of [() => 0, () => 0.999999, undefined].entries()) {
      const damId = recordedMares[i].id;
      const { foal } = await createFoalFromPregnancy({ damId, options: options(coatRng) });
      foals.push(await prisma.horse.findUnique({ where: { id: foal.id } }));
    }
    for (const { phenotype } of foals) {
      // Each parent has the middle amount of white and the usual one is 0.3 below it (35, 60 and 5 in 100).
      expect(phenotype.leopardFamily).toEqual({ version: 1, familyWhite: expect.closeTo(0.3, 10) });
      expect(twoCopyNames).toContain(phenotype.colorName);
    }
    expect(foals.slice(0, 2).map(({ phenotype }) => phenotype.colorName)).toEqual(['Varnish Roan', 'Fewspot Leopard']);

    const besideTheCoat = foal => ({
      colorGenotype: foal.colorGenotype,
      sex: foal.sex,
      markings: [foal.phenotype.faceMarking, foal.phenotype.legMarkings, foal.phenotype.advancedMarkings],
      stats: [
        foal.precision,
        foal.strength,
        foal.speed,
        foal.agility,
        foal.stamina,
        foal.balance,
        foal.intelligence,
        foal.flexibility,
        foal.obedience,
        foal.focus,
      ],
    });
    const [first, ...others] = foals.map(besideTheCoat);
    expect(first.stats.every(Number.isInteger)).toBe(true);
    expect(first.markings).not.toContain(undefined);
    expect(others).toEqual([first, first]);
  }, 60000);

  // Equoria-2kyao, owner ruling Q-DESK-1284 A: "new" means born after the names came, so old parents can have such foals.
  it('of two horses named before the change can be a Near Leopard or a Peacock Leopard, and stays one', async () => {
    const plainGenes = { ...sire.colorGenotype, LP_LeopardComplex: 'lp/lp' };
    const oldSire = await stored(sire.id);
    // One copy from the sire, no PATN1, no lean: the last 5 in 100 are divided 70, 25 and 5.
    for (const [i, [name, roll]] of [
      ['Leopard', 0.96],
      ['Near Leopard', 0.99],
      ['Peacock Leopard', 0.999],
    ].entries()) {
      const plainMare = await createLeopardParent({
        breedId,
        userId: owner.id,
        name: `${prefix}-PlainMare${i}`,
        sex: 'Mare',
        colorName: 'Standard Bay',
        extra: { colorGenotype: plainGenes, ...readyToFoal(sire.id, `${prefix}-PlainFoal${i}`) },
      });
      const { foal } = await createFoalFromPregnancy({ damId: plainMare.id, options: { coatRng: () => roll } });
      const born = await stored(foal.id);
      expect([born.colorGenotype.LP_LeopardComplex, born.phenotype.colorName]).toEqual(['LP/lp', name]);
      const res = await request(app)
        .get(`/api/v1/horses/${foal.id}`)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', 'http://localhost:3000');
      expect(res.status).toBe(200);
      expect(res.body.data.phenotype.colorName).toBe(name);
      expect(await stored(foal.id)).toEqual(born);
    }
    expect(await stored(sire.id)).toEqual(oldSire);
  }, 60000);

  it.each([
    ['before the ruling', () => [sire, mares[0]], 0],
    ['after it, with a record', () => [recordedSire, recordedMares[0]], 0.3],
  ])(
    'made by the horse-creation service gets the lean of parents named %s',
    async (label, parents, lean) => {
      const [father, mother] = parents();
      const name = `leopard-${tag}-made-${label.slice(0, 5).trim()}`;
      const { status } = await createHorseFromRequest(
        { breedId, name, sex: 'Mare', age: 0, sireId: father.id, damId: mother.id },
        owner.id,
      );
      expect(status).toBe(201);
      const made = await prisma.horse.findFirst({ where: { userId: owner.id, name }, select: coat });
      expect(made.colorGenotype.LP_LeopardComplex).toBe('LP/LP');
      expect(twoCopyNames).toContain(made.phenotype.colorName);
      expect(made.phenotype.leopardFamily).toEqual({ version: 1, familyWhite: expect.closeTo(lean, 10) });
    },
    60000,
  );
});
