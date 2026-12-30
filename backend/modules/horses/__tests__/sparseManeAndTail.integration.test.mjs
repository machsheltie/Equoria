/**
 * Sparse mane and tail on new horses of the five spotted breeds (owner rulings
 * Q-DESK-552 A and Q-DESK-830 A, Equoria-41k97): the real creation paths store
 * the feature in the horse's markings (phenotype.advancedMarkings) for those
 * breeds only; no other breed ever gets it. A foal inherits it from what its
 * parents show (Q-DESK-1315 A, Equoria-enm04).
 *
 * Paths covered: createHorseFromRequest (the POST /horses founder path, and with
 * parents), a bred foal (createFoalFromPregnancy) and createHorse given a parent
 * but no coat; the registration starter horse is in
 * auth/__tests__/starterHorseSparseManeAndTail.integration.test.mjs. Real database (equoria_test lane), real
 * services, no mocks. Fixtures are test-owned and removed by id, fail-loud.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { inheritMarkings } from '../services/markingGenerationService.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const spottedBreeds = ['Appaloosa', 'AraAppaloosa', 'Knabstrupper', 'Colorado Ranger', 'British Spotted Pony'];
const horseIds = [];
const userIds = [];
const cleanup = createCleanupTracker();
const breeds = {};
let owner;

const sparse = horse => horse.phenotype.advancedMarkings.sparseManeTailPresent;

async function createFounder(breedName, index) {
  const res = await createHorseFromRequest(
    {
      name: `Sparse ${tag} ${breedName.slice(0, 6)} ${index}`,
      breedId: breeds[breedName].id,
      age: 4,
      sex: 'Mare',
      gender: 'Mare',
    },
    owner.id,
  );
  expect(res.status).toBe(201);
  horseIds.push(res.body.data.id);
  return prisma.horse.findUniqueOrThrow({ where: { id: res.body.data.id } });
}

async function inFoalDam(breedName, label) {
  const profile = breeds[breedName].breedGeneticProfile;
  const sire = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `Sparse Sire ${label} ${tag}`,
      sex: 'Stallion',
      age: 6,
      breedId: breeds[breedName].id,
      userId: owner.id,
      colorGenotype: generateGenotype(profile),
    }),
  });
  horseIds.push(sire.id);
  const dam = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `Sparse Dam ${label} ${tag}`,
      sex: 'Mare',
      age: 6,
      breedId: breeds[breedName].id,
      userId: owner.id,
      colorGenotype: generateGenotype(profile),
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
    }),
  });
  horseIds.push(dam.id);
  return dam;
}

beforeAll(async () => {
  for (const name of [...spottedBreeds, 'Thoroughbred']) {
    const row = await prisma.breed.findUnique({ where: { name } });
    if (!row) {
      throw new Error(`Seeded breed "${name}" is missing; run npm run seed:breeds.`);
    }
    breeds[name] = row;
  }
  owner = await prisma.user.create({
    data: {
      email: `sparse-${tag}@test.invalid`,
      username: `sparse${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Sparse',
      lastName: 'Mane',
      emailVerified: true,
    },
  });
  userIds.push(owner.id);
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
  cleanup.add(
    () => prisma.horse.deleteMany({ where: { OR: [{ id: { in: horseIds } }, { userId: { in: userIds } }] } }),
    'horses',
  );
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
  await prisma.$disconnect();
}, 60000);

describe('founders made through the real creation path', () => {
  it('every spotted-breed horse records the feature as a yes or no', async () => {
    for (const name of spottedBreeds) {
      const horse = await createFounder(name, 0);
      expect(typeof sparse(horse)).toBe('boolean');
    }
  }, 60000);

  it('Appaloosa horses get it some of the time (60 horses; a miss is 0.75^60, about 3e-8)', async () => {
    let count = 0;
    for (let i = 1; i <= 60; i++) {
      if (sparse(await createFounder('Appaloosa', i))) {
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(60);
  }, 120000);

  it('a Thoroughbred never has the key at all', async () => {
    for (let i = 0; i < 10; i++) {
      const horse = await createFounder('Thoroughbred', i);
      expect(horse.phenotype.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
    }
  }, 60000);
});

// Old contract (Q-DESK-552 A, 830 A): never from their parents. New ruling
// (Q-DESK-1315 A): inherited, by one roll that no pair of parents makes certain.
describe('bred foals of the five breeds inherit it; other breeds never have it', () => {
  it('an Appaloosa foal (roll held at 0) has it; a Thoroughbred foal never does', async () => {
    const spottedDam = await inFoalDam('Appaloosa', 'a');
    const { foal: spottedFoal } = await createFoalFromPregnancy({
      damId: spottedDam.id,
      options: { userId: owner.id, rng: () => 0, sex: 'Filly' },
    });
    horseIds.push(spottedFoal.id);
    const storedSpotted = await prisma.horse.findUniqueOrThrow({ where: { id: spottedFoal.id } });
    expect(sparse(storedSpotted)).toBe(true);

    const plainDam = await inFoalDam('Thoroughbred', 't');
    const { foal: plainFoal } = await createFoalFromPregnancy({
      damId: plainDam.id,
      options: { userId: owner.id, rng: () => 0, sex: 'Filly' },
    });
    horseIds.push(plainFoal.id);
    const storedPlain = await prisma.horse.findUniqueOrThrow({ where: { id: plainFoal.id } });
    expect(storedPlain.phenotype.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
  }, 60000);

  it('an Appaloosa foal whose roll is held at the top lacks it, even when both parents have it', async () => {
    const dam = await inFoalDam('Appaloosa', 'p');
    const sire = await prisma.horse.findUniqueOrThrow({ where: { id: dam.pregnancySireId } });
    for (const parent of [sire, dam]) {
      await prisma.horse.update({
        where: { id: parent.id },
        data: {
          phenotype: {
            faceMarking: 'none',
            legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
            advancedMarkings: { sparseManeTailPresent: true },
            modifiers: {},
          },
        },
      });
    }
    const { foal } = await createFoalFromPregnancy({
      damId: dam.id,
      options: { userId: owner.id, rng: () => 0.99, sex: 'Filly' },
    });
    horseIds.push(foal.id);
    const stored = await prisma.horse.findUniqueOrThrow({ where: { id: foal.id } });
    expect(sparse(stored)).toBe(false);
  }, 60000);
});

/** A stored coat with the look, without it, or (undefined) from before it was recorded. */
const coat = sparseLook => ({
  colorName: 'Bay',
  faceMarking: 'star',
  legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'coronet', hindRight: 'none' },
  advancedMarkings: {
    bloodyShoulderPresent: false,
    snowflakePresent: false,
    frostPresent: false,
    bodyWhitePresent: false,
    ...(sparseLook === undefined ? {} : { sparseManeTailPresent: sparseLook }),
  },
  modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
});
const noCoat = Prisma.DbNull;
let pairCount = 0;

