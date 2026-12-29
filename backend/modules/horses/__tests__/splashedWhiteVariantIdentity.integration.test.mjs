/**
 * Each splashed white variant keeps its own name, from the genes a horse is born
 * with to the owner's vet result (Equoria-nh9na, the tests-only part).
 *
 * The vet's Genetic Testing is the only way a player reads colour genetics
 * (owner rulings q72, q274), so nothing may name a variant before it, or to
 * anyone but the horse's owner.
 *
 * Real app, real database, real foaling and creation; fixtures are this file's own.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { fromLegacyColorGenotype, toLegacyColorGenotype } from '../services/legacyColorGenotypeConversion.mjs';
import { projectLegacyColorGenotype } from '../services/appearanceGenomeRecord.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';

const locus = 'SW_SplashWhite';
const origin = 'http://localhost:3000';
const SCOPE = 'TestFixture-splashIdentity';
const RUN = randomBytes(6).toString('hex');
const dayMs = 24 * 60 * 60 * 1000;

/** The ten variants, with the gene and chromosome of each. Written out, never read from the code under test. */
const variants = [
  ['SW1', 'MITF_SW1', 'ECA16'],
  ['SW2', 'PAX3_SW2', 'ECA6'],
  ['SW3', 'MITF_SW3', 'ECA16'],
  ['SW4', 'PAX3_SW4', 'ECA6'],
  ['SW5', 'MITF_SW5', 'ECA16'],
  ['SW6', 'MITF_SW6', 'ECA16'],
  ['SW7', 'MITF_SW7', 'ECA16'],
  ['SW8', 'MITF_SW8', 'ECA16'],
  ['SW9', 'MITF_SW9', 'ECA16'],
  ['SW10', 'PAX3_SW10', 'ECA6'],
];
const call = (allele, dosage) => {
  const [, variantId, chromosome] = variants.find(([name]) => name === allele);
  return [chromosome, variantId, dosage];
};
/** A splash of unknown type sits on no chromosome. */
const unknownCall = dosage => ['unplaced', 'splashUnknownLegacy', dosage];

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
const genes = splash => ({ ...wildType, [locus]: splash });

/** Every splash call in a genome, wherever it sits, as [chromosome, variant, copies]. */
function splashCalls(genome) {
  const placed = Object.entries(genome.chromosomes).flatMap(([chromosome, { copies, unphasedCalls }]) =>
    [...unphasedCalls, ...copies.flatMap(copy => copy.phasedVariants)].map(entry => [
      chromosome,
      entry.variantId,
      entry.dosage ?? 1,
    ]),
  );
  const unplaced = genome.unplacedCalls.map(entry => ['unplaced', entry.variantId, entry.dosage]);
  return [...placed, ...unplaced].filter(([, variantId]) => /SW\d|splash/i.test(variantId)).sort();
}

/** Stored pair -> genome -> stored pair: the same calls in, the same spelling out, nothing lost. */
function expectRoundTrip(pair, calls) {
  const { genome, unresolved } = fromLegacyColorGenotype(genes(pair));
  expect(unresolved).toEqual([]);
  expect(splashCalls(genome)).toEqual([...calls].sort());
  const back = toLegacyColorGenotype(genome);
  expect(back.loss).toEqual([]);
  expect(back.genotype[locus]).toBe(pair);
}

describe('stored genotype to genome and back', () => {
  it('there are ten numbered variants', () => {
    expect(new Set(variants.map(([allele]) => allele)).size).toBe(10);
  });

  it.each(variants)('%s keeps its name and gene, with one copy and with two', allele => {
    expectRoundTrip(`${allele}/n`, [call(allele, 1)]);
    expectRoundTrip(`${allele}/${allele}`, [call(allele, 2)]);
  });

  it('SW1 with SW2 keeps both, each on its own gene', () => {
    expectRoundTrip('SW1/SW2', [call('SW1', 1), call('SW2', 1)]);
  });

  it('a splash of unknown type stays unknown, and is given no number', () => {
    expectRoundTrip('SW/n', [unknownCall(1)]);
    expectRoundTrip('SW/SW', [unknownCall(2)]);
    const mixed = fromLegacyColorGenotype(genes('SW/SW3')).genome;
    expect(splashCalls(mixed)).toEqual([call('SW3', 1), unknownCall(1)].sort());
    expect(toLegacyColorGenotype(mixed).genotype[locus].split('/').sort()).toEqual(['SW', 'SW3']);
    expect(projectLegacyColorGenotype(mixed).colorGenotype[locus]).toBe('SW/SW3');
  });

  // No breed rules: five of the ten variants are on no breed's list today.
  it.each([...variants.map(([allele]) => allele), 'SW'])(
    'a foal of a parent with two copies of %s stores that same name',
    allele => {
      const rng = seededRng(1);
      expect(inheritColorGenotype(genes(`${allele}/${allele}`), genes('n/n'), null, rng)[locus]).toBe(`${allele}/n`);
      expect(inheritColorGenotype(genes('n/n'), genes(`${allele}/${allele}`), null, rng)[locus]).toBe(`${allele}/n`);
    },
  );
});

