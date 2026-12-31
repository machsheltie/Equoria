/**
 * A horse answer sends only what can be seen of its coat (Equoria-k02ad).
 *
 * Owner rulings q72/q274 (2026-10-26, 2026-10-29): the vet's Genetic Testing is
 * the only way colour genetics are revealed. q294: the game admin sees them all;
 * a moderator is a player. The stored `phenotype` keeps every key the engine
 * writes (foaling and marking inheritance read them); a player's answer carries
 * the six that name or draw the horse, whichever route sends the row.
 *
 * Real app, real database, real auth; phenotypes are built by the live engine
 * (calculatePhenotype + generateMarkings); fixtures are this file's own.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { URLSearchParams } from 'node:url';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { withoutHiddenGenotype } from '../services/publicGenotypeView.mjs';

const fixturePrefix = 'TestFixture-hiddenPatternGenes-k02ad';
const origin = 'http://localhost:3000';

const visibleKeys = ['advancedMarkings', 'colorName', 'faceMarking', 'legMarkings', 'modifiers', 'shade'];
const hiddenKeys = [
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isAppaloosa',
  'isRoan',
  'isGrey',
  'isWhite',
  'isBrindle',
  'isFemaleOnly',
];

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

/** The coats, the flags each stores as true, and the genes behind them. */
const coats = {
  bayPatterned: {
    genes: { TO_Tobiano: 'TO/to', O_FrameOvero: 'O/n', SB1_Sabino1: 'SB1/n', SW_SplashWhite: 'SW1/n' },
    flags: ['hasTobiano', 'hasFrameOvero', 'hasSabino', 'hasSplash'],
  },
  greyLeopard: {
    genes: { G_Gray: 'G/g', LP_LeopardComplex: 'LP/lp' },
    flags: ['isGrey', 'isAppaloosa'],
  },
  champagneRoan: { genes: { Ch_Champagne: 'Ch/n', Rn_Roan: 'Rn/rn' }, flags: ['isRoan'] },
  brindleGreyLeopard: {
    genes: { G_Gray: 'G/g', LP_LeopardComplex: 'LP/lp', BR1_Brindle1: 'BR1/n' },
    flags: ['isGrey', 'isAppaloosa', 'isBrindle', 'isFemaleOnly'],
  },
  bodyWhite: { genes: { W_DominantWhite: 'W20/W20' }, flags: [] },
  dominantWhite: { genes: { W_DominantWhite: 'W5/w' }, flags: ['isWhite'] },
  // The mild white genes (Equoria-lvdh1): two copies, whose white always shows.
  mildWhite: { genes: { W_DominantWhite: 'W34/W35' }, flags: [] },
};

/** Genotype and the phenotype the live engine stores for it. */
function liveColor(genes, seed = 41) {
  const colorGenotype = { ...wildType, ...genes };
  const base = calculatePhenotype(colorGenotype);
  const markings = generateMarkings(null, base.colorName, seededRng(seed), colorGenotype);
  return { colorGenotype, phenotype: { ...base, ...markings } };
}

/** Every key of a body, at any depth. */
function allKeys(value, found = new Set()) {
  if (Array.isArray(value)) {
    value.forEach(item => allKeys(item, found));
  } else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      found.add(key);
      allKeys(inner, found);
    }
  }
  return found;
}

const sentHiddenKeys = body => {
  const keys = allKeys(body);
  return [...hiddenKeys, 'mildWhiteShows'].filter(key => keys.has(key));
};

const visiblePartOf = phenotype => Object.fromEntries(visibleKeys.map(key => [key, phenotype[key]]));

const fedInventory = {
  inventory: [{ id: 'feed-elite', itemId: 'elite', category: 'feed', name: 'Elite Feed', quantity: 20 }],
};

let owner;
let token;
let moderatorToken;
let adminToken;
let otherToken;
const untested = {};
const storedBefore = {};
let tested;
let uncoloured;
let retired;
let moderatorHorse;
let adminHorse;

const get = (path, as = token) => request(app).get(path).set('Authorization', `Bearer ${as}`).set('Origin', origin);

async function post(path, body = {}) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