/** A stallion and a mare as rows; every pair has the same genes, so only what is passed here differs. */
async function parentPair({ sireBreed = 'Appaloosa', damBreed = 'Appaloosa', sireCoat, damCoat, inFoal = true }) {
  pairCount += 1;
  const make = async (sex, breedName, phenotype, more = {}) => {
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `Sparse ${sex} ${pairCount} ${tag}`,
        sex,
        age: 6,
        breedId: breeds[breedName].id,
        userId: owner.id,
        colorGenotype: generateGenotype(breeds[breedName].breedGeneticProfile, seededRng(sex === 'Mare' ? 51 : 52)),
        phenotype,
        ...more,
      }),
    });
    horseIds.push(horse.id);
    return horse;
  };
  const sire = await make('Stallion', sireBreed, sireCoat);
  const dam = await make('Mare', damBreed, damCoat, {
    ...(inFoal && {
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
    }),
  });
  return { sire, dam };
}

/** The foal of a new pair, read back, with every roll of the birth held at one number. */
async function foalAt(roll, pair) {
  const { sire, dam } = await parentPair(pair);
  const { foal } = await createFoalFromPregnancy({
    damId: dam.id,
    options: { userId: owner.id, rng: () => roll, sex: 'Filly' },
  });
  horseIds.push(foal.id);
  // Owned horses keep the look they have: a birth never rewrites a parent.
  for (const parent of [sire, dam]) {
    const now = await prisma.horse.findUniqueOrThrow({ where: { id: parent.id } });
    expect(now.phenotype).toEqual(parent.phenotype);
    expect(now.colorGenotype).toEqual(parent.colorGenotype);
  }
  return prisma.horse.findUniqueOrThrow({ where: { id: foal.id } });
}

