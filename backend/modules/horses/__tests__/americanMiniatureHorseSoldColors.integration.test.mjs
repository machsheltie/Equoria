/**
 * New American Miniature Horses can come in every color a foal of the breed can have (Equoria-qjrqr).
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors): "There should be zero breeds where the horses only come in
 * those colors as born foals", because all foundation stock comes from the store. The fifteen colors she named need two
 * Creams. Fewspot Leopard and Snowcap need two copies of the leopard gene and fall under the same rule.
 *
 * Each color is made through the three real ways a new horse comes into the game: the creation service, the Horse Trader
 * and the starter step. Real app, real database, no mocks of Equoria code. Some of these colors need several rare genes
 * at once, so waiting for one by chance would take millions of horses. Instead Math.random gives the draw that picks
 * each gene from the breed's real weights: a gene without a weight can not be picked, whatever is drawn.
 *
 * Where in a request the genes are drawn is found, not assumed: one plain request is recorded, and the place is where the
 * real generator, fed the recorded draws, gives the horse's own genes.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { coreLoci, generateGenotype } from '../services/genotypeGenerationService.mjs';
import { allelePairKey } from '../services/allelePairRules.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const breedName = 'American Miniature Horse';
const origin = 'http://localhost:3000';

const plainGenes = {
  E_Extension: 'E/E',
  A_Agouti: 'A/A',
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
const twoCreams = { Cr_Cream: 'Cr/Cr' };
const chestnut = { E_Extension: 'e/e' };
const sealBrown = { A_Agouti: 'At/At' };
const black = { A_Agouti: 'a/a' };
const wildBay = { A_Agouti: 'A+/A' };
const dun = { D_Dun: 'D/nd2' };
const silver = { Z_Silver: 'Z/n' };
const champagne = { Ch_Champagne: 'Ch/n' };
const roan = { Rn_Roan: 'Rn/rn' };
const twoLeopards = { LP_LeopardComplex: 'LP/LP' };

/** Every color, with the genes that make it. */
const colors = [
  ['Cremello', { ...twoCreams, ...chestnut }],
  ['Perlino', twoCreams],
  ['Seal Perlino', { ...twoCreams, ...sealBrown }],
  ['Smoky Cream', { ...twoCreams, ...black }],
  ['Wild Perlino', { ...twoCreams, ...wildBay }],
  ['Cremello Dun', { ...twoCreams, ...chestnut, ...dun }],
  ['Perlino Dun', { ...twoCreams, ...dun }],
  ['Smoky Cream Dun', { ...twoCreams, ...black, ...dun }],
  ['Perlino Roan', { ...twoCreams, ...roan }],
  ['Silver Perlino', { ...twoCreams, ...silver }],
  ['Silver Smoky Cream', { ...twoCreams, ...black, ...silver }],
  ['Ivory Champagne', { ...twoCreams, ...champagne }],
  ['Ivory Dun Champagne', { ...twoCreams, ...champagne, ...dun }],
  ['Silver Ivory Champagne', { ...twoCreams, ...champagne, ...silver }],
  ['Silver Ivory Dun Champagne', { ...twoCreams, ...champagne, ...silver, ...dun }],
  ['Fewspot Leopard', { ...twoLeopards, PATN1_Pattern1: 'PATN1/patn1' }],
  ['Snowcap', twoLeopards],
];

const tag = randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const userIds = [];
let breed;
let buyer;
let starterOwner;
let starterId;

/** A draw in the middle of the pair's share, in the order the generator adds the weights up. */
function drawFor(locus, pair) {
  let below = 0;
  for (const [candidate, weight] of Object.entries(breed.breedGeneticProfile.alleleWeights[locus])) {
    if (weight > 0 && allelePairKey(candidate) === allelePairKey(pair)) {
      return below + weight / 2;
    }
    below += weight;
  }
  throw new Error(`no new horse can have ${locus} ${pair}`);
}

/** Gives the values one by one, then the draws of `after`. */
function listedRng(values, after) {
  let next = 0;
  return () => (next < values.length ? values[next++] : after());
}

const spyOnRandom = source => jest.spyOn(Math, 'random').mockImplementation(source);

/** The new horse of one way in, made with this source of random numbers. */
async function madeWith(way, source) {
  const make = await way.prepare();
  const spy = spyOnRandom(source);
  let id;
  try {
    id = await make();
  } finally {
    spy.mockRestore();
  }
  const horse = await prisma.horse.findUniqueOrThrow({
    where: { id },
    select: { breedId: true, colorGenotype: true, phenotype: true },
  });
  await way.clear(id);
  return horse;
}