/**
 * Born by real foaling in an American Paint Horse, which carries SW1, SW2, SW3,
 * SW5 and SW6. `firstThenSecond` gives the sire's first allele and the dam's
 * second at every gene; `firstOfBoth` gives the first of each.
 */
const firstThenSecond = () => {
  let draws = 0;
  return () => (draws++ % 2 === 0 ? 0 : 0.99);
};
const firstOfBoth = () => () => 0;
const foaled = [
  { sire: 'SW1/n', dam: 'n/n', rng: firstThenSecond, pair: 'SW1/n', calls: [call('SW1', 1)] },
  { sire: 'SW2/n', dam: 'n/n', rng: firstThenSecond, pair: 'SW2/n', calls: [call('SW2', 1)] },
  { sire: 'SW3/n', dam: 'SW3/n', rng: firstThenSecond, pair: 'SW3/n', calls: [call('SW3', 1)] },
  { sire: 'SW5/n', dam: 'n/n', rng: firstThenSecond, pair: 'SW5/n', calls: [call('SW5', 1)] },
  { sire: 'SW6/n', dam: 'n/n', rng: firstThenSecond, pair: 'SW6/n', calls: [call('SW6', 1)] },
  {
    sire: 'SW1/n',
    dam: 'SW2/n',
    rng: firstOfBoth,
    pair: 'SW1/SW2',
    calls: [call('SW1', 1), call('SW2', 1)],
  },
];
/** Variants on no breed's list, so no foal can get them: these horses are made with them. */
const created = [
  { pair: 'SW4/n', calls: [call('SW4', 1)] },
  { pair: 'SW7/n', calls: [call('SW7', 1)] },
  { pair: 'SW8/n', calls: [call('SW8', 1)] },
  { pair: 'SW9/n', calls: [call('SW9', 1)] },
  { pair: 'SW10/n', calls: [call('SW10', 1)] },
  { pair: 'SW/n', calls: [unknownCall(1)] },
];

/** Any way a response could name a splash allele. No fixture name matches it. */
const splashNamed = /SW_SplashWhite|SW(10|[1-9])(?!\d)|SW\/|splashUnknown|(MITF|PAX3)_/;
const expectNoAllele = res => expect(JSON.stringify(res.body)).not.toMatch(splashNamed);

const cleanup = createCleanupTracker();
let breedId;
let owner;
let visitor;
let made = 0;

async function player(label) {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `splash-${label}-${RUN}@test.com`,
      username: `splash${label}${RUN}`,
      password: 'irrelevant-hash',
      firstName: 'Splash',
      lastName: label,
      money: 100000,
    },
  });
  return { id: user.id, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

/** A horse's data: a name that holds no allele, this owner, this breed. */
const horseData = (splash, sex) => {
  made += 1;
  const colorGenotype = genes(splash);
  return testHorseData(prisma, {
    colorGenotype,
    phenotype: calculatePhenotype(colorGenotype),
    name: `${SCOPE}-${made}-${RUN}`,
    sex,
    age: 6,
    breedId,
    userId: owner.id,
    epigeneticModifiers: { positive: [], negative: [], hidden: [], dormant: [] },
  });
};

async function foal({ sire, dam, rng }) {
  const father = await prisma.horse.create({ data: await horseData(sire, 'Stallion') });
  const mother = await prisma.horse.create({ data: await horseData(dam, 'Mare') });
  await prisma.horse.update({
    where: { id: mother.id },
    data: {
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: father.id,
      pregnancyFeedingsByTier: {},
    },
  });
  const birth = await createFoalFromPregnancy({
    damId: mother.id,
    options: { rng: rng(), sex: 'Filly', name: `${SCOPE}-born${mother.id}-${RUN}` },
  });
  return birth.foal;
}

const get = (who, path) => request(app).get(path).set('Authorization', `Bearer ${who.token}`).set('Origin', origin);

async function testAtTheVet(horseId) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${owner.token}`] });
  return request(app)
    .post('/api/v1/vet/book-appointment')
    .set('Origin', origin)
    .set('Authorization', `Bearer ${owner.token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId, serviceId: 'genetic-testing', price: 500 });
}