describe('a real birth reads the look of both parents (Q-DESK-1315 A, Equoria-enm04)', () => {
  it.each([
    ['two sparse parents pass it on', 0.3, coat(true), coat(true), true],
    ['two full parents seldom have it', 0.1, coat(false), coat(false), false],
    ['a sparse sire counts', 0.4, coat(true), coat(false), true],
    ['a sparse dam counts the same', 0.4, coat(false), coat(true), true],
    ['one sparse parent is less than two', 0.5, coat(true), coat(false), false],
    ['no stored look counts as an average horse, beside a sparse dam', 0.5, noCoat, coat(true), true],
    ['no stored look counts as an average horse, beside a sparse sire', 0.5, coat(true), noCoat, true],
    ['no stored look counts as an average horse, beside a full dam', 0.2, noCoat, coat(false), false],
    ['no stored look counts as an average horse, beside a full sire', 0.1, coat(false), noCoat, true],
    ['parents from before the look was recorded count as full', 0.1, coat(undefined), coat(undefined), false],
  ])(
    '%s (rolls held at %d)',
    async (_, roll, sireCoat, damCoat, expected) => {
      expect(sparse(await foalAt(roll, { sireCoat, damCoat }))).toBe(expected);
    },
    60000,
  );

  it('an old pregnancy by a sire of another breed: the foal is of its dam’s breed, the sire counts as full', async () => {
    const pair = { sireBreed: 'Thoroughbred', sireCoat: coat(undefined), damCoat: coat(true) };
    const lower = await foalAt(0.4, pair);
    const higher = await foalAt(0.5, pair);
    expect(lower.breedId).toBe(breeds.Appaloosa.id);
    expect(sparse(lower)).toBe(true);
    expect(sparse(higher)).toBe(false);
  }, 60000);

  it('an old pregnancy of a mare of another breed by a sparse sire: no such look at all', async () => {
    const foal = await foalAt(0, {
      damBreed: 'Thoroughbred',
      sireCoat: coat(true),
      damCoat: coat(undefined),
    });
    expect(foal.breedId).toBe(breeds.Thoroughbred.id);
    expect(foal.phenotype.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
  }, 60000);
});

describe('nothing else about a birth moves (Equoria-enm04)', () => {
  const statNames = [
    'precision',
    'strength',
    'speed',
    'stamina',
    'agility',
    'balance',
    'intelligence',
    'flexibility',
    'obedience',
    'focus',
  ];

  /** Four births in a row, every roll from one seeded source; each foal with its parents and its rolls. */
  async function birthsInARow(sireCoat, damCoat) {
    const source = seededRng(61001);
    const rolls = [];
    const rng = () => {
      rolls.push(source());
      return rolls.at(-1);
    };
    const births = [];
    for (let i = 0; i < 4; i++) {
      const { sire, dam } = await parentPair({ sireCoat, damCoat });
      const start = rolls.length;
      const { foal } = await createFoalFromPregnancy({
        damId: dam.id,
        options: {
          userId: owner.id,
          rng,
          coatRng: seededRng(61100 + i),
          conformationRng: seededRng(61200 + i),
        },
      });
      horseIds.push(foal.id);
      const stored = await prisma.horse.findUniqueOrThrow({ where: { id: foal.id } });
      births.push({ sire, dam, stored, rolls: rolls.slice(start) });
    }
    return births;
  }

  /** The foal but for its look: sex, genes, coat, discipline, conformation and stats. */
  function restOf({ stored }) {
    const { sparseManeTailPresent: _look, ...advancedMarkings } = stored.phenotype.advancedMarkings;
    return {
      sex: stored.sex,
      colorGenotype: stored.colorGenotype,
      phenotype: { ...stored.phenotype, advancedMarkings },
      disciplineScores: stored.disciplineScores,
      conformationScores: stored.conformationScores,
      stats: statNames.map(name => stored[name]),
    };
  }

  it('births in a row from one source differ only in the look, whatever the parents show', async () => {
    const fullFamily = await birthsInARow(coat(false), coat(false));
    const sparseFamily = await birthsInARow(coat(true), coat(true));
    const profile = breeds.Appaloosa.breedGeneticProfile;
    sparseFamily.forEach((birth, i) => {
      expect(restOf(birth)).toEqual(restOf(fullFamily[i]));
      expect(birth.rolls).toEqual(fullFamily[i].rolls);
    });

    // The order of the rolls, as before the ruling: the genes, every other marking, the one roll of
    // the look, then the sex. Rolled again here from the same numbers, so a later change of the
    // breed's own data cannot disturb the proof.
    for (const { sire, dam, stored, rolls } of [...fullFamily, ...sparseFamily]) {
      let used = 0;
      const again = () => rolls[used++];
      const genes = inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, profile, again);
      expect(stored.colorGenotype).toEqual(genes);
      const markings = inheritMarkings(
        sire.phenotype,
        dam.phenotype,
        profile,
        stored.phenotype.colorName,
        again,
        genes,
        { sire: sire.colorGenotype, dam: dam.colorGenotype },
      );
      const { sparseManeTailPresent: look, ...others } = stored.phenotype.advancedMarkings;
      expect(others).toEqual(markings.advancedMarkings);
      expect(stored.phenotype.legMarkings).toEqual(markings.legMarkings);
      expect(typeof look).toBe('boolean');
      used += 1; // the roll of the look
      expect(stored.sex).toBe(again() < 0.5 ? 'Filly' : 'Colt');
    }
  }, 120000);
});

