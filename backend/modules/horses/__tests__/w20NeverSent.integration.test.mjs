/**
 * An untested horse's W20 never leaves the server (Equoria-a5x2w review F1).
 *
 * Owner ruling 2026-12-07 (Q-DESK-534): W20 adds white, it does not make a
 * white horse, so a W20 horse looks like a marked horse of its own color.
 * Owner rulings q72/q274: the vet's Genetic Testing is the only way colour
 * genetics are revealed; q164: hide anything a player could use to find
 * loopholes. The horse page, the stable list and the training list send the
 * whole stored phenotype, so the phenotype must carry no W20 flag: an untested
 * W20 horse's response has the same phenotype keys as a horse without W20.
 * The vet's test still reports the KIT genotype.
 *
 * Real app, real database, real auth; phenotypes are built by the live
 * engine (calculatePhenotype + generateMarkings); fixtures are this file's own.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../../../app.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const fixturePrefix = 'TestFixture-w20NeverSent-a5x2w';

const wildType = {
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

/** Genotype and the phenotype the live engine stores for it. */
function liveColor(wPair, seed) {
  const colorGenotype = { ...wildType, W_DominantWhite: wPair };
  const base = calculatePhenotype(colorGenotype);
  const markings = generateMarkings(null, base.colorName, seededRng(seed), colorGenotype);
  return { colorGenotype, phenotype: { ...base, ...markings } };
}

let owner;
let token;
let plain;
let untestedW20;
let untestedW5W20;
let testedW20;

beforeAll(async () => {
  const tag = randomBytes(4).toString('hex');
  const created = await createTestUser({
    username: `${fixturePrefix}-${tag}`,
    email: `${fixturePrefix}-${tag}@example.com`,
  });
  owner = created.user;
  token = created.token;
  const horse = async (label, color, extra = {}) =>
    createTestHorse({ name: `${fixturePrefix}-${label}-${tag}`, userId: owner.id, ...color, ...extra });
  plain = await horse('plain', liveColor('w/w', 41));
  untestedW20 = await horse('carrierOne', liveColor('W20/w', 41));
  untestedW5W20 = await horse('carrierWhite', liveColor('W5/W20', 41));
  testedW20 = await horse('testedCarrier', liveColor('W20/w', 41), { colorGeneticsTested: true });
}, 120000);

afterAll(async () => {
  await cleanupTestData();
});

const get = path =>
  request(app).get(path).set('Authorization', `Bearer ${token}`).set('Origin', 'http://localhost:3000');

/** Nothing in a player-facing horse row names W20. */
function expectNoW20(row) {
  const text = JSON.stringify(row);
  expect(text).not.toMatch(/W20/);
  expect(text).not.toMatch(/whiteEnhancer/i);
  expect(row).not.toHaveProperty('colorGenotype');
}

/** The phenotype keys at every depth, so a genotype-only key shows up. */
function phenotypeShape(phenotype) {
  return Object.entries(phenotype)
    .flatMap(([key, value]) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.keys(value).map(inner => `${key}.${inner}`)
        : [key],
    )
    .sort();
}

describe('player-facing horse responses never reveal an untested horse W20', () => {
  it('the stored phenotype of a W20 horse has the shape of one without W20', () => {
    expect(phenotypeShape(untestedW20.phenotype)).toEqual(phenotypeShape(plain.phenotype));
    expect(phenotypeShape(untestedW5W20.phenotype)).toEqual(phenotypeShape(plain.phenotype));
  });

  it('GET /horses/:id', async () => {
    for (const horse of [untestedW20, untestedW5W20]) {
      const res = await get(`/api/v1/horses/${horse.id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(horse.id);
      expect(res.body.data.phenotype).toBeTruthy();
      expectNoW20(res.body.data);
      expect(phenotypeShape(res.body.data.phenotype)).toEqual(phenotypeShape(plain.phenotype));
    }
  });

  it('GET /horses (the stable list)', async () => {
    const res = await get(`/api/v1/horses?userId=${owner.id}&limit=200`);
    expect(res.status).toBe(200);
    for (const horse of [untestedW20, untestedW5W20]) {
      const row = res.body.data.find(h => h.id === horse.id);
      expect(row).toBeTruthy();
      expect(row.phenotype).toBeTruthy();
      expectNoW20(row);
    }
  });

  it('GET /training/trainable/:userId (the training list)', async () => {
    const res = await get(`/api/v1/training/trainable/${owner.id}`);
    expect(res.status).toBe(200);
    for (const horse of [untestedW20, untestedW5W20]) {
      const row = res.body.data.find(h => h.id === horse.id);
      expect(row).toBeTruthy();
      expect(row.phenotype).toBeTruthy();
      expectNoW20(row);
    }
  });

  it('GET /horses/:id/genetics withholds the genotype of an untested horse', async () => {
    const res = await get(`/api/v1/horses/${untestedW20.id}/genetics`);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGeneticsTested).toBe(false);
    expectNoW20(res.body.data);
  });

  it('the vet-tested horse still shows its W20 through GET /horses/:id/genetics', async () => {
    const res = await get(`/api/v1/horses/${testedW20.id}/genetics`);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGeneticsTested).toBe(true);
    expect(res.body.data.colorGenotype.W_DominantWhite).toBe('W20/w');
  });
});
