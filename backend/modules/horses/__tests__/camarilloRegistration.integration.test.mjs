/**
 * Real-DB integration tests for Camarillo White Horse non-white descendants
 * registration eligibility (Equoria-5n9gq, owner ruling Q-DESK-753).
 *
 * Verifies:
 * 1. Breeding two W4/w Camarillo White Horses via real `createFoalFromPregnancy`
 *    produces both W4/w (Dominant White) and w/w (non-white, true inherited base
 *    coat) foals while preserving Camarillo White Horse `breedId`.
 * 2. `GET /api/v1/horses/:id` and `GET /api/v1/horses/:id/visit` expose
 *    `breedRegistrationStatus`: `'eligible'` for W4/w Camarillo, `'ineligible'`
 *    for w/w Camarillo, and `null` for non-Camarillo breeds.
 * 3. Neither endpoint leaks raw `colorGenotype` or genotype alleles to players.
 *
 * Real DB (`equoria_test`), real Express app, real foaling service, fail-loud cleanup.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';

const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-camReg-${tag}`;
const origin = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const foalIds = [];

let camarilloBreed;
let thoroughbredBreed;
let ownerUser;
let ownerToken;
let visitorToken;
let whiteFoal;
let nonWhiteFoal;
let thoroughbredHorse;

describe('Camarillo registration eligibility integration (Equoria-5n9gq, Q-DESK-753)', () => {
  beforeAll(async () => {
    camarilloBreed = await prisma.breed.findUnique({
      where: { name: 'Camarillo White Horse' },
      select: { id: true, name: true, breedGeneticProfile: true },
    });
    if (!camarilloBreed) {
      throw new Error('Camarillo White Horse breed missing from equoria_test');
    }

    thoroughbredBreed = await prisma.breed.findFirst({
      where: { name: 'Thoroughbred' },
      select: { id: true, name: true },
    });
    if (!thoroughbredBreed) {
      throw new Error('Thoroughbred breed missing from equoria_test');
    }

    const ownerCreated = await createTestUser({
      username: `${prefix}-owner`,
      email: `${prefix}-owner@example.com`,
    });
    ownerUser = ownerCreated.user;
    ownerToken = ownerCreated.token;

    const visitorCreated = await createTestUser({
      username: `${prefix}-visitor`,
      email: `${prefix}-visitor@example.com`,
    });
    visitorToken = visitorCreated.token;

    const parentGenotype = {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      Z_Silver: 'n/n',
      Ch_Champagne: 'n/n',
      G_Gray: 'g/g',
      Rn_Roan: 'rn/rn',
      W_DominantWhite: 'W4/w',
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
    const parentPhenotype = calculateBreedPhenotype(
      parentGenotype,
      camarilloBreed.breedGeneticProfile,
      seededRng(2026121401),
    );

    const sire = await createTestHorse({
      name: `${prefix}-Sire`,
      userId: ownerUser.id,
      sex: 'Stallion',
      age: 6,
      dateOfBirth: birthDateForAge(6),
      breed: { connect: { id: camarilloBreed.id } },
      colorGenotype: parentGenotype,
      phenotype: parentPhenotype,
    });

    const dam = await createTestHorse({
      name: `${prefix}-Dam`,
      userId: ownerUser.id,
      sex: 'Mare',
      age: 6,
      dateOfBirth: birthDateForAge(6),
      breed: { connect: { id: camarilloBreed.id } },
      colorGenotype: parentGenotype,
      phenotype: parentPhenotype,
    });

    thoroughbredHorse = await createTestHorse({
      name: `${prefix}-TB`,
      userId: ownerUser.id,
      sex: 'Mare',
      age: 5,
      dateOfBirth: birthDateForAge(5),
      breed: { connect: { id: thoroughbredBreed.id } },
      colorGeneticsTested: false,
    });

    cleanup.add(async () => {
      if (foalIds.length > 0) {
        await prisma.horse.deleteMany({ where: { id: { in: foalIds } } });
      }
      await cleanupTestData();
    });

    const rng = seededRng(20261214);
    for (let attempt = 0; attempt < 25 && (!whiteFoal || !nonWhiteFoal); attempt += 1) {
      await prisma.horse.update({
        where: { id: dam.id },
        data: {
          inFoalSinceDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
          pregnancySireId: sire.id,
          pendingFoalName: `Camarillo Foal ${attempt}`,
        },
      });

      const { foal } = await createFoalFromPregnancy({
        damId: dam.id,
        options: { rng },
      });
      foalIds.push(foal.id);

      const loaded = await prisma.horse.findUnique({
        where: { id: foal.id },
        include: { breed: { select: { id: true, name: true } } },
      });
      if (loaded.colorGenotype?.W_DominantWhite === 'W4/w' && !whiteFoal) {
        whiteFoal = loaded;
      } else if (loaded.colorGenotype?.W_DominantWhite === 'w/w' && !nonWhiteFoal) {
        nonWhiteFoal = loaded;
      }
    }

    if (!whiteFoal || !nonWhiteFoal) {
      throw new Error('Failed to generate both W4/w and w/w Camarillo foals from W4/w x W4/w');
    }
  }, 60000);

  afterAll(async () => {
    await cleanup.run();
  });

  it('preserves Camarillo breedId and true inherited coat on w/w foals from W4/w x W4/w', () => {
    expect(whiteFoal.breedId).toBe(camarilloBreed.id);
    expect(whiteFoal.phenotype.colorName).toBe('Dominant White');
    expect(whiteFoal.phenotype.isWhite).toBe(true);

    expect(nonWhiteFoal.breedId).toBe(camarilloBreed.id);
    expect(nonWhiteFoal.breed.name).toBe('Camarillo White Horse');
    expect(nonWhiteFoal.phenotype.isWhite).toBe(false);
    expect(nonWhiteFoal.phenotype.colorName).not.toBe('Dominant White');
    // Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise this change).
    // Old contract: Sealskin counted as a seal brown. New contract: the name is gone.
    expect(nonWhiteFoal.phenotype.colorName).toMatch(/Bay|Chestnut|Black|Seal Brown/);
  });

  it('surfaces breedRegistrationStatus on GET /api/v1/horses/:id without leaking colorGenotype', async () => {
    const [whiteRes, nonWhiteRes, tbRes] = await Promise.all([
      request(app)
        .get(`/api/v1/horses/${whiteFoal.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('Origin', origin),
      request(app)
        .get(`/api/v1/horses/${nonWhiteFoal.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('Origin', origin),
      request(app)
        .get(`/api/v1/horses/${thoroughbredHorse.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('Origin', origin),
    ]);

    expect(whiteRes.status).toBe(200);
    expect(whiteRes.body.data.breedId).toBe(camarilloBreed.id);
    expect(whiteRes.body.data.breed?.name).toBe('Camarillo White Horse');
    expect(whiteRes.body.data.breedRegistrationStatus).toBe('eligible');
    expect(whiteRes.body.data).not.toHaveProperty('colorGenotype');

    expect(nonWhiteRes.status).toBe(200);
    expect(nonWhiteRes.body.data.breedId).toBe(camarilloBreed.id);
    expect(nonWhiteRes.body.data.breed?.name).toBe('Camarillo White Horse');
    expect(nonWhiteRes.body.data.phenotype?.colorName).toBe(nonWhiteFoal.phenotype.colorName);
    expect(nonWhiteRes.body.data.breedRegistrationStatus).toBe('ineligible');
    expect(nonWhiteRes.body.data).not.toHaveProperty('colorGenotype');
    expect(JSON.stringify(nonWhiteRes.body.data)).not.toMatch(/W_DominantWhite|W4\/w|w\/w/);

    expect(tbRes.status).toBe(200);
    expect(tbRes.body.data.breedRegistrationStatus).toBeNull();
    expect(tbRes.body.data).not.toHaveProperty('colorGenotype');
  });

  it('surfaces breedRegistrationStatus on GET /api/v1/horses/:id/visit without leaking colorGenotype', async () => {
    const [whiteRes, nonWhiteRes, tbRes] = await Promise.all([
      request(app)
        .get(`/api/v1/horses/${whiteFoal.id}/visit`)
        .set('Authorization', `Bearer ${visitorToken}`)
        .set('Origin', origin),
      request(app)
        .get(`/api/v1/horses/${nonWhiteFoal.id}/visit`)
        .set('Authorization', `Bearer ${visitorToken}`)
        .set('Origin', origin),
      request(app)
        .get(`/api/v1/horses/${thoroughbredHorse.id}/visit`)
        .set('Authorization', `Bearer ${visitorToken}`)
        .set('Origin', origin),
    ]);

    expect(whiteRes.status).toBe(200);
    expect(whiteRes.body.data.breedId).toBe(camarilloBreed.id);
    expect(whiteRes.body.data.breed).toBe('Camarillo White Horse');
    expect(whiteRes.body.data.breedRegistrationStatus).toBe('eligible');
    expect(whiteRes.body.data).not.toHaveProperty('colorGenotype');

    expect(nonWhiteRes.status).toBe(200);
    expect(nonWhiteRes.body.data.breedId).toBe(camarilloBreed.id);
    expect(nonWhiteRes.body.data.breed).toBe('Camarillo White Horse');
    expect(nonWhiteRes.body.data.colorName).toBe(nonWhiteFoal.phenotype.colorName);
    expect(nonWhiteRes.body.data.breedRegistrationStatus).toBe('ineligible');
    expect(nonWhiteRes.body.data).not.toHaveProperty('colorGenotype');
    expect(JSON.stringify(nonWhiteRes.body.data)).not.toMatch(/W_DominantWhite|W4\/w|w\/w/);

    expect(tbRes.status).toBe(200);
    expect(tbRes.body.data.breedRegistrationStatus).toBeNull();
    expect(tbRes.body.data).not.toHaveProperty('colorGenotype');
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