describe('the creation services read the parents too (Equoria-enm04)', () => {
  /** Holds Math.random, the random source of these paths, at one number for one call. */
  async function withRandomHeldAt(value, make) {
    const usual = Math.random;
    Math.random = () => value;
    try {
      return await make();
    } finally {
      Math.random = usual;
    }
  }

  const readBack = async id => {
    horseIds.push(id);
    return sparse(await prisma.horse.findUniqueOrThrow({ where: { id } }));
  };

  async function requested(roll, parents) {
    const res = await withRandomHeldAt(roll, () =>
      createHorseFromRequest(
        {
          name: `Sparse Req ${tag}`,
          breedId: breeds.Appaloosa.id,
          age: 0,
          sex: 'Filly',
          gender: 'Filly',
          ...parents,
        },
        owner.id,
      ),
    );
    expect(res.status).toBe(201);
    return readBack(res.body.data.id);
  }

  async function createdWithoutCoat(roll, parents) {
    const horse = await withRandomHeldAt(roll, () =>
      createHorse({
        name: `Sparse Bare ${tag}`,
        age: 0,
        breedId: breeds.Appaloosa.id,
        sex: 'Filly',
        dateOfBirth: new Date().toISOString(),
        userId: owner.id,
        ...parents,
      }),
    );
    return readBack(horse.id);
  }

  it.each([
    ['createHorseFromRequest', requested],
    ['createHorse without a coat', createdWithoutCoat],
  ])(
    '%s: two parents, one parent, a parent with no stored look, no parents',
    async (_, make) => {
      const sparsePair = await parentPair({ sireCoat: coat(true), damCoat: coat(true), inFoal: false });
      const fullPair = await parentPair({ sireCoat: coat(false), damCoat: coat(false), inFoal: false });
      const bare = await parentPair({ sireCoat: noCoat, damCoat: noCoat, inFoal: false });

      expect(await make(0.3, { sireId: sparsePair.sire.id, damId: sparsePair.dam.id })).toBe(true);
      expect(await make(0.1, { sireId: fullPair.sire.id, damId: fullPair.dam.id })).toBe(false);
      expect(await make(0.4, { sireId: sparsePair.sire.id, damId: fullPair.dam.id })).toBe(true);
      expect(await make(0.4, { sireId: fullPair.sire.id, damId: sparsePair.dam.id })).toBe(true);

      expect(await make(0.5, { sireId: sparsePair.sire.id })).toBe(true);
      expect(await make(0.5, { damId: sparsePair.dam.id })).toBe(true);
      expect(await make(0.2, { sireId: fullPair.sire.id })).toBe(false);
      expect(await make(0.2, { damId: fullPair.dam.id })).toBe(false);

      expect(await make(0.5, { sireId: bare.sire.id, damId: sparsePair.dam.id })).toBe(true);
      expect(await make(0.2, { sireId: fullPair.sire.id, damId: bare.dam.id })).toBe(false);

      // A new horse without parents keeps the breed's own share (Q-DESK-830 A).
      expect(await make(0.2, {})).toBe(true);
      expect(await make(0.3, {})).toBe(false);
    },
    120000,
  );
});
