/**
 * Makes new horses in chosen colors through the three real ways a new horse comes into the game: the creation service, the
 * Horse Trader and the starter step. Shared by the tests that every color of a breed is sold (Equoria-qjrqr, Equoria-dklvd).
 *
 * Real app, real database, no mocks of Equoria code. Some colors need several rare genes at once, so waiting for one by
 * chance would take millions of horses. Instead Math.random gives the draw that picks each gene from the breed's real
 * weights: a gene without a weight can not be picked, whatever is drawn.
 *
 * Where in a request the genes are drawn is found, not assumed: one plain request is recorded, and the place is where the
 * real generator, fed the recorded draws, gives the horse's own genes. When several places do, the request is made again
 * with the breed's rarest genes drawn at each, and the place is the one where the horse gets them.
 */
import { expect, jest } from '@jest/globals';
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
import { visibleWhitePattern } from '../services/storedMarkings.mjs';

const origin = 'http://localhost:3000';

/** A plain bay. A list gives pairs that look the same: the first that new horses of the breed can have is taken. */
const plainGenes = {
  E_Extension: ['E/E', 'E/e'],
  A_Agouti: ['A/A', 'A/a', 'A/At'],
  Cr_Cream: 'n/n',
  D_Dun: ['nd2/nd2', 'nd1/nd2', 'nd1/nd1'],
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
  Sdp_Snowdrop: 'n/n',
};
const twoCreams = { Cr_Cream: 'Cr/Cr' };
const chestnut = { E_Extension: 'e/e' };
const sealBrown = { A_Agouti: ['At/At', 'At/a'] };
const black = { A_Agouti: 'a/a' };
const wildBay = { A_Agouti: ['A+/A', 'A+/a'] };
const dun = { D_Dun: ['D/nd2', 'D/nd1'] };
const silver = { Z_Silver: 'Z/n' };
const roan = { Rn_Roan: 'Rn/rn' };
const champagne = { Ch_Champagne: 'Ch/n' };

/** The double cream colors, with the genes that make them. */
export const doubleCreamGenes = {
  Cremello: { ...twoCreams, ...chestnut },
  Perlino: twoCreams,
  'Seal Perlino': { ...twoCreams, ...sealBrown },
  'Smoky Cream': { ...twoCreams, ...black },
  'Wild Perlino': { ...twoCreams, ...wildBay },
  'Cremello Dun': { ...twoCreams, ...chestnut, ...dun },
  'Perlino Dun': { ...twoCreams, ...dun },
  'Smoky Cream Dun': { ...twoCreams, ...black, ...dun },
  'Perlino Roan': { ...twoCreams, ...roan },
  'Silver Perlino': { ...twoCreams, ...silver },
  'Silver Smoky Cream': { ...twoCreams, ...black, ...silver },
  'Ivory Champagne': { ...twoCreams, ...champagne },
  'Ivory Dun Champagne': { ...twoCreams, ...champagne, ...dun },
  'Silver Ivory Champagne': { ...twoCreams, ...champagne, ...silver },
};

const twoPearls = { Prl_Pearl: 'prl/prl' };
const onePearl = { Prl_Pearl: 'n/prl' };

/** The double Pearl colors, and the double cream colors with a Pearl, with the genes that make them. */
export const doublePearlGenes = {
  'Chestnut Pearl': { ...twoPearls, ...chestnut },
  'Black Pearl': { ...twoPearls, ...black },
  'Bay Pearl': twoPearls,
  'Seal Pearl': { ...twoPearls, ...sealBrown },
  'Wild Bay Pearl': { ...twoPearls, ...wildBay },
  'Chestnut Pearl Dun': { ...twoPearls, ...chestnut, ...dun },
  'Black Pearl Dun': { ...twoPearls, ...black, ...dun },
  'Bay Pearl Dun': { ...twoPearls, ...dun },
  'Seal Pearl Dun': { ...twoPearls, ...sealBrown, ...dun },
  'Silver Black Pearl': { ...twoPearls, ...black, ...silver },
  'Silver Bay Pearl': { ...twoPearls, ...silver },
  'Chestnut Pearl Roan': { ...twoPearls, ...chestnut, ...roan },
  'Black Pearl Roan': { ...twoPearls, ...black, ...roan },
  'Gold Champagne Pearl': { ...twoPearls, ...chestnut, ...champagne },
  'Classic Champagne Pearl': { ...twoPearls, ...black, ...champagne },
  'Amber Champagne Pearl': { ...twoPearls, ...champagne },
  'Sable Champagne Pearl': { ...twoPearls, ...sealBrown, ...champagne },
  'Wild Amber Champagne Pearl': { ...twoPearls, ...wildBay, ...champagne },
  'Cremello Pearl': { ...twoCreams, ...chestnut, ...onePearl },
  'Perlino Pearl': { ...twoCreams, ...onePearl },
  'Seal Perlino Pearl': { ...twoCreams, ...sealBrown, ...onePearl },
  'Smoky Cream Pearl': { ...twoCreams, ...black, ...onePearl },
  'Wild Perlino Pearl': { ...twoCreams, ...wildBay, ...onePearl },
};

