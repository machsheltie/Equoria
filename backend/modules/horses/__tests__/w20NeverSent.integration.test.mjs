/**
 * An untested horse's W20 never leaves the server (Equoria-a5x2w review F1).
 *
 * Owner ruling 2026-12-07 (Q-DESK-534): W20 adds white, it does not make a
 * white horse, so a W20 horse looks like a marked horse of its own color.
 * Owner rulings q72/q274: the vet's Genetic Testing is the only way colour
 * genetics are revealed; q164: hide anything a player could use to find
 * loopholes. The horse page, the stable list and the training list send the
 * whole stored phenotype, so the phenotype must carry no W20 flag: an untested
 * W20 horse's response has the same keys, at every depth, as a horse without
 * W20, and every value the horse page does not draw is the same for w/w,
 * W20/w and W20/W20 (review 2 F1: a body-white flag, true only for W20/W20 and
 * never drawn, told a player the genotype). Owner Q-DESK-534 A (2026-12-08) and
 * the Codex review of 352b6e560: W20/W20 shows a sabino-like body white, which
 * the horse page now draws, so it is a seen value; every horse has its key. The
 * vet's test still reports the KIT genotype.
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
let untestedW20W20;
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
  untestedW20W20 = await horse('carrierTwo', liveColor('W20/W20', 41));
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

/** Every key path of a whole response row, at any depth (array items as []). */
function keyPaths(value, prefix = '') {
  if (Array.isArray(value)) {
    return [...new Set(value.flatMap(item => keyPaths(item, `${prefix}[]`)))].sort();
  }
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .flatMap(([key, inner]) => {
        const path = prefix ? `${prefix}.${key}` : key;
        return [path, ...keyPaths(inner, path)];
      })
      .sort();
  }
  return [];
}

/**
 * The advanced markings the horse page draws
 * (frontend/src/pages/horse-detail/normalizeHorseDetail.ts advancedMarkingsFrom),
 * which are also the only ones every horse made by the engine has.
 */
const drawnAdvancedMarkings = ['bloodyShoulderPresent', 'bodyWhitePresent', 'frostPresent', 'snowflakePresent'];

/** Phenotype parts the horse page draws (name, shade, face, legs, advanced markings, modifiers). */
const drawnPhenotypeKeys = ['advancedMarkings', 'colorName', 'faceMarking', 'legMarkings', 'modifiers', 'shade'];

/** What a player gets in the phenotype but cannot see on the horse. */
function unseenPhenotype(phenotype) {
  const unseen = Object.fromEntries(Object.entries(phenotype).filter(([key]) => !drawnPhenotypeKeys.includes(key)));
  const advanced = phenotype.advancedMarkings ?? {};
  unseen.advancedMarkings = Object.fromEntries(
    Object.entries(advanced).filter(([key]) => !drawnAdvancedMarkings.includes(key)),
  );
  return unseen;
}

/** A w/w, a W20/w and a W20/W20 horse look alike in everything a player cannot see. */
function expectSameUnseen(rows) {
  const [plainRow, ...w20Rows] = rows;
  expect(Object.keys(plainRow.phenotype.advancedMarkings).sort()).toEqual(drawnAdvancedMarkings);
  for (const row of w20Rows) {
    expect(keyPaths(row)).toEqual(keyPaths(plainRow));
    expect(Object.keys(row.phenotype.advancedMarkings).sort()).toEqual(drawnAdvancedMarkings);
    expect(unseenPhenotype(row.phenotype)).toEqual(unseenPhenotype(plainRow.phenotype));
  }
}