beforeAll(async () => {
  const tag = randomBytes(4).toString('hex');
  const person = (label, extra = {}) =>
    createTestUser({
      username: `${fixturePrefix}-${label}-${tag}`,
      email: `${fixturePrefix}-${label}-${tag}@example.com`,
      ...extra,
    });
  const created = await person('owner', { money: 50000, settings: fedInventory });
  owner = created.user;
  token = created.token;
  otherToken = (await person('other')).token;
  const moderator = (await person('moderator', { role: 'moderator' })).user;
  moderatorToken = generateTestToken({ id: moderator.id, role: 'moderator' });
  const admin = (await person('admin', { role: 'admin' })).user;
  adminToken = generateTestToken({ id: admin.id, role: 'admin' });

  const horse = (label, genes, extra = {}) =>
    createTestHorse({
      name: `${fixturePrefix}-${label}-${tag}`,
      userId: owner.id,
      equippedFeedType: 'elite',
      ...liveColor(genes),
      ...extra,
    });
  for (const [label, { genes }] of Object.entries(coats)) {
    untested[label] = await horse(label, genes, { imageUrl: `/images/breeds/fixture/${label}.png` });
    storedBefore[label] = await prisma.horse.findUnique({
      where: { id: untested[label].id },
      select: { phenotype: true, colorGenotype: true, imageUrl: true },
    });
  }
  const { genes } = coats.bayPatterned;
  tested = await horse('tested', genes, { colorGeneticsTested: true });
  retired = await horse('retired', genes, { age: 25 });
  uncoloured = await horse('uncoloured', genes, { phenotype: null });
  moderatorHorse = await horse('moderatorHorse', genes, { userId: moderator.id });
  adminHorse = await horse('adminHorse', genes, { userId: admin.id });
}, 120000);

afterAll(async () => {
  await cleanupTestData();
}, 60000);

/** The row's phenotype is the stored one's six visible keys, and nothing hidden is in the answer. */
function expectSeenOnly(row, label, body) {
  expect(row).toBeTruthy();
  expect(Object.keys(row.phenotype).sort()).toEqual(visibleKeys);
  expect(row.phenotype).toEqual(visiblePartOf(storedBefore[label].phenotype));
  expect(sentHiddenKeys(body)).toEqual([]);
  expect(row).not.toHaveProperty('colorGenotype');
  expect(JSON.stringify(body)).not.toMatch(/\bW3[45]\b/);
}

describe('fixtures', () => {
  it.each(Object.entries(coats))('%s stores its flags as the engine writes them', (label, { flags }) => {
    const { phenotype } = storedBefore[label];
    expect(hiddenKeys.filter(key => phenotype[key] === true).sort()).toEqual([...flags].sort());
    expect(hiddenKeys.filter(key => !Object.hasOwn(phenotype, key))).toEqual([]);
    expect(phenotype.mildWhiteShows).toBe(label === 'mildWhite' ? true : undefined);
  });
});

describe('an untested horse is sent as it looks', () => {
  it('GET /horses', async () => {
    const res = await get(`/api/v1/horses?userId=${owner.id}&limit=200`);
    expect(res.status).toBe(200);
    for (const label of Object.keys(coats)) {
      const row = res.body.data.find(h => h.id === untested[label].id);
      expectSeenOnly(row, label, res.body);
      expect(row.imageUrl).toBe(storedBefore[label].imageUrl);
    }
  });

  it.each(Object.keys(coats))('GET /horses/:id (%s)', async label => {
    const res = await get(`/api/v1/horses/${untested[label].id}`);
    expect(res.status).toBe(200);
    expectSeenOnly(res.body.data, label, res.body);
    expect(res.body.data.imageUrl).toBe(storedBefore[label].imageUrl);
  });

  it.each(Object.keys(coats))('POST /horses/:id/feed (%s)', async label => {
    const res = await post(`/api/v1/horses/${untested[label].id}/feed`);
    expect(res.status).toBe(200);
    expect(res.body.data.skipped).toBeUndefined();
    expectSeenOnly(res.body.data.horse, label, res.body);
  });

  it('POST /horses/:id/feed (the retired answer)', async () => {
    const res = await post(`/api/v1/horses/${retired.id}/feed`);
    expect(res.status).toBe(200);
    expect(res.body.data.skipped).toBe('retired');
    expectSeenOnly(res.body.data.horse, 'bayPatterned', res.body);
  });

  it('GET /training/trainable/:userId', async () => {
    const res = await get(`/api/v1/training/trainable/${owner.id}`);
    expect(res.status).toBe(200);
    for (const label of Object.keys(coats)) {
      expectSeenOnly(
        res.body.data.find(h => h.id === untested[label].id),
        label,
        res.body,
      );
    }
  });

  it('POST /marketplace/store/buy', async () => {
    const breed = await prisma.breed.findUnique({ where: { name: 'Morgan' }, select: { id: true } });
    expect(breed).toBeTruthy();
    const res = await post('/api/v1/marketplace/store/buy', { breedId: breed.id, sex: 'Mare' });
    expect(res.status).toBe(201);
    const { horse } = res.body.data;
    const stored = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { phenotype: true, imageUrl: true },
    });
    expect(hiddenKeys.filter(key => !Object.hasOwn(stored.phenotype, key))).toEqual([]);
    expect(Object.keys(horse.phenotype).sort()).toEqual(visibleKeys);
    expect(horse.phenotype).toEqual(visiblePartOf(stored.phenotype));
    expect(horse.imageUrl).toBe(stored.imageUrl);
    expect(sentHiddenKeys(res.body)).toEqual([]);
  });

  it('leaves every stored row as it was', async () => {
    for (const label of Object.keys(coats)) {
      const after = await prisma.horse.findUnique({
        where: { id: untested[label].id },
        select: { phenotype: true, colorGenotype: true, imageUrl: true },
      });
      expect(after).toEqual(storedBefore[label]);
    }
  });
});

