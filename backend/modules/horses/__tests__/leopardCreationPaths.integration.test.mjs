/**
 * Every way the game makes a horse gives a leopard horse a pattern its genes allow, once, with the family record its
 * own foals need (Equoria-yew2m, the approved LP dosage plan, R2 and T7; owner ruling Q-DESK-1252): the starter of a
 * new account, the starter chosen in the wizard, the Horse Trader, the horse-creation service, foaling, and
 * the safety net of createHorse for a caller that brings no coat.
 *
 * Equoria-2kyao, owner ruling Q-DESK-1284 A: each way can also give a Near Leopard and a Peacock Leopard.
 *
 * Real database, real app, real auth. Which names fit which genes is written by hand in leopardSpellings.mjs. The
 * starters and Trader horses are rolled by the game's own random source, so each check makes horses until it has met a
 * leopard one. Fixtures are this file's own, removed by user.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { createLeopardOwner, createLeopardParent, readyToFoal, twoCopyGenes } from './leopardFamilyFixtures.mjs';
import { madeWithNameRoll, nameRolls } from './chosenCoatRolls.mjs';
import { copiesIn, thirteenNames, namesByLpCopies } from './leopardSpellings.mjs';

// The real function of the registration route, loaded as tenStatCutoverDeploy1.integration.test.mjs loads it.
const { createStarterHorseForNewUser } = await import('../../auth/services/onboardingService.mjs');

const tag = randomBytes(4).toString('hex');
const origin = 'http://localhost:3000';
const neutral = { version: 1, familyWhite: 0 };
const cleanup = createCleanupTracker();
const userIds = [];
let accounts = 0;
let owner;
let breedId;
let breedGeneticProfile;

async function account(extra = {}) {
  accounts += 1;
  const user = await createLeopardOwner(`paths${tag}n${accounts}`, extra);
  userIds.push(user.id);
  return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

async function post({ token }, path, body) {
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const stored = id =>
  prisma.horse.findUniqueOrThrow({ where: { id }, select: { id: true, phenotype: true, colorGenotype: true } });
const horsesOf = userId => prisma.horse.findMany({ where: { userId }, select: { id: true }, orderBy: { id: 'asc' } });

/** The stored name fits the stored genes, and the record is there exactly when a founder's coat shows a pattern. */
function expectFounderCoat({ colorGenotype, phenotype }) {
  if (thirteenNames.includes(phenotype.colorName)) {
    expect(namesByLpCopies[copiesIn(colorGenotype.LP_LeopardComplex)]).toContain(phenotype.colorName);
    expect(phenotype.leopardFamily).toEqual(neutral);
    return true;
  }
  expect(phenotype).not.toHaveProperty('leopardFamily');
  return false;
}

/** The page shows the stored name and shade every time, and looking changes nothing stored. */
async function expectKept(horse, { token }) {
  for (let look = 0; look < 2; look++) {
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin);
    expect(res.status).toBe(200);
    expect(res.body.data.phenotype).toMatchObject({
      colorName: horse.phenotype.colorName,
      shade: horse.phenotype.shade,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/leopardFamily|familyWhite/);
  }
  expect(await stored(horse.id)).toEqual(horse);
}

/** Makes horses until one shows a leopard pattern, checks every one, and gives that one back. */
async function firstLeopard(make, most) {
  for (let i = 0; i < most; i++) {
    const horse = await stored(await make(i));
    if (expectFounderCoat(horse)) {
      return horse;
    }
  }
  throw new Error(`No leopard horse among ${most}.`);
}

beforeAll(async () => {
  breedId = (await prisma.breed.findUniqueOrThrow({ where: { name: 'Appaloosa' }, select: { id: true } })).id;
  // Read as the game reads it.
  [{ breedGeneticProfile }] = await prisma.$queryRaw`SELECT "breedGeneticProfile" FROM breeds WHERE id = ${breedId}`;
  owner = await account({ money: 1000000 });
}, 60000);

