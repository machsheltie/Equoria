/**
 * Players with Premium Tokens, horses with a birth record, and the real purchase request, for
 * the tests of buying a new shade (Equoria-li9s4.5). Real app, real database, no mocks.
 */

import { randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { coatImages } from '../data/coatImages.mjs';
import {
  legacyPigmentEvidence,
  realizedPigmentScoresOf,
} from '../services/appearancePigmentRecord.mjs';
import { buildBreedSeedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { familyShadeNames } from '../services/coatColorNaming.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { greyColorNames } from '../services/phenotypeCalculationService.mjs';

const origin = 'http://localhost:3000';

/** Q-DESK-1216, written out here so that a changed price fails. */
export const shadePrice = 4;

export const bayGenes = { ...fixtureColor().colorGenotype, E_Extension: 'E/e', A_Agouti: 'A/a' };

/** A coat as a birth stores it. `shade: null` leaves the key out. */
export const coat = (colorName, shade = 'standard') => ({
  colorName,
  ...(shade !== null && { shade }),
  modifiers: { isSooty: false, hasPangare: false, isFlaxen: false, isRabicano: false },
  faceMarking: 'star',
  legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
});

/** True when the hidden pigment part is one the shade `colorName` can have. */
export function pigmentFits({ pigment }, colorName) {
  const scores = realizedPigmentScoresOf(pigment);
  const bounds = Object.entries(legacyPigmentEvidence({ phenotype: { colorName } }).bounds);
  if (bounds.length === 0) {
    throw new Error(`"${colorName}" says nothing about the pigment part, so it proves nothing.`);
  }
  return bounds.every(([axis, [low, high]]) => scores[axis] >= low && scores[axis] <= high);
}

export async function breedNamed(name) {
  const breed = await prisma.breed.findUnique({ where: { name } });
  if (!breed) {
    throw new Error(`Seeded breed "${name}" is missing; run npm run seed:breeds.`);
  }
  return breed;
}

/** The whole hidden record a horse of this breed gets at birth for this coat. */
export function birthRecord({ breedGeneticProfile: profile }, phenotype, colorGenotype = bayGenes) {
  return buildBreedSeedTendencyRecord({
    breedMeans: profile.appearanceTendencyMeans,
    rabicanoPrevalence: profile.booleanModifiersPrevalence?.rabicano,
    pigmentPriorScores: profile.pigmentPriorScores,
    markingBias: profile.markingBias,
    hairPriorScores: profile.hairPriorScores,
    colorGenotype,
    phenotype,
    rng: seededRng(7),
  });
}

/** The shade names of one color that this breed comes in. Wild Bay is never one of them. */
function namesTheBreedHas({ alleleWeights, shadeBias }, color) {
  if (color === 'Grey') {
    const turnsGrey = Object.entries(alleleWeights?.G_Gray ?? {}).some(
      ([pair, weight]) => pair.includes('G') && weight > 0,
    );
    return turnsGrey ? [...new Set(greyColorNames)] : [];
  }
  return Object.entries(familyShadeNames[color])
    .filter(([shade]) => shadeBias?.[color]?.[shade] > 0)
    .flatMap(([, named]) => named)
    .filter(name => name !== familyShadeNames.Bay.wild);
}

/**
 * A breed, a shade a horse of it is born in, and another of its shades that has no picture yet.
 * Read from the breeds and the picture list as they are now, so that a new painting moves the
 * example on. Deliberately does not ask the shop's own offer code.
 *
 * @param {'Bay'|'Grey'} color
 */
export async function unpaintedShade(color) {
  const breeds = await prisma.breed.findMany({ orderBy: { name: 'asc' } });
  for (const { name: breedName, breedGeneticProfile } of breeds) {
    const names = namesTheBreedHas(breedGeneticProfile ?? {}, color);
    const painted = coatImages[breedName]?.colors ?? {};
    const wanted = names.find(name => !Object.hasOwn(painted, name));
    const born = names.find(name => name !== wanted);
    if (wanted && born) {
      return { breedName, born, wanted };
    }
  }
  throw new Error(
    `Every ${color} shade of every seeded breed has a picture, so there is no example left of ` +
      'a shade refused for having none.',
  );
}

/** The balance as the wallet has it: that of the player's newest row. */
async function balanceOf(userId) {
  const newest = await prisma.premiumTokenEntry.findFirst({
    where: { userId },
    orderBy: { entryNumber: 'desc' },
  });
  return newest?.balanceAfter ?? 0;
}

/** Everything a purchase could change, read fresh. */
export const stored = async (player, horseId) => ({
  horse: await prisma.horse.findUnique({ where: { id: horseId } }),
  birthShade: await prisma.horseBirthShade.findUnique({ where: { horseId } }),
  balance: await balanceOf(player.id),
  entries: await prisma.premiumTokenEntry.count({ where: { userId: player.id } }),
});

export function shadeShop(prefix) {
  const rows = schemaRows(prefix);

  /** The first row of a new player's wallet. */
  const giveTokens = (userId, amount) =>
    prisma.premiumTokenEntry.create({
      data: {
        userId,
        entryNumber: 1,
        type: 'grant',
        source: 'shadeTest',
        change: amount,
        balanceAfter: amount,
        operationKey: `shadeTest:${tag()}`,
        details: {},
      },
    });

  return {
    rows,
    /** A player with this many tokens (and coins). */
    async player(tokens = 10, money = 0) {
      const player = await rows.player();
      if (tokens > 0) {
        await giveTokens(player.id, tokens);
      }
      if (money > 0) {
        await prisma.user.update({ where: { id: player.id }, data: { money } });
      }
      return player;
    },
    /** A horse as it was born, in one coat, with its picture and its hidden record. */
    async horse(owner, colorName, { breedName = 'Morgan', shade, ...extra } = {}) {
      const breed = await breedNamed(breedName);
      const phenotype = coat(colorName, shade);
      const picture = coatImageUrl(breedName, phenotype);
      return rows.horse({
        userId: owner.id,
        breedId: breed.id,
        colorGenotype: bayGenes,
        phenotype,
        appearanceTendencies: birthRecord(breed, phenotype),
        ...(picture && { imageUrl: picture }),
        ...extra,
      });
    },
    async cleanUp() {
      const cleanup = createCleanupTracker();
      const players = { in: rows.ids.users };
      cleanup.add(
        () => prisma.notification.deleteMany({ where: { userId: players } }),
        'notifications',
      );
      cleanup.add(() => prisma.horseSale.deleteMany({ where: { sellerId: players } }), 'sales');
      cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: players } }), 'coins');
      await cleanup.run();
      await rows.cleanUp();
    },
  };
}

/** A signed-in POST (or another `method`). `headers` with an undefined value are left out. */
export async function post(
  player,
  path,
  body,
  { headers = {}, csrf = true, method = 'post' } = {},
) {
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  const fetched = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const client = request(app);
  const call = client[method](`/api/v1${path}`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', fetched.cookieHeader);
  if (csrf) {
    call.set('X-CSRF-Token', fetched.csrfToken);
  }
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined) {
      call.set(name, value);
    }
  }
  return call.send(body);
}

/** One press of the button. `key: null` sends none; `price` is what the button showed. */
export function buy(
  player,
  horseId,
  colorName,
  { key = randomUUID(), price = shadePrice, csrf } = {},
) {
  return post(
    player,
    `/premium-shop/horses/${horseId}/shade`,
    { colorName, price },
    { csrf, headers: { 'Idempotency-Key': key ?? undefined } },
  );
}
