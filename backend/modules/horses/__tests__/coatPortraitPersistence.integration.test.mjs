/**
 * A horse gets the picture of its coat color when it is created, and keeps it
 * (Equoria-de7ts, owner request 2026-10-28).
 *
 * Owner ruling 2026-12-23 (Equoria-6877c), which authorises these changes: one picture per named color.
 * Old contract: a color could have several numbered pictures and the horse rolled one. New: the one of its color.
 *
 *   1. createHorse — the funnel the Horse Trader, foaling and POST /horses use —
 *      stores the picture of the horse's color in imageUrl; reading the horse
 *      again returns the same picture. So do a founder and a foal of every painted breed.
 *   2. A color with no portrait, or a breed with no portraits, keeps the column
 *      default (the page shows the breed's single picture); a caller-chosen
 *      imageUrl is kept.
 *   3. The onboarding breed step (update branch: the registration horse exists)
 *      gives the horse the CHOSEN breed's coat and that coat's portrait. Before,
 *      the registration coat (rolled before any breed was picked) survived, so a
 *      Saddlebred starter could stay Bay Dun, a color the breed cannot have.
 *
 * Real app, real DB, real CSRF, no mocks. Cleanup is scoped to this file's rows.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { coatImages } from '../data/coatImages.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { coatImageUrl, defaultHorseImageUrl } from '../services/coatImageService.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const origin = 'http://localhost:3000';
const saddlebred = 'American Saddlebred';
const tag = randomBytes(5).toString('hex');

/** Every painted breed and its folder, hard-coded: stored horses point at these addresses. */
const paintedBreeds = [
  ['Abaco Barb', '/images/breeds/abacoBarb'],
  ['Abaga', '/images/breeds/abaga'],
  ['Abyssinian', '/images/breeds/abyssinian'],
  ['Adaev', '/images/breeds/adaev'],
  ['Aegidienberger', '/images/breeds/aegidienberger'],
  ['Akhal-Teke', '/images/breeds/akhal-teke'],
  ['Albanian', '/images/breeds/albanian'],
  ['Altai', '/images/breeds/altai'],
  ['Alter Real', '/images/breeds/alterReal'],
  ['Altwürttemberger', '/images/breeds/altwurttemberger'],
  ['American Bashkir Curly', '/images/breeds/americanBashkirCurly'],
  ['American Belgian Draft', '/images/breeds/americanBelgianDraft'],
  ['American Cream Draft', '/images/breeds/americanCreamDraft'],
  ['American Indian Horse', '/images/breeds/americanIndianHorse'],
  ['American Miniature Horse', '/images/breeds/americanMiniatureHorse'],
  ['American Paint Horse', '/images/breeds/americanPaintHorse'],
  ['American Quarter Horse', '/images/breeds/americanQuarterHorse'],
  [saddlebred, '/images/breeds/american_saddlebred'],
  ['Hackney Pony', '/images/breeds/hackneyPony'],
  ['Morgan', '/images/breeds/morgan'],
];

/**
 * Colors Stacey has not painted yet (Equoria-gfhcu, 2026-12-28): the leopard spotting, Brindle and
 * Dominant White Sabino of the breeds she painted then. Such a horse keeps the column default.
 */
const unpainted = /Leopard|Snowcap|Blanket|Varnish|^Brindle$|^Dominant White Sabino$/;

/** The picture a new horse must have, from its color name alone. */
function expectedPicture(breedName, folder, { colorName }) {
  // The Saddlebred's Sabino borrows the Dominant White painting, below.
  if (breedName !== saddlebred && unpainted.test(colorName)) {
    return defaultHorseImageUrl;
  }
  // Dominant White Sabino has shared a picture since q315. Equoria-jrqpy (owner rulings 2026-12-23,
  // chat-1223-no-sealskin and Q-DESK-1084; they authorise this change). Old contract: a new horse could be named
  // Sealskin and showed Seal Buckskin. New contract: no horse has that name.
  const shown = colorName === 'Dominant White Sabino' ? 'Dominant White' : colorName;
  return `${folder}/${shown.toLowerCase().replaceAll(' ', '')}.webp`;
}

/**
 * Unpainted colors only a foal comes in (Equoria-gfhcu); a new horse in one still fails here. A Miniature
 * foal can get a Cream from each parent. coatPortraitBreeds.test.mjs names every one of these colors.
 * Owner ruling 2026-12-30 (chat-1230-cream-draft, Equoria-ivxf3), which authorises this change: old contract, a
 * Cream Draft foal could have any color. New: only the two she painted, so its foals have no unpainted color.
 */
const unpaintedInFoals = {
  'American Miniature Horse': /Cremello|Perlino|Smoky Cream|Ivory/,
};

/** The picture a foal must have, from its color name alone. */
function expectedFoalPicture(breedName, folder, phenotype) {
  return unpaintedInFoals[breedName]?.test(phenotype.colorName)
    ? defaultHorseImageUrl
    : expectedPicture(breedName, folder, phenotype);
}