/** Where in these draws the real generator gives the horse's own genes. */
function placesOfGenes(draws, horse) {
  const stored = JSON.stringify(coreLoci.map(locus => horse.colorGenotype[locus]));
  return draws
    .map((_, i) => i)
    .filter(i => {
      const window = listedRng(draws.slice(i, i + coreLoci.length), () => 0);
      const genes = generateGenotype(breed.breedGeneticProfile, window);
      return JSON.stringify(coreLoci.map(locus => genes[locus])) === stored;
    });
}

/**
 * The draws a request makes before it draws the genes. A horse with ordinary genes can fit other draws of the request by
 * chance. The real place always fits, so a request with one place that fits shows the real one: try seeds until then.
 */
async function drawsBeforeGenes(way) {
  for (let seed = 20301301; seed < 20301331; seed++) {
    const source = seededRng(seed);
    const draws = [];
    const horse = await madeWith(way, () => {
      draws.push(source());
      return draws.at(-1);
    });
    const places = placesOfGenes(draws, horse);
    expect(places).not.toEqual([]);
    if (places.length === 1) {
      return draws.slice(0, places[0]);
    }
  }
  throw new Error('no request showed one place where its genes are drawn');
}

async function signedIn(user) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  return (path, body) =>
    request(app)
      .post(path)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
}

const removeHorse = id => prisma.horse.delete({ where: { id } });

/** `prepare` does everything that is not the request; `clear` puts the player back, so every request draws alike. */
const ways = {
  'the creation service': {
    prepare: async () => async () => {
      const { status, body } = await createHorseFromRequest(
        { name: `Mini ${tag}`, breedId: breed.id, age: 3, sex: 'Mare' },
        buyer.id,
      );
      expect([status, body.message]).toEqual([201, body.message]);
      return body.data.id;
    },
    clear: removeHorse,
  },
  'the Horse Trader': {
    prepare: async () => {
      const post = await signedIn(buyer);
      return async () => {
        const res = await post('/api/v1/marketplace/store/buy', { breedId: breed.id, sex: 'Mare' });
        expect([res.status, res.body.message]).toEqual([201, res.body.message]);
        return res.body.data.horse.id;
      };
    },
    clear: removeHorse,
  },
  'the starter step': {
    prepare: async () => {
      const post = await signedIn(starterOwner);
      return async () => {
        const res = await post('/api/v1/auth/advance-onboarding', {
          horseName: `Mini ${tag}`,
          breedId: breed.id,
          gender: 'Mare',
        });
        expect([res.status, res.body.message]).toEqual([200, res.body.message]);
        return starterId;
      };
    },
    clear: () =>
      prisma.user.update({
        where: { id: starterOwner.id },
        data: { settings: { completedOnboarding: false, onboardingStep: 0 } },
      }),
  },
};

async function newUser(label, settings) {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `mini-${label}-${tag}@test.invalid`,
      username: `mini${label}${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Mini',
      lastName: 'Sold',
      money: 10000000,
      settings,
    },
  });
  userIds.push(user.id);
  return user;
}

beforeAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  breed = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
  buyer = await newUser('buyer', {});
  starterOwner = await newUser('starter', { completedOnboarding: false, onboardingStep: 0 });
  const starter = await createHorse({
    name: `Starter ${tag}`,
    age: 3,
    dateOfBirth: birthDateForAge(3),
    sex: 'Mare',
    breedId: breed.id,
    userId: starterOwner.id,
  });
  starterId = starter.id;
}, 60000);

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(() => cleanup.run(), 60000);

describe('every color of the American Miniature Horse is sold (Equoria-qjrqr)', () => {
  it('the database row is the seed file', () => {
    expect(breed.breedGeneticProfile).toEqual(readBreed(breedName).profile);
  });

  it.each(Object.keys(ways))(
    '%s gives a horse in each of the fifteen colors, a Fewspot Leopard and a Snowcap',
    async wayName => {
      const way = ways[wayName];
      const profile = breed.breedGeneticProfile;
      const before = await drawsBeforeGenes(way);
      const missing = [];
      for (const [colorName, wantedGenes] of colors) {
        const genes = { ...plainGenes, ...wantedGenes };
        let draws;
        try {
          draws = coreLoci.map(locus => drawFor(locus, genes[locus]));
        } catch (error) {
          missing.push([colorName, error.message]);
          continue;
        }
        // The name of a leopard is drawn too, right after its genes: take a seed that names this one.
        const drawn = generateGenotype(
          profile,
          listedRng(draws, () => 0),
        );
        const isNamed = seed => calculateBreedPhenotype(drawn, profile, seededRng(seed)).colorName === colorName;
        const seed = Array.from({ length: 200 }, (_, i) => 20301400 + i).find(isNamed);
        const horse = await madeWith(way, listedRng([...before, ...draws], seededRng(seed ?? 0)));
        expect(horse.breedId).toBe(breed.id);
        if (horse.phenotype.colorName !== colorName) {
          missing.push([colorName, horse.phenotype.colorName]);
        }
      }
      expect(missing).toEqual([]);
    },
    240000,
  );
});