/** The two looks of two leopard copies, with the genes that make them. */
export const leopardGenes = {
  'Fewspot Leopard': { LP_LeopardComplex: 'LP/LP', PATN1_Pattern1: 'PATN1/patn1' },
  Snowcap: { LP_LeopardComplex: 'LP/LP' },
};

const allOf = (names, genes) => Object.fromEntries(names.map(name => [name, genes]));

/** The colors without Cream, with the genes that make them. */
export const plainColorGenes = {
  ...allOf(
    ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'],
    {},
  ),
  'Wild Bay': wildBay,
  ...allOf(
    ['Standard', 'Dark', 'Light', 'Black', 'Mahogany', 'Chocolate'].map(
      shade => `${shade} Seal Brown`,
    ),
    sealBrown,
  ),
  ...allOf(['Nonfading Black', 'Fading Black'], black),
  ...allOf(
    ['Standard', 'Red', 'Light', 'Golden', 'Dark', 'Liver'].map(shade => `${shade} Chestnut`),
    chestnut,
  ),
  Grulla: { ...black, ...dun },
  'Red Dun': { ...chestnut, ...dun },
  'Red Roan': { ...chestnut, ...roan },
  'Red Dun Roan': { ...chestnut, ...dun, ...roan },
  'Dominant White': { W_DominantWhite: 'W4/w' },
};

/** A draw in the middle of the share of the first of these pairs that is sold, in the order the generator adds up. */
function drawFor(profile, locus, pairs) {
  const weights = Object.entries(profile.alleleWeights[locus] ?? {});
  for (const pair of [pairs].flat()) {
    let below = 0;
    for (const [candidate, weight] of weights) {
      if (weight > 0 && allelePairKey(candidate) === allelePairKey(pair)) {
        return below + weight / 2;
      }
      below += weight;
    }
  }
  throw new Error(`no new horse can have ${locus} ${[pairs].flat().join(' or ')}`);
}

/** Gives the values one by one, then the draws of `after`. */
function listedRng(values, after) {
  let next = 0;
  return () => (next < values.length ? values[next++] : after());
}

/** The new horse of one way in, made with this source of random numbers. */
async function madeWith(way, breed, source) {
  const make = await way.prepare(breed);
  const spy = jest.spyOn(Math, 'random').mockImplementation(source);
  let id;
  try {
    id = await make();
  } finally {
    spy.mockRestore();
  }
  const horse = await prisma.horse.findUniqueOrThrow({
    where: { id },
    select: {
      breedId: true,
      colorGenotype: true,
      phenotype: true,
      breed: { select: { name: true } },
    },
  });
  await way.clear(id);
  return horse;
}

const genesOf = (genotype, loci = coreLoci) => JSON.stringify(loci.map(locus => genotype[locus]));

/** The genes of a breed in the order the generator draws them: the core list, then those only this breed has (Snowdrop). */
const lociOf = profile => [
  ...coreLoci,
  ...Object.keys(profile.allowedAlleles).filter(locus => !coreLoci.includes(locus)),
];

/** Where in these draws the real generator gives the horse's own genes. */
const placesOfGenes = (draws, horse, profile) =>
  draws
    .map((_, i) => i)
    .filter(i => {
      const window = listedRng(draws.slice(i, i + coreLoci.length), () => 0);
      return genesOf(generateGenotype(profile, window)) === genesOf(horse.colorGenotype);
    });

