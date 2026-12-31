/**
 * Seal Brown's seven shades against the real database (owner ruling 2026-12-08,
 * Equoria-yi7o2).
 *
 *   1. One breed data set: the database profiles of the two breeds that can be
 *      seal brown (American Saddlebred, Morgan) are their seed files, the
 *      new Seal Brown shade weights included.
 *   2. Rolling from the database profile reaches Black, Mahogany and Chocolate
 *      Seal Brown; createHorse stores the name, and a Saddlebred gets that
 *      shade's own portrait (Equoria-fowzj).
 *   3. A player reading the horse sees the authored name, never a shade code
 *      word, and the marketplace color list offers the three new names.
 *   4. A horse that already had an old Seal Brown name keeps its name, shade and
 *      portrait.
 *
 * Real app, real DB (equoria_test), real auth, no mocks. Cleanup is scoped to
 * this file's rows.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const tag = randomBytes(5).toString('hex');
const saddlebred = 'American Saddlebred';
const morgan = 'Morgan';
const newNames = ['Black Seal Brown', 'Mahogany Seal Brown', 'Chocolate Seal Brown'];
const portraitFolder = '/images/breeds/american_saddlebred';
// Owner ruling 2026-12-23 (Equoria-6877c; authorises this change). Old: blacksealbrown1.webp. New: one picture per
// color, blacksealbrown.webp.
const sealBrownPortraits = {
  'Black Seal Brown': 'blacksealbrown',
  'Mahogany Seal Brown': 'mahoganysealbrown',
  'Chocolate Seal Brown': 'chocolatesealbrown',
};

function seedProfile(breedName) {
  const file = join(here, '..', '..', '..', 'data', 'breeds', `${breedName}.txt`);
  return parseBreedSourceFile(readFileSync(file, 'utf8'), `${breedName}.txt`).profile;
}

describe('Seal Brown shades in the real database (Equoria-yi7o2)', () => {
  const cleanup = createCleanupTracker();
  const userIds = [];
  const breeds = {};
  let owner;

  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');

  beforeAll(async () => {
    for (const name of [saddlebred, morgan]) {
      const row = await prisma.breed.findUnique({
        where: { name },
        select: { id: true, breedGeneticProfile: true },
      });
      if (!row) {
        throw new Error(`Seeded breed "${name}" is missing; run npm run seed:breeds.`);
      }
      breeds[name] = row;
    }
    owner = await prisma.user.create({
      data: {
        email: `yi7o2-${tag}@test.invalid`,
        username: `yi7o2${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Seal',
        lastName: 'Brown',
        emailVerified: true,
      },
      select: { id: true, email: true },
    });
    userIds.push(owner.id);
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  /** The first seal-based horse the DB profile rolls for each new shade name. */
  function rollNewShadesFromDb(breedName, seed) {
    const profile = breeds[breedName].breedGeneticProfile;
    const rng = seededRng(seed);
    const found = new Map();
    for (let i = 0; i < 2000 && found.size < newNames.length; i++) {
      const colorGenotype = {
        ...generateGenotype(profile, rng),
        E_Extension: 'E/e',
        A_Agouti: 'At/a',
        Cr_Cream: 'n/n',
        G_Gray: 'g/g',
        Rn_Roan: 'rn/rn',
      };
      const phenotype = calculateBreedPhenotype(colorGenotype, profile, rng);
      if (newNames.includes(phenotype.colorName) && !found.has(phenotype.colorName)) {
        found.set(phenotype.colorName, { colorGenotype, phenotype });
      }
    }
    return found;
  }

  function horseFor(breedName, label, extra) {
    return createHorse({
      name: `Yi7o2 ${label} ${tag}`,
      age: 4,
      dateOfBirth: birthDateForAge(4),
      sex: 'Mare',
      breedId: breeds[breedName].id,
      userId: owner.id,
      ...extra,
    });
  }

  async function readAsOwner(horseId) {
    const token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    const res = await request(app).get(`/api/v1/horses/${horseId}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    return res.body.data;
  }

  it.each([saddlebred, morgan])('the %s database profile is its seed file, Seal Brown shades included', name => {
    const seed = seedProfile(name);
    expect(breeds[name].breedGeneticProfile.shadeBias['Seal Brown']).toEqual(seed.shadeBias['Seal Brown']);
    expect(breeds[name].breedGeneticProfile).toEqual(seed);
  });

  it('a Saddlebred rolled from the database profile can be each new shade, and gets its own portrait', async () => {
    const found = rollNewShadesFromDb(saddlebred, 20261208);
    expect([...found.keys()].sort()).toEqual([...newNames].sort());
    for (const [colorName, color] of found) {
      const horse = await horseFor(saddlebred, colorName.replace(/ /g, ''), color);
      const stem = sealBrownPortraits[colorName];
      expect(horse.imageUrl).toBe(`${portraitFolder}/${stem}.webp`);

      const shown = await readAsOwner(horse.id);
      expect(shown.phenotype.colorName).toBe(colorName);
      expect(shown.phenotype.shade).toBe('standard');
      expect(shown.imageUrl).toBe(horse.imageUrl);
      expect(JSON.stringify(shown.phenotype)).not.toMatch(/"(black|mahogany|chocolate)"/);
    }
  }, 60000);

  it('a Morgan rolled from the database profile can be each new shade, and gets its own Morgan portrait', async () => {
    const found = rollNewShadesFromDb(morgan, 20261209);
    expect([...found.keys()].sort()).toEqual([...newNames].sort());
    for (const [colorName, color] of found) {
      const horse = await horseFor(morgan, colorName.replace(/ /g, ''), color);
      const stored = await prisma.horse.findUnique({
        where: { id: horse.id },
        select: { phenotype: true, imageUrl: true },
      });
      expect(stored.phenotype.colorName).toBe(colorName);
      expect(stored.imageUrl).toBe(`/images/breeds/morgan/${sealBrownPortraits[colorName]}.webp`);
    }
  }, 60000);

  it('a horse with an old Seal Brown name keeps its name, shade and portrait', async () => {
    const phenotype = { colorName: 'Dark Seal Brown', shade: 'standard' };
    const colorGenotype = {
      ...generateGenotype(breeds[saddlebred].breedGeneticProfile, seededRng(7)),
      A_Agouti: 'At/a',
    };
    const horse = await horseFor(saddlebred, 'OldShade', { colorGenotype, phenotype });
    expect(horse.imageUrl).toBe(coatImageUrl(saddlebred, phenotype));
    const shown = await readAsOwner(horse.id);
    expect(shown.phenotype).toMatchObject(phenotype);
    expect(shown.imageUrl).toBe(horse.imageUrl);
  }, 60000);

  it('GET /marketplace/colors offers the three new names to players', async () => {
    const token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    const res = await request(app).get('/api/v1/marketplace/colors').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    for (const name of newNames) {
      expect(res.body.data).toContain(name);
    }
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