describe('who sees what', () => {
  it.each([
    ['GET /horses/:id', id => `/api/v1/horses/${id}`],
    ['GET /horses/:id/genetics', id => `/api/v1/horses/${id}/genetics`],
  ])("a tested horse's owner gets the whole genotype and the visible coat on %s", async (_label, path) => {
    const res = await get(path(tested.id));
    expect(res.status).toBe(200);
    expect(res.body.data.colorGeneticsTested).toBe(true);
    expect(res.body.data.colorGenotype).toEqual(tested.colorGenotype);
    expect(res.body.data.phenotype).toEqual(visiblePartOf(tested.phenotype));
    expect(sentHiddenKeys(res.body)).toEqual([]);
  });

  it("a moderator's own untested horse is sent like any player's (q294)", async () => {
    const res = await get(`/api/v1/horses/${moderatorHorse.id}`, moderatorToken);
    expect(res.status).toBe(200);
    expectSeenOnly(res.body.data, 'bayPatterned', res.body);
  });

  it('the game admin still gets every stored key (q294)', async () => {
    const res = await get(`/api/v1/horses/${adminHorse.id}`, adminToken);
    expect(res.status).toBe(200);
    expect(res.body.data.phenotype).toEqual(adminHorse.phenotype);
    expect(res.body.data.colorGenotype).toEqual(adminHorse.colorGenotype);
  });

  it('a horse with no recorded coat is still sent as null', async () => {
    const res = await get(`/api/v1/horses/${uncoloured.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('phenotype', null);
  });

  it.each([
    ['untested', () => untested.bayPatterned],
    ['tested', () => tested],
  ])("another player sees only an %s horse's visit answer", async (_label, horseOf) => {
    const horse = horseOf();
    const refused = await get(`/api/v1/horses/${horse.id}`, otherToken);
    expect(refused.status).toBe(404);
    const visit = await get(`/api/v1/horses/${horse.id}/visit`, otherToken);
    expect(visit.status).toBe(200);
    expect(sentHiddenKeys(visit.body)).toEqual([]);
    expect([...allKeys(visit.body)]).not.toContain('colorGenotype');
    expect(visit.body.data).toMatchObject({
      colorName: horse.phenotype.colorName,
      shade: horse.phenotype.shade,
      faceMarking: horse.phenotype.faceMarking,
      legMarkings: horse.phenotype.legMarkings,
    });
  });
});

/**
 * A leopard family's lean toward much or little white is stored inside the coat, also of a horse whose grey hides the
 * pattern (Equoria-yew2m, the approved LP dosage plan, R2 and V1). It is for the horse's foals; no player is told.
 */
describe("a leopard family's record is never sent", () => {
  const record = { version: 1, familyWhite: 0.4 };
  const made = {};

  beforeAll(async () => {
    const tag = randomBytes(4).toString('hex');
    const { colorGenotype, phenotype } = liveColor(coats.greyLeopard.genes);
    for (const [label, extra] of Object.entries({
      own: { equippedFeedType: 'elite' },
      sold: { forSale: true, salePrice: 100 },
      vetted: { colorGeneticsTested: true },
    })) {
      made[label] = await createTestHorse({
        name: `${fixturePrefix}-record-${label}-${tag}`,
        userId: owner.id,
        colorGenotype,
        phenotype: { ...phenotype, leopardFamily: record },
        ...extra,
      });
    }
  }, 60000);

  const page = label => `/api/v1/horses/${made[label].id}`;
  const list = () => `/api/v1/horses?userId=${owner.id}&limit=200`;
  const market = () => `/api/v1/marketplace/search?${new URLSearchParams({ name: made.sold.name, forSale: 'true' })}`;

  it.each([
    ['her owner on the page', () => get(page('own'))],
    ['her owner after feeding', () => post(`${page('own')}/feed`)],
    ['her owner in the list', () => get(list())],
    ['her owner after the vet’s test', () => get(page('vetted'))],
    ['another player on a visit', () => get(`${page('own')}/visit`, otherToken)],
    ['another player who visits a tested one', () => get(`${page('vetted')}/visit`, otherToken)],
    ['another player at the Marketplace', () => get(market(), otherToken)],
  ])('to %s', async (_who, answer) => {
    const res = await answer();
    expect(res.status).toBe(200);
    // Her color is there, so the answer is about her.
    expect(JSON.stringify(res.body)).toContain(made.own.phenotype.colorName);
    const keys = [...allKeys(res.body)];
    expect(keys).not.toContain('leopardFamily');
    expect(keys).not.toContain('familyWhite');
  });

  it('though a tested owner still sees the genes, and the stored record stays as it was', async () => {
    const res = await get(page('vetted'));
    expect(res.body.data.colorGenotype).toEqual(made.vetted.colorGenotype);
    for (const { id } of Object.values(made)) {
      const { phenotype } = await prisma.horse.findUnique({ where: { id }, select: { phenotype: true } });
      expect(phenotype.leopardFamily).toEqual(record);
    }
  });
});

/**
 * Owner ruling Q-DESK-1088 A (2026-12-23, Equoria-mxjkz): the horse page adds a white
 * pattern to the color name when it shows on the coat; a carried but unseen one stays a
 * vet secret. `whitePattern` is that word, in the three answers the page reads.
 */
describe('whitePattern names only what shows', () => {
  const sabinoGenes = { SB1_Sabino1: 'SB1/n' };
  const frameGenes = { O_FrameOvero: 'O/n' };
  const splashGenes = { SW_SplashWhite: 'SW1/n' };
  const tobianoGenes = { TO_Tobiano: 'TO/to' };
  const mildGenes = allele => ({ W_DominantWhite: `${allele}/w` });
  /** Two horses alike in everything but one gene that cannot be seen. */
  const twins = [
    { silent: 'frame', face: 'star', base: {}, extra: frameGenes, words: null },
    { silent: 'frame', face: 'blaze', base: {}, extra: frameGenes, words: null },
    { silent: 'one splash gene', face: 'blaze', base: {}, extra: splashGenes, words: null },
    { silent: 'frame', face: 'blaze', base: tobianoGenes, extra: frameGenes, words: 'Tobiano' },
    { silent: 'one splash gene', face: 'blaze', base: tobianoGenes, extra: splashGenes, words: 'Tobiano' },
    { silent: 'W34', face: 'strip', base: {}, extra: mildGenes('W34'), words: null },
    { silent: 'W35', face: 'strip', base: {}, extra: mildGenes('W35'), words: null },
  ];
  const made = {};
  let search;

  /**
   * A coat with these genes and their flags, and with everything that can be seen taken
   * from the coat of `base` alone.
   */
  const lookingLike = (base, genes, faceMarking) => {
    const seen = liveColor(base).phenotype;
    const { colorGenotype, phenotype } = liveColor({ ...base, ...genes });
    const flags = Object.fromEntries(hiddenKeys.map(key => [key, phenotype[key]]));
    // A mild white gene that does not show is saved as that answer.
    const quiet = Object.hasOwn(phenotype, 'mildWhiteShows') ? { mildWhiteShows: false } : {};
    return { colorGenotype, phenotype: { ...seen, ...flags, ...quiet, faceMarking } };
  };

  beforeAll(async () => {
    const tag = randomBytes(4).toString('hex');
    search = `${fixturePrefix}-seen-${tag}`;
    const horse = (label, coat, extra = {}) =>
      createTestHorse({ name: `${search}-${label}`, userId: owner.id, temperament: 'Calm', ...coat, ...extra });
    const sabinoCoat = liveColor(sabinoGenes);
    made.sabino = await horse('sabino', sabinoCoat, { forSale: true, salePrice: 900 });
    made.sabinoTested = await horse('sabinoTested', sabinoCoat, { colorGeneticsTested: true });
    made.sabinoAdmin = await horse('sabinoAdmin', sabinoCoat, { userId: adminHorse.userId });
    const carrierCoat = lookingLike({}, frameGenes, 'blaze');
    made.carrierTested = await horse('carrierTested', carrierCoat, { colorGeneticsTested: true });
    made.carrierAdmin = await horse('carrierAdmin', carrierCoat, { userId: adminHorse.userId });
    // Foals, so that each twin and the sabino are also read as an ancestor.
    const foalOf = (label, dam) => horse(label, lookingLike({}, {}, 'star'), { dam: { connect: { id: dam.id } } });
    made.sabinoFoal = await foalOf('sabinoFoal', made.sabino);
    for (const [n, { face, base, extra }] of twins.entries()) {
      const carrier = await horse(`carrier${n}`, lookingLike(base, extra, face));
      const plain = await horse(`plain${n}`, lookingLike(base, {}, face));
      made[`carrier${n}`] = carrier;
      made[`plain${n}`] = plain;
      made[`carrier${n}Foal`] = await foalOf(`carrier${n}Foal`, carrier);
      made[`plain${n}Foal`] = await foalOf(`plain${n}Foal`, plain);
    }
  }, 120000);

  const answer = async (path, as) => {
    const res = await get(path, as);
    expect(res.status).toBe(200);
    return res.body;
  };
  const views = [
    ['the owner', horse => answer(`/api/v1/horses/${horse.id}`)],
    ['a visitor', horse => answer(`/api/v1/horses/${horse.id}/visit`, otherToken)],
    ['the pedigree', horse => answer(`/api/v1/horses/${horse.id}/pedigree`, otherToken)],
  ];

  it.each(views)('%s reads "Sabino" beside the plain color name', async (_label, read) => {
    const body = await read(made.sabino);
    expect(body.data.whitePattern).toBe('Sabino');
    expect(sentHiddenKeys(body)).toEqual([]);
    expect([...allKeys(body)]).not.toContain('colorGenotype');
  });

  it.each(views)('%s reads "Sabino" of a mild white gene that shows, and nothing of the gene', async (_label, read) => {
    const body = await read(untested.mildWhite);
    expect(body.data.whitePattern).toBe('Sabino');
    expect(sentHiddenKeys(body)).toEqual([]);
    expect(JSON.stringify(body)).not.toMatch(/colorGenotype|\bW3[45]\b/);
  });

  it('the game admin reads the same word as a player', async () => {
    const own = await answer(`/api/v1/horses/${made.sabinoAdmin.id}`, adminToken);
    expect(own.data.whitePattern).toBe('Sabino');
    const carrier = await answer(`/api/v1/horses/${made.carrierAdmin.id}`, adminToken);
    expect(carrier.data.phenotype.hasFrameOvero).toBe(true);
    expect(carrier.data).toHaveProperty('whitePattern', null);
    const visit = await answer(`/api/v1/horses/${made.carrier0.id}/visit`, adminToken);
    expect(visit.data).toHaveProperty('whitePattern', null);
  });

  it('an ancestor in the pedigree has its own', async () => {
    const body = await answer(`/api/v1/horses/${made.sabinoFoal.id}/pedigree`, otherToken);
    expect(body.data.whitePattern).toBeNull();
    expect(body.data.dam.whitePattern).toBe('Sabino');
    expect(sentHiddenKeys(body)).toEqual([]);
    expect([...allKeys(body)]).not.toContain('colorGenotype');
  });

  /** The answer without what any two horses differ in: their ids, names and row dates. */
  const withoutIdentity = body =>
    JSON.parse(
      JSON.stringify(body, (key, value) =>
        ['id', 'damId', 'name', 'createdAt', 'updatedAt'].includes(key) ? undefined : value,
      ),
    );

  const places = [
    ...views,
    ['the owner’s own pedigree', horse => answer(`/api/v1/horses/${horse.id}/pedigree`)],
    ['the pedigree of its foal', (horse, foal) => answer(`/api/v1/horses/${foal.id}/pedigree`, otherToken)],
    ['the owner’s pedigree of its foal', (horse, foal) => answer(`/api/v1/horses/${foal.id}/pedigree`)],
  ];

  describe.each(twins.map((twin, n) => ({ ...twin, n })))('$silent, face $face, reading $words', ({ n, words }) => {
    it.each(places)('%s cannot tell the two apart', async (label, read) => {
      const carrier = await read(made[`carrier${n}`], made[`carrier${n}Foal`]);
      const plain = await read(made[`plain${n}`], made[`plain${n}Foal`]);
      const shown = label.includes('of its foal') ? carrier.data.dam : carrier.data;
      expect(shown).toHaveProperty('whitePattern', words);
      expect(withoutIdentity(carrier)).toEqual(withoutIdentity(plain));
    });
  });

  it("the vet's test does not change the word, and still gives the owner the genes", async () => {
    const sabino = await answer(`/api/v1/horses/${made.sabinoTested.id}`);
    expect(sabino.data.whitePattern).toBe('Sabino');
    expect(sabino.data.colorGenotype).toEqual(made.sabinoTested.colorGenotype);
    const carrier = await answer(`/api/v1/horses/${made.carrierTested.id}`);
    expect(carrier.data).toHaveProperty('whitePattern', null);
    expect(carrier.data.colorGenotype).toEqual(made.carrierTested.colorGenotype);
  });

  it('changes no stored coat, and the Marketplace still finds her by the plain color', async () => {
    const { colorName } = made.sabino.phenotype;
    expect(colorName).not.toMatch(/sabino/i);
    const query = new URLSearchParams({ name: search, color: colorName, forSale: 'true' });
    const found = await answer(`/api/v1/marketplace/search?${query}`, otherToken);
    expect(found.data.horses.map(({ id, color }) => ({ id, color }))).toEqual([
      { id: made.sabino.id, color: colorName },
    ]);
    for (const horse of Object.values(made)) {
      const stored = await prisma.horse.findUnique({
        where: { id: horse.id },
        select: { phenotype: true, colorGenotype: true },
      });
      expect(stored).toEqual({ phenotype: horse.phenotype, colorGenotype: horse.colorGenotype });
    }
  });
});

describe('withoutHiddenGenotype cuts a phenotype to what can be seen', () => {
  const { colorGenotype, phenotype } = liveColor(coats.bayPatterned.genes);
  const seen = visiblePartOf(phenotype);
  const player = { userId: 'player' };

  it('cuts nested and array rows, keeps the genotype a tested owner bought, and never mutates the input', () => {
    const body = {
      data: [
        {
          id: 1,
          userId: 'player',
          colorGeneticsTested: true,
          colorGenotype,
          phenotype,
          sire: { id: 2, userId: 'someoneElse', colorGeneticsTested: true, colorGenotype, phenotype },
          dam: { id: 3, phenotype },
        },
      ],
    };
    const before = JSON.parse(JSON.stringify(body));
    const [row] = withoutHiddenGenotype(body, player).data;
    expect(row.colorGenotype).toEqual(colorGenotype);
    expect(row.phenotype).toEqual(seen);
    expect(row.sire).toEqual({ id: 2, userId: 'someoneElse', colorGeneticsTested: true, phenotype: seen });
    expect(row.dam).toEqual({ id: 3, phenotype: seen });
    expect(body).toEqual(before);
  });

  it('drops a key it does not know', () => {
    const out = withoutHiddenGenotype({ phenotype: { colorName: 'Bay', somethingNew: true } }, player);
    expect(out).toEqual({ phenotype: { colorName: 'Bay' } });
  });

  it.each([['text'], [['Bay']], [7], [true]])('sends null for a phenotype that is not an object (%j)', value => {
    expect(withoutHiddenGenotype({ id: 1, phenotype: value }, player)).toEqual({ id: 1, phenotype: null });
  });

  it('leaves a missing or null phenotype, and an already visible one, as they are', () => {
    const body = { data: [{ id: 1 }, { id: 2, phenotype: null }, { id: 3, phenotype: seen }] };
    expect(withoutHiddenGenotype(body, player)).toBe(body);
  });

  it('cuts for a viewer it knows nothing about', () => {
    expect(withoutHiddenGenotype({ phenotype })).toEqual({ phenotype: seen });
  });
});