/** A draw for the rarest pair of each gene that new horses of the breed can have. */
const rarestDraws = profile =>
  coreLoci.map(locus => {
    const sold = Object.entries(profile.alleleWeights[locus]).filter(([, weight]) => weight > 0);
    const [rarest] = sold.reduce((least, entry) => (entry[1] < least[1] ? entry : least));
    return drawFor(profile, locus, rarest);
  });

/** Which of these places give a horse the rarest genes of its breed when those are drawn there. The real place always does. */
async function placesThatGiveTheGenes(way, breed, draws, places) {
  const profile = breed.breedGeneticProfile;
  const rarest = rarestDraws(profile);
  const wanted = genesOf(
    generateGenotype(
      profile,
      listedRng(rarest, () => 0),
    ),
  );
  const giving = [];
  for (const place of places) {
    const source = listedRng([...draws.slice(0, place), ...rarest], seededRng(place));
    const horse = await madeWith(way, breed, source);
    if (genesOf(horse.colorGenotype) === wanted) {
      giving.push(place);
    }
  }
  return giving;
}

/**
 * The draws a request makes before it draws the genes. A horse with ordinary genes can fit other draws of the request by
 * chance, and in a breed of few colors nearly every request has such draws. So when more than one place fits, the rarest
 * genes are asked for at each. The real place always fits and always gives them, so a request with one place left shows
 * the real one: try seeds until then.
 */
export async function drawsBeforeGenes(way, breed) {
  for (let seed = 20301301; seed < 20301331; seed++) {
    const source = seededRng(seed);
    const draws = [];
    const horse = await madeWith(way, breed, () => {
      draws.push(source());
      return draws.at(-1);
    });
    let places = placesOfGenes(draws, horse, breed.breedGeneticProfile);
    if (places.length > 1) {
      places = await placesThatGiveTheGenes(way, breed, draws, places);
    }
    expect(places).not.toEqual([]);
    if (places.length === 1) {
      return draws.slice(0, places[0]);
    }
  }
  throw new Error('no request showed one place where its genes are drawn');
}

/** The genes of a saved horse that are none of the pairs asked for, as they were saved. */
const genesNotAsked = (genotype, asked, loci) =>
  loci
    .filter(locus => {
      const pairs = [asked[locus]].flat().map(allelePairKey);
      return !pairs.includes(allelePairKey(genotype[locus]));
    })
    .map(locus => `${locus} ${genotype[locus]}`);

/**
 * Asks this way in for a horse of each [color name, genes that make it] and gives what did not come: [name, what came or
 * why it can not]. The saved horse must have the genes asked for, read from the ask and not from the generator, and the very
 * genes that were drawn. A horse asked for with two splash genes must also show them, and one with two W20 copies its white
 * body. `onHorse` gets the color name and the saved horse.
 */
export async function colorsNotSold(way, breed, before, colors, onHorse = () => {}) {
  const profile = breed.breedGeneticProfile;
  const loci = lociOf(profile);
  const missing = [];
  for (const [colorName, wantedGenes] of colors) {
    const genes = { ...plainGenes, ...wantedGenes };
    let draws;
    try {
      draws = loci.map(locus => drawFor(profile, locus, genes[locus]));
    } catch (error) {
      missing.push([colorName, error.message]);
      continue;
    }
    const drawn = generateGenotype(
      profile,
      listedRng(draws, () => 0),
    );
    // The name of a leopard, and the shade of a color family, is drawn after the genes: take a seed that gives it.
    const isNamed = seed => {
      const source = listedRng(draws, seededRng(seed));
      const genotype = generateGenotype(profile, source);
      return calculateBreedPhenotype(genotype, profile, source).colorName === colorName;
    };
    const seed = Array.from({ length: 200 }, (_, i) => 20301400 + i).find(isNamed);
    const horse = await madeWith(
      way,
      breed,
      listedRng([...before, ...draws], seededRng(seed ?? 0)),
    );
    expect(horse.breedId).toBe(breed.id);
    onHorse(colorName, horse);
    const notAsked = genesNotAsked(horse.colorGenotype, genes, loci);
    if (horse.phenotype.colorName !== colorName) {
      missing.push([colorName, horse.phenotype.colorName]);
    } else if (notAsked.length > 0) {
      missing.push([colorName, `not the genes asked for: ${notAsked.join(', ')}`]);
    } else if (genesOf(horse.colorGenotype, loci) !== genesOf(drawn, loci)) {
      missing.push([colorName, 'other genes than the ones drawn']);
    } else if (
      ['SW1/SW1', 'SW2/SW2'].includes(genes.SW_SplashWhite) &&
      visibleWhitePattern(horse) !== 'Splash White'
    ) {
      missing.push([colorName, `two splash genes show as ${visibleWhitePattern(horse)}`]);
    } else if (
      genes.W_DominantWhite === 'W20/W20' &&
      horse.phenotype.advancedMarkings?.bodyWhitePresent !== true
    ) {
      missing.push([colorName, 'two W20 copies show no white body']);
    }
  }
  return missing;
}