/** Birth, storage, the untested horse as its owner and a visitor see it, the vet, and the result. */
async function expectKeptToTheVetResult(horse, { pair, calls }) {
  const stored = await prisma.horse.findUnique({ where: { id: horse.id } });
  expect(stored.colorGenotype[locus]).toBe(pair);
  const { genome } = fromLegacyColorGenotype(stored.colorGenotype);
  expect(splashCalls(genome)).toEqual([...calls].sort());
  expect(toLegacyColorGenotype(genome).genotype[locus]).toBe(pair);
  // The genome stored beside the genotype at birth gives the same pair back.
  expect(projectLegacyColorGenotype(stored.appearanceGenome.genome).colorGenotype[locus]).toBe(pair);

  const page = `/api/v1/horses/${horse.id}`;
  const genetics = `${page}/genetics`;
  for (const path of [page, genetics, `/api/v1/horses?userId=${owner.id}&limit=200`, '/api/v1/vet/horses']) {
    const res = await get(owner, path);
    expect([path, res.status]).toEqual([path, 200]);
    expectNoAllele(res);
  }
  const visitorSeesNothing = async () => {
    for (const path of [page, genetics]) {
      const res = await get(visitor, path);
      expect([403, 404]).toContain(res.status);
      expectNoAllele(res);
    }
  };
  await visitorSeesNothing();

  const booked = await testAtTheVet(horse.id);
  expect(booked.status).toBe(200);

  for (const path of [page, genetics]) {
    const res = await get(owner, path);
    expect(res.status).toBe(200);
    expect(res.body.data.colorGenotype[locus]).toBe(pair);
    // The detector sees an allele when one is sent, so its silence above means something.
    expect(JSON.stringify(res.body)).toMatch(splashNamed);
  }
  await visitorSeesNothing();
}

describe('from birth to the owner’s vet result', () => {
  // Filled as each horse is born, so a failure above does not fail the search for another reason.
  const horseIds = [];

  beforeAll(async () => {
    ({ id: breedId } = await prisma.breed.findUniqueOrThrow({ where: { name: 'American Paint Horse' } }));
    owner = await player('owner');
    visitor = await player('visitor');
    const userIds = [owner.id, visitor.id];
    const mine = { userId: { in: userIds } };
    cleanup.add(() => prisma.notification.deleteMany({ where: mine }), 'notifications');
    cleanup.add(() => prisma.horse.deleteMany({ where: { ...mine, age: 0 } }), 'foals');
    cleanup.add(() => prisma.horse.deleteMany({ where: mine }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  });

  afterAll(() => cleanup.run());

  it.each(foaled)('a foal of $sire and $dam is born $pair and its owner reads $pair', async birth => {
    const born = await foal(birth);
    horseIds.push(born.id);
    await expectKeptToTheVetResult(born, birth);
  });

  it.each(created)('a horse made $pair is read back as $pair', async horse => {
    const made = await createHorse(await horseData(horse.pair, 'Mare'));
    horseIds.push(made.id);
    await expectKeptToTheVetResult(made, horse);
  });

  it('a visitor’s market search of these horses, listed for sale, names no allele', async () => {
    expect(horseIds).toHaveLength(foaled.length + created.length);
    await prisma.horse.updateMany({ where: { id: { in: horseIds } }, data: { forSale: true, salePrice: 5000 } });
    const res = await get(visitor, `/api/v1/marketplace/search?forSale=true&limit=100&name=${RUN}`);
    expect(res.status).toBe(200);
    expect(res.body.data.horses.map(horse => horse.id)).toEqual(expect.arrayContaining(horseIds));
    expectNoAllele(res);
  });
});