describe('player-facing horse responses never reveal an untested horse W20', () => {
  it('the stored phenotype of a W20 horse has the shape of one without W20', () => {
    expect(phenotypeShape(untestedW20.phenotype)).toEqual(phenotypeShape(plain.phenotype));
    expect(phenotypeShape(untestedW20W20.phenotype)).toEqual(phenotypeShape(plain.phenotype));
    expect(phenotypeShape(untestedW5W20.phenotype)).toEqual(phenotypeShape(plain.phenotype));
    expectSameUnseen([plain, untestedW20, untestedW20W20]);
  });

  it('GET /horses/:id', async () => {
    const rows = [];
    for (const horse of [plain, untestedW20, untestedW20W20, untestedW5W20]) {
      const res = await get(`/api/v1/horses/${horse.id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(horse.id);
      expect(res.body.data.phenotype).toBeTruthy();
      expectNoW20(res.body.data);
      // Old contract: the answer's phenotype had the keys of the plain horse's
      // stored row. Owner rulings q72, q274 and 2026-10-29 (genetics are revealed
      // only by the vet's test; Equoria-k02ad): the answer is the named appearance
      // fields, so it must have exactly those, and the keys of the plain horse's answer.
      expect(Object.keys(res.body.data.phenotype).sort()).toEqual(drawnPhenotypeKeys);
      expect(phenotypeShape(res.body.data.phenotype)).toEqual(phenotypeShape((rows[0] ?? res.body.data).phenotype));
      rows.push(res.body.data);
    }
    // The whole row: same keys at every depth, and the same unseen values.
    expectSameUnseen(rows.slice(0, 3));
    expect(keyPaths(rows[3])).toEqual(keyPaths(rows[0]));
  });

  it('GET /horses (the stable list)', async () => {
    const res = await get(`/api/v1/horses?userId=${owner.id}&limit=200`);
    expect(res.status).toBe(200);
    const rows = [];
    for (const horse of [plain, untestedW20, untestedW20W20, untestedW5W20]) {
      const row = res.body.data.find(h => h.id === horse.id);
      expect(row).toBeTruthy();
      expect(row.phenotype).toBeTruthy();
      expectNoW20(row);
      rows.push(row);
    }
    expectSameUnseen(rows.slice(0, 3));
    expect(keyPaths(rows[3])).toEqual(keyPaths(rows[0]));
  });

  it('GET /training/trainable/:userId (the training list)', async () => {
    const res = await get(`/api/v1/training/trainable/${owner.id}`);
    expect(res.status).toBe(200);
    const rows = [];
    for (const horse of [plain, untestedW20, untestedW20W20, untestedW5W20]) {
      const row = res.body.data.find(h => h.id === horse.id);
      expect(row).toBeTruthy();
      expect(row.phenotype).toBeTruthy();
      expectNoW20(row);
      rows.push(row);
    }
    expectSameUnseen(rows.slice(0, 3));
    expect(keyPaths(rows[3])).toEqual(keyPaths(rows[0]));
  });

  it('GET /horses/:id shows the W20/W20 horse its body white, and no other horse any (Q-DESK-534 A)', async () => {
    const shown = [];
    for (const horse of [plain, untestedW20, untestedW20W20, untestedW5W20]) {
      const res = await get(`/api/v1/horses/${horse.id}`);
      expect(res.status).toBe(200);
      shown.push(res.body.data.phenotype.advancedMarkings.bodyWhitePresent);
    }
    expect(shown).toEqual([false, false, true, false]);
    // Its own color stays: W20/W20 is named like the plain horse.
    expect(untestedW20W20.phenotype.colorName).toBe(plain.phenotype.colorName);
  });

  it('GET /horses/:id/genetics withholds the genotype of an untested horse', async () => {
    const rows = [];
    for (const horse of [plain, untestedW20, untestedW20W20]) {
      const res = await get(`/api/v1/horses/${horse.id}/genetics`);
      expect(res.status).toBe(200);
      expect(res.body.data.colorGeneticsTested).toBe(false);
      expectNoW20(res.body.data);
      rows.push(res.body.data);
    }
    expect(keyPaths(rows[1])).toEqual(keyPaths(rows[0]));
    expect(keyPaths(rows[2])).toEqual(keyPaths(rows[0]));
  });

  it('the vet-tested horse still shows its W20 through GET /horses/:id/genetics', async () => {
    const res = await get(`/api/v1/horses/${testedW20.id}/genetics`);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGeneticsTested).toBe(true);
    expect(res.body.data.colorGenotype.W_DominantWhite).toBe('W20/w');
  });
});
// throwaway: run by name for Equoria-lvdh1