const bayDunGenotype = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'D/nd2',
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

describe('coat portrait persistence (Equoria-de7ts)', () => {
  const cleanup = createCleanupTracker();
  const userIds = [];
  const breedIds = {};

  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');

  async function fixtureUser(label, settings) {
    const user = await prisma.user.create({
      data: {
        email: `de7ts-${label}-${tag}@test.invalid`,
        username: `de7ts${label}${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Coat',
        lastName: 'Portrait',
        emailVerified: true,
        ...(settings && { settings }),
      },
      select: { id: true, email: true },
    });
    userIds.push(user.id);
    return user;
  }

  function horseFor(user, breedName, extra = {}) {
    return createHorse({
      name: `De7ts ${breedName} ${tag}`,
      age: 4,
      dateOfBirth: birthDateForAge(4),
      sex: 'Mare',
      breedId: breedIds[breedName],
      userId: user.id,
      ...extra,
    });
  }

  /** A foal of the two horses, born through the real foaling service and read back. */
  async function foalOf(user, sire, dam) {
    await prisma.horse.update({
      where: { id: dam.id },
      data: { inFoalSinceDate: birthDateForAge(1), pregnancySireId: sire.id, pregnancyFeedingsByTier: {} },
    });
    const { foal } = await createFoalFromPregnancy({ damId: dam.id, options: { userId: user.id } });
    return prisma.horse.findUniqueOrThrow({
      where: { id: foal.id },
      select: { breedId: true, damId: true, phenotype: true, imageUrl: true },
    });
  }

  beforeAll(async () => {
    for (const name of [...paintedBreeds.map(([breedName]) => breedName), 'Thoroughbred']) {
      const breed = await prisma.breed.findUnique({ where: { name }, select: { id: true } });
      if (!breed) {
        throw new Error(`Seeded breed "${name}" is missing; run npm run seed:breeds.`);
      }
      breedIds[name] = breed.id;
    }
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('the database Saddlebred profile is the seed file profile (one breed data set)', async () => {
    const file = join(here, '..', '..', '..', 'data', 'breeds', `${saddlebred}.txt`);
    const { profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), `${saddlebred}.txt`);
    const row = await prisma.breed.findUnique({
      where: { name: saddlebred },
      select: { breedGeneticProfile: true },
    });
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('createHorse stores the picture of the color, and the horse keeps it', async () => {
    const user = await fixtureUser('create');
    const phenotype = { colorName: 'Blood Bay', shade: 'standard' };
    const horse = await horseFor(user, saddlebred, { colorGenotype: bayDunGenotype, phenotype });
    expect(horse.imageUrl).toBe('/images/breeds/american_saddlebred/bloodbay.webp');

    const reread = await prisma.horse.findUnique({ where: { id: horse.id }, select: { imageUrl: true } });
    expect(reread.imageUrl).toBe(horse.imageUrl);
  }, 60000);

  it.each(paintedBreeds)(
    'a new %s and a foal of the breed get the picture of their own color',
    async (breedName, folder) => {
      const user = await fixtureUser(`born${folder.replace(/\W|images|breeds/g, '')}`);
      const sire = await horseFor(user, breedName, { sex: 'Stallion' });
      const dam = await horseFor(user, breedName);
      expect(sire.imageUrl).toBe(expectedPicture(breedName, folder, sire.phenotype));
      expect(dam.imageUrl).toBe(expectedPicture(breedName, folder, dam.phenotype));

      const stored = await foalOf(user, sire, dam);
      expect(stored).toMatchObject({ breedId: breedIds[breedName], damId: dam.id });
      expect(stored.imageUrl).toBe(expectedFoalPicture(breedName, folder, stored.phenotype));
    },
    60000,
  );

  it('a foal of a painted color is always expected to have its painting', () => {
    for (const [breedName, folder] of paintedBreeds) {
      for (const colorName of Object.keys(coatImages[breedName].colors)) {
        expect([breedName, colorName, expectedFoalPicture(breedName, folder, { colorName })]).toEqual([
          breedName,
          colorName,
          coatImageUrl(breedName, { colorName }),
        ]);
      }
    }
  });

  // Each parent has two equal copies of every gene that shows, so the foal's color is certain, whatever is drawn.
  // Cream Draft, owner ruling 2026-12-30 (Equoria-ivxf3): old contract, parents without Champagne had Chestnut,
  // Palomino or Cremello foals and two double Creams an Ivory Champagne one. New: the foal has Champagne and at
  // most one Cream.
  it.each([
    ['American Cream Draft', 'n/n', 'n/n', 'Ch/Ch', /^Gold Champagne$/, 'americanCreamDraft/goldchampagne.webp'],
    [
      'American Cream Draft',
      'Cr/Cr',
      'n/n',
      'Ch/Ch',
      /^Gold Cream Champagne$/,
      'americanCreamDraft/goldcreamchampagne.webp',
    ],
    ['American Cream Draft', 'n/n', 'n/n', 'n/n', /^Gold Champagne$/, 'americanCreamDraft/goldchampagne.webp'],
    [
      'American Cream Draft',
      'Cr/Cr',
      'n/n',
      'n/n',
      /^Gold Cream Champagne$/,
      'americanCreamDraft/goldcreamchampagne.webp',
    ],
    [
      'American Cream Draft',
      'Cr/Cr',
      'Cr/Cr',
      'n/n',
      /^Gold Cream Champagne$/,
      'americanCreamDraft/goldcreamchampagne.webp',
    ],
    [
      'American Cream Draft',
      'Cr/Cr',
      'Cr/Cr',
      'Ch/Ch',
      /^Gold Cream Champagne$/,
      'americanCreamDraft/goldcreamchampagne.webp',
    ],
    ['American Miniature Horse', 'Cr/Cr', 'Cr/Cr', 'n/n', /^Cremello$/, null],
  ])(
    'a %s foal, Cream %s by %s, Champagne %s, is %s and gets %s',
    async (breedName, sireCream, damCream, champagne, color, picture) => {
      const user = await fixtureUser(`foal${randomBytes(3).toString('hex')}`);
      const parent = (sex, cream) =>
        horseFor(user, breedName, {
          sex,
          colorGenotype: {
            ...bayDunGenotype,
            E_Extension: 'e/e',
            D_Dun: 'nd2/nd2',
            Cr_Cream: cream,
            Ch_Champagne: champagne,
          },
        });
      const stored = await foalOf(user, await parent('Stallion', sireCream), await parent('Mare', damCream));
      expect(stored.phenotype.colorName).toMatch(color);
      expect(stored.imageUrl).toBe(picture ? `/images/breeds/${picture}` : defaultHorseImageUrl);
    },
    60000,
  );

  it('keeps the column default for a color or breed with no portrait, and a chosen imageUrl', async () => {
    const user = await fixtureUser('fallback');
    const noPortrait = await horseFor(user, saddlebred, {
      colorGenotype: bayDunGenotype,
      phenotype: { colorName: 'Bay Dun', shade: 'standard' },
    });
    expect(noPortrait.imageUrl).toBe(defaultHorseImageUrl);

    const thoroughbred = await horseFor(user, 'Thoroughbred', {
      colorGenotype: bayDunGenotype,
      phenotype: { colorName: 'Blood Bay', shade: 'standard' },
    });
    expect(thoroughbred.imageUrl).toBe(defaultHorseImageUrl);

    const chosen = await horseFor(user, saddlebred, {
      colorGenotype: bayDunGenotype,
      phenotype: { colorName: 'Blood Bay', shade: 'standard' },
      imageUrl: '/images/breeds/american_saddlebred.png',
    });
    expect(chosen.imageUrl).toBe('/images/breeds/american_saddlebred.png');
  }, 60000);

  it('persists portraits for Seal Buckskin, Sable Cream Champagne, and Compound Dominant White', async () => {
    const user = await fixtureUser('new-saddlebred');
    for (const [colorName, expectedUrl] of [
      ['Seal Buckskin', '/images/breeds/american_saddlebred/sealbuckskin.webp'],
      ['Sable Cream Champagne', '/images/breeds/american_saddlebred/sablecreamchampagne.webp'],
      ['Compound Dominant White', '/images/breeds/american_saddlebred/compounddominantwhite.webp'],
    ]) {
      const horse = await horseFor(user, saddlebred, {
        colorGenotype: bayDunGenotype,
        phenotype: { colorName, shade: 'standard' },
      });
      expect(horse.imageUrl).toBe(expectedUrl);
      const reread = await prisma.horse.findUnique({
        where: { id: horse.id },
        select: { imageUrl: true },
      });
      expect(reread.imageUrl).toBe(expectedUrl);
    }
  }, 60000);

  it('the onboarding breed step gives the starter the chosen breed coat and its portrait', async () => {
    const user = await fixtureUser('onboard', { completedOnboarding: false, onboardingStep: 0 });
    // The registration horse: default breed, a coat rolled before any breed was picked.
    const starter = await horseFor(user, 'Thoroughbred', {
      colorGenotype: bayDunGenotype,
      phenotype: { colorName: 'Bay Dun', shade: 'standard' },
    });

    const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/auth/advance-onboarding')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseName: `Portrait ${tag}`, breedId: breedIds[saddlebred], gender: 'Mare' });
    expect(res.status).toBe(200);

    const after = await prisma.horse.findUnique({
      where: { id: starter.id },
      select: { breedId: true, colorGenotype: true, phenotype: true, imageUrl: true },
    });
    expect(after.breedId).toBe(breedIds[saddlebred]);
    expect(after.colorGenotype.D_Dun).toBe('nd2/nd2');
    expect(after.phenotype.colorName).not.toMatch(/dun|grulla/i);
    expect(after.imageUrl).toBe(coatImageUrl(saddlebred, after.phenotype) ?? defaultHorseImageUrl);
  }, 60000);
});