afterAll(async () => {
  const mine = { userId: { in: userIds } };
  cleanup.add(() => prisma.notification.deleteMany({ where: mine }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { ...mine, age: 0 } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: mine }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
}, 60000);

describe('horses without parents', () => {
  it('the starter of a new account', async () => {
    const player = await account();
    // Rare here: far fewer are needed than this, and the end is only there so a fault cannot run for ever.
    const leopard = await firstLeopard(async made => {
      await createStarterHorseForNewUser(player);
      const horses = await horsesOf(player.id);
      expect(horses).toHaveLength(made + 1);
      return horses.at(-1).id;
    }, 1500);
    await expectKept(leopard, player);
  }, 180000);

  it('the starter chosen in the wizard', async () => {
    let player;
    const leopard = await firstLeopard(async () => {
      player = await account({ settings: { completedOnboarding: false, onboardingStep: 0 } });
      const res = await post(player, '/api/v1/auth/advance-onboarding', {
        horseName: 'Leopard Starter',
        breedId,
        gender: 'Mare',
      });
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toMatch(/leopardFamily|familyWhite/);
      const horses = await horsesOf(player.id);
      expect(horses).toHaveLength(1);
      return horses[0].id;
    }, 60);
    await expectKept(leopard, player);
  }, 120000);

  it('a horse from the Horse Trader', async () => {
    const leopard = await firstLeopard(async () => {
      const res = await post(owner, '/api/v1/marketplace/store/buy', { breedId, sex: 'Mare' });
      expect(res.status).toBe(201);
      expect(JSON.stringify(res.body)).not.toMatch(/leopardFamily|familyWhite/);
      return res.body.data.horse.id;
    }, 60);
    await expectKept(leopard, owner);
  }, 120000);

  it('a horse from the horse-creation service', async () => {
    const leopard = await firstLeopard(async made => {
      const name = `leopard-${tag}-direct${made}`;
      const { status } = await createHorseFromRequest({ breedId, name, sex: 'Mare', age: 3 }, owner.id);
      expect(status).toBe(201);
      return (await prisma.horse.findFirstOrThrow({ where: { userId: owner.id, name }, select: { id: true } })).id;
    }, 60);
    await expectKept(leopard, owner);
  }, 120000);
});

describe('every way can give the two new names (Equoria-2kyao, Q-DESK-1284 A)', () => {
  const lastOf = async userId => stored((await horsesOf(userId)).at(-1).id);
  const ways = {
    'the starter of a new account': {
      profile: () => null,
      make: async () => {
        const player = await account();
        await createStarterHorseForNewUser(player);
        return { player, horse: await lastOf(player.id) };
      },
    },
    'the starter chosen in the wizard': {
      profile: () => breedGeneticProfile,
      make: async () => {
        const player = await account({ settings: { completedOnboarding: false, onboardingStep: 0 } });
        const body = { horseName: 'Leopard Starter', breedId, gender: 'Mare' };
        expect((await post(player, '/api/v1/auth/advance-onboarding', body)).status).toBe(200);
        return { player, horse: await lastOf(player.id) };
      },
    },
    'the Horse Trader': {
      profile: () => breedGeneticProfile,
      make: async () => {
        // The Trader names its horse on a roll too and draws again for a name that is taken, which takes one roll more
        // before the genes. A horse bought on the same rolls as another would meet that, so the earlier ones go first.
        await prisma.horse.deleteMany({ where: { userId: owner.id, name: { startsWith: 'Appaloosa #' } } });
        const res = await post(owner, '/api/v1/marketplace/store/buy', { breedId, sex: 'Mare' });
        expect(res.status).toBe(201);
        return { player: owner, horse: await stored(res.body.data.horse.id) };
      },
    },
    'the horse-creation service': {
      profile: () => breedGeneticProfile,
      make: async () => {
        const name = `leopard-${tag}-chosen${randomBytes(4).toString('hex')}`;
        const { status, body } = await createHorseFromRequest({ breedId, name, sex: 'Mare', age: 3 }, owner.id);
        expect(status).toBe(201);
        return { player: owner, horse: await stored(body.data.id) };
      },
    },
  };

  it.each(Object.keys(ways).flatMap(way => ['Near Leopard', 'Peacock Leopard'].map(name => [way, name])))(
    '%s: %s, stored once',
    async (way, name) => {
      let player;
      const horse = await madeWithNameRoll(ways[way].profile(), nameRolls[name], async () => {
        const made = await ways[way].make();
        ({ player } = made);
        return made.horse;
      });
      expect(horse.phenotype.colorName).toBe(name);
      expectFounderCoat(horse);
      await expectKept(horse, player);
    },
    60000,
  );
});

describe('horses with parents', () => {
  /** A Fewspot Leopard and a Snowcap made after the ruling: with two copies and no PATN1 they pass on 1 and 0.3. */
  const lean = 0.65;
  const parents = async (label, client) => {
    const family = { breedId, userId: owner.id, familyWhite: 0, client };
    const sire = await createLeopardParent({
      ...family,
      name: `leopard-${tag}-${label}Sire`,
      sex: 'Stallion',
      colorName: 'Fewspot Leopard',
    });
    const dam = await createLeopardParent({
      ...family,
      name: `leopard-${tag}-${label}Dam`,
      sex: 'Mare',
      colorName: 'Snowcap',
      extra: readyToFoal(sire.id, `leopard-${tag}-${label}Foal`),
    });
    return { sire, dam };
  };
  const expectFamily = ({ colorGenotype, phenotype }, familyWhite) => {
    expect(namesByLpCopies[copiesIn(colorGenotype.LP_LeopardComplex)]).toContain(phenotype.colorName);
    expect(phenotype.leopardFamily).toEqual({ version: 1, familyWhite: expect.closeTo(familyWhite, 10) });
  };

  it('a foal', async () => {
    const { dam } = await parents('born');
    const { foal } = await createFoalFromPregnancy({ damId: dam.id, options: {} });
    const born = await stored(foal.id);
    expectFamily(born, lean);
    await expectKept(born, owner);
  }, 60000);

  it('a foal whose maker hands over no coat rolls is rolled all the same', async () => {
    const { dam } = await parents('noRolls');
    const { foal } = await createFoalFromPregnancy({ damId: dam.id, options: { coatRng: null } });
    expectFamily(await stored(foal.id), lean);
  }, 60000);

  it('a horse from the horse-creation service with one known parent', async () => {
    const { sire, dam } = await parents('single');
    const make = (label, known) =>
      createHorseFromRequest({ breedId, name: `leopard-${tag}-${label}`, sex: 'Mare', age: 0, ...known }, owner.id);
    // The known parent counts, the other leans neither way: half of what the sire (1) or the dam (0.3) passes on.
    for (const [label, known, familyWhite] of [
      ['sireOnly', { sireId: sire.id }, 0.5],
      ['damOnly', { damId: dam.id }, 0.15],
    ]) {
      const { status, body } = await make(label, known);
      expect(status).toBe(201);
      const { phenotype } = await stored(body.data.id);
      expect([label, phenotype.leopardFamily]).toEqual([
        label,
        { version: 1, familyWhite: expect.closeTo(familyWhite, 10) },
      ]);
    }
    // A single parent meets the same rules as two do.
    const stranger = await account();
    const theirs = await createLeopardParent({
      name: `leopard-${tag}-theirs`,
      sex: 'Stallion',
      colorName: 'Snowcap',
      breedId,
      userId: stranger.id,
    });
    for (const [known, status, message] of [
      [{ sireId: theirs.id }, 404, 'Sire not found'],
      [{ damId: theirs.id }, 404, 'Dam not found'],
      [{ sireId: dam.id }, 400, 'Sire must be a stallion'],
      [{ damId: sire.id }, 400, 'Dam must be a mare'],
    ]) {
      expect(await make('refused', known)).toEqual({ status, body: { success: false, message } });
    }
  }, 60000);

  const withoutCoat = (label, extra) => ({
    name: `leopard-${tag}-${label}`,
    sex: 'Mare',
    age: 0,
    dateOfBirth: new Date(),
    breedId,
    userId: owner.id,
    ...extra,
  });

  it('a horse whose maker brings its genes but no coat, with known parents and without', async () => {
    const { sire, dam } = await parents('net');
    const known = await createHorse(
      withoutCoat('known', { sireId: sire.id, damId: dam.id, colorGenotype: twoCopyGenes() }),
    );
    const oneKnown = await createHorse(withoutCoat('oneKnown', { sireId: sire.id, colorGenotype: twoCopyGenes() }));
    const orphan = await createHorse(withoutCoat('orphan', { colorGenotype: twoCopyGenes() }));
    for (const [horse, familyWhite] of [
      [known, lean],
      [oneKnown, 0.5],
      [orphan, 0],
    ]) {
      const made = await stored(horse.id);
      expectFamily(made, familyWhite);
      await expectKept(made, owner);
    }
  }, 60000);

  it('parents made in the same transaction are read there', async () => {
    const id = await prisma.$transaction(
      async tx => {
        const { sire, dam } = await parents('same', tx);
        const horse = await createHorse(
          withoutCoat('same', { sireId: sire.id, damId: dam.id, colorGenotype: twoCopyGenes() }),
          tx,
        );
        return horse.id;
      },
      { timeout: 30000 },
    );
    expectFamily(await stored(id), lean);
  }, 60000);

  it('a horse whose maker brings neither genes nor coat', async () => {
    const leopard = await firstLeopard(
      async made => (await createHorse(withoutCoat(`none${made}`, { age: 3 }))).id,
      60,
    );
    await expectKept(leopard, owner);
  }, 60000);
});