/**
 * Asks this way in for one horse for each of these lists of draws, from drawsThatTellApart, and gives the genes that are
 * not the ones the breed's own profile gives: a request that used another breed's profile shows here.
 */
export async function genesNotOfThisBreed(way, breed, before, lists) {
  const wrong = [];
  for (const draws of lists) {
    const horse = await madeWith(way, breed, listedRng([...before, ...draws], seededRng(0)));
    expect(horse.breedId).toBe(breed.id);
    const own = generateGenotype(
      breed.breedGeneticProfile,
      listedRng(draws, () => 0),
    );
    if (genesOf(horse.colorGenotype) !== genesOf(own)) {
      wrong.push(['the genes of another breed', genesOf(horse.colorGenotype)]);
    }
  }
  return wrong;
}

const removeHorse = id => prisma.horse.delete({ where: { id } });

/**
 * The three ways in, with buyers and a player who still has the starter step to do. `label` keeps the players of one test
 * apart from another's. Call `setUp` with any breed before the tests, and `cleanUp` after them.
 */
export function waysIn(label) {
  const tag = randomBytes(6).toString('hex');
  const cleanup = createCleanupTracker();
  const userIds = [];
  const traderBuyers = new Map();
  let buyer;
  let starterOwner;
  let starterId;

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

  async function newUser(role, settings) {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `${label}-${role}-${tag}@test.invalid`,
        username: `${label}${role}${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Colors',
        lastName: 'Sold',
        money: 10000000,
        settings,
      },
    });
    userIds.push(user.id);
    return user;
  }

  /** Each breed has a buyer of its own at the Horse Trader: one player may not buy for every breed within one minute. */
  async function traderBuyer(breed) {
    if (!traderBuyers.has(breed.id)) {
      traderBuyers.set(breed.id, await newUser(`buyer${breed.id}`, {}));
    }
    return traderBuyers.get(breed.id);
  }

  /** `prepare` does everything that is not the request; `clear` puts the player back, so every request draws alike. */
  const ways = {
    'the creation service': {
      prepare: async breed => async () => {
        const { status, body } = await createHorseFromRequest(
          { name: `Sold ${tag}`, breedId: breed.id, age: 3, sex: 'Mare' },
          buyer.id,
        );
        expect([status, body.message]).toEqual([201, body.message]);
        return body.data.id;
      },
      clear: removeHorse,
    },
    'the Horse Trader': {
      prepare: async breed => {
        const post = await signedIn(await traderBuyer(breed));
        return async () => {
          const res = await post('/api/v1/marketplace/store/buy', {
            breedId: breed.id,
            sex: 'Mare',
          });
          expect([res.status, res.body.message]).toEqual([201, res.body.message]);
          return res.body.data.horse.id;
        };
      },
      clear: removeHorse,
    },
    'the starter step': {
      prepare: async breed => {
        const post = await signedIn(starterOwner);
        return async () => {
          const res = await post('/api/v1/auth/advance-onboarding', {
            horseName: `Sold ${tag}`,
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

  async function setUp(breed) {
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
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
  }

  return { ways, setUp, cleanUp: () => cleanup.run() };
}
